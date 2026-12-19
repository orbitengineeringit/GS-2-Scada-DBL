#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# DBL Gandhisagar WebSCADA Deployment Script
# Supports containerized /srv/scadas/dbl/ rebuild & graceful rolling swap,
# with clean fallback if legacy systemd dbl-scada-api is still active.
# =============================================================================

APP_DIR="${APP_DIR:-/opt/dbl-scada}"
DBL_POD_DIR="${DBL_POD_DIR:-/srv/scadas/dbl}"
SCADA_APP_IMAGE="${SCADA_APP_IMAGE:-dbl-scada-app:latest}"
SCADA_DB_IMAGE="${SCADA_DB_IMAGE:-dbl-scada-pg17:latest}"
SKIP_GIT_SYNC="${SKIP_GIT_SYNC:-false}"

read_env_var() {
  local env_file="$1"
  local key="$2"
  local default_val="$3"
  if [ -f "${env_file}" ]; then
    local val
    val="$(grep -E "^${key}=" "${env_file}" | tail -n 1 | cut -d '=' -f 2- | tr -d '\r' || true)"
    if [ -n "${val}" ]; then
      echo "${val}"
      return 0
    fi
  fi
  echo "${default_val}"
}

if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    exec sudo -n /usr/local/bin/deploy-dbl-scada.sh
  fi
  echo "[deploy] ERROR: Must run as root or via passwordless sudo /usr/local/bin/deploy-dbl-scada.sh." >&2
  exit 1
fi

echo "[deploy] Starting DBL Gandhisagar WebSCADA deployment..."
cd "${APP_DIR}"

if [ "${SKIP_GIT_SYNC}" != "true" ] && [ -d "${APP_DIR}/.git" ]; then
  if id -u scada >/dev/null 2>&1; then
    su -s /bin/sh scada -c "cd '${APP_DIR}' && git fetch origin main && git reset --hard origin/main"
  else
    git -c "safe.directory=${APP_DIR}" fetch origin main
    git -c "safe.directory=${APP_DIR}" reset --hard origin/main
  fi
fi

# Primary mode: Containerized pod under /srv/scadas/dbl/
if [ -f "${DBL_POD_DIR}/docker-compose.yml" ]; then
  CLIENT_SLUG="$(read_env_var "${DBL_POD_DIR}/.env" "CLIENT_SLUG" "dbl")"
  PG_USER="$(read_env_var "${DBL_POD_DIR}/.env" "POSTGRES_USER" "scada")"
  PG_DB="$(read_env_var "${DBL_POD_DIR}/.env" "POSTGRES_DB" "scada")"
  APP_PORT="$(read_env_var "${DBL_POD_DIR}/.env" "APP_PORT" "3001")"
  DB_CONTAINER="${CLIENT_SLUG}-db"
  LIVE_URL="http://127.0.0.1:${APP_PORT}/health/live"
  READY_URL="http://127.0.0.1:${APP_PORT}/health/ready"

  echo "[deploy] Building hardened container images (${SCADA_APP_IMAGE}, ${SCADA_DB_IMAGE})..."
  docker build -t "${SCADA_APP_IMAGE}" -f "${APP_DIR}/Dockerfile" "${APP_DIR}"
  docker build -t "${SCADA_DB_IMAGE}" -f "${APP_DIR}/infra/postgres/Dockerfile" "${APP_DIR}/infra/postgres"

  if [ -f "${APP_DIR}/infra/scada-template/docker-compose.client.yml" ]; then
    cp "${APP_DIR}/infra/scada-template/docker-compose.client.yml" "${DBL_POD_DIR}/docker-compose.yml"
  fi

  # Keep initdb SQL copies in sync for future inspect/bootstrap
  mkdir -p "${DBL_POD_DIR}/initdb/migrations" "${DBL_POD_DIR}/initdb/seed" "${DBL_POD_DIR}/certs"
  chmod 755 "${DBL_POD_DIR}/certs"
  if [ -d "${APP_DIR}/db/migrations" ]; then
    cp "${APP_DIR}/db/migrations/"*.sql "${DBL_POD_DIR}/initdb/migrations/" 2>/dev/null || true
  fi
  if [ -d "${APP_DIR}/db/seed" ]; then
    cp "${APP_DIR}/db/seed/"*.sql "${DBL_POD_DIR}/initdb/seed/" 2>/dev/null || true
  fi

  # Ensure internal PostgreSQL TLS CA & server cert exist (non-destructive if already present)
  if [ ! -f "${DBL_POD_DIR}/certs/pg-ca.crt" ] || [ ! -f "${DBL_POD_DIR}/certs/pg-server.crt" ] || [ ! -f "${DBL_POD_DIR}/certs/pg-server.key" ]; then
    if command -v openssl >/dev/null 2>&1; then
      echo "[deploy] Generating missing internal PostgreSQL TLS CA & server cert in ${DBL_POD_DIR}/certs..."
      openssl genrsa -out "${DBL_POD_DIR}/certs/pg-ca.key" 4096 >/dev/null 2>&1
      openssl req -x509 -new -nodes -key "${DBL_POD_DIR}/certs/pg-ca.key" \
        -sha256 -days 3650 \
        -subj "/CN=${CLIENT_SLUG}-pg-ca" \
        -addext "basicConstraints=critical,CA:TRUE" \
        -addext "keyUsage=critical,keyCertSign,cRLSign" \
        -out "${DBL_POD_DIR}/certs/pg-ca.crt"
      openssl genrsa -out "${DBL_POD_DIR}/certs/pg-server.key" 2048 >/dev/null 2>&1
      openssl req -new -key "${DBL_POD_DIR}/certs/pg-server.key" \
        -subj "/CN=db" \
        -out "${DBL_POD_DIR}/certs/pg-server.csr"
      cat > "${DBL_POD_DIR}/certs/pg-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:db,DNS:${CLIENT_SLUG}-db,DNS:localhost,IP:127.0.0.1
EOF
      openssl x509 -req -in "${DBL_POD_DIR}/certs/pg-server.csr" \
        -CA "${DBL_POD_DIR}/certs/pg-ca.crt" -CAkey "${DBL_POD_DIR}/certs/pg-ca.key" -CAcreateserial \
        -out "${DBL_POD_DIR}/certs/pg-server.crt" -days 3650 -sha256 \
        -extfile "${DBL_POD_DIR}/certs/pg-server.ext" >/dev/null 2>&1
      rm -f "${DBL_POD_DIR}/certs/pg-server.csr" "${DBL_POD_DIR}/certs/pg-server.ext" "${DBL_POD_DIR}/certs/pg-ca.srl"
      chmod 600 "${DBL_POD_DIR}/certs/pg-ca.key" "${DBL_POD_DIR}/certs/pg-server.key"
      chmod 644 "${DBL_POD_DIR}/certs/pg-ca.crt" "${DBL_POD_DIR}/certs/pg-server.crt"
    else
      echo "[deploy] WARNING: openssl not found; cannot auto-generate internal PostgreSQL TLS certs." >&2
    fi
  fi

  # Warn clearly if app.env still has legacy ?sslmode=disable or lacks DATABASE_SSL_CA
  if [ -f "${DBL_POD_DIR}/app.env" ]; then
    if grep -Eq '^DATABASE_URL=.*sslmode=' "${DBL_POD_DIR}/app.env"; then
      echo "[deploy] WARNING: ${DBL_POD_DIR}/app.env DATABASE_URL contains sslmode override; remove it and set DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt." >&2
    fi
    if ! grep -Eq '^DATABASE_SSL_CA=.+' "${DBL_POD_DIR}/app.env"; then
      echo "[deploy] WARNING: ${DBL_POD_DIR}/app.env is missing DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt." >&2
    fi
  fi

  cd "${DBL_POD_DIR}"
  echo "[deploy] Ensuring PostgreSQL pod container (${DB_CONTAINER}) is up and healthy..."
  docker compose up -d db

  db_ready=0
  for _ in $(seq 1 60); do
    if docker exec -u postgres "${DB_CONTAINER}" pg_isready -h /var/run/postgresql -U "${PG_USER}" -d "${PG_DB}" >/dev/null 2>&1; then
      db_ready=1
      break
    fi
    sleep 1
  done
  if [ "${db_ready}" -ne 1 ]; then
    echo "[deploy] ERROR: ${DB_CONTAINER} did not become ready within 60s!" >&2
    docker compose logs --tail 40 db || true
    exit 1
  fi

  # Pre-deploy safety check: spool pending/quarantine counts + atomic pg_dump -Fc snapshot
  spool_dir="${DBL_POD_DIR}/data/spool"
  pending_chunks=0
  quarantine_lines=0
  if [ -d "${spool_dir}" ]; then
    pending_chunks="$(find "${spool_dir}" -maxdepth 1 -type f -name 'pending.*.ndjson' 2>/dev/null | wc -l | tr -d ' ')"
    if [ -f "${spool_dir}/quarantine.ndjson" ]; then
      quarantine_lines="$(wc -l < "${spool_dir}/quarantine.ndjson" | tr -d ' ')"
    fi
  fi
  echo "[deploy] Pre-deploy spool status (${spool_dir}): pending_chunks=${pending_chunks}, quarantine_lines=${quarantine_lines}"
  if [ "${quarantine_lines}" -gt 0 ]; then
    echo "[deploy] WARNING: ${quarantine_lines} quarantined spool line(s) present in ${spool_dir}/quarantine.ndjson." >&2
  fi

  if ! user_table_count="$(docker exec -i -u postgres "${DB_CONTAINER}" psql \
    -h /var/run/postgresql -U "${PG_USER}" -d "${PG_DB}" -q -t -A -v ON_ERROR_STOP=1 \
    -c "SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public';" 2>/dev/null | tr -d '[:space:]')"; then
    echo "[deploy] ERROR: Failed to inspect existing schema in ${DB_CONTAINER} before backup/migrations." >&2
    exit 1
  fi
  if [ "${user_table_count}" = "0" ]; then
    echo "[deploy] Skipping pre-deploy pg_dump snapshot: database '${PG_DB}' has no public tables yet."
  else
    predeploy_dir="${BACKUP_BASE_DIR:-/var/backups/scada}/${CLIENT_SLUG}"
    predeploy_ts="$(date -u +%Y%m%dT%H%M%SZ)"
    predeploy_dump="${predeploy_dir}/predeploy_${CLIENT_SLUG}_${predeploy_ts}.dump"
    predeploy_tmp="${predeploy_dump}.tmp"
    trap 'rm -f "${predeploy_tmp:-}"' EXIT
    mkdir -p "${predeploy_dir}"
    chmod 700 "${predeploy_dir}"
    rm -f "${predeploy_tmp}"
    echo "[deploy] Creating atomic pre-deploy pg_dump -Fc snapshot: ${predeploy_dump}..."
    if ! docker exec "${DB_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" -Fc -Z 6 > "${predeploy_tmp}" \
      || [ ! -s "${predeploy_tmp}" ] \
      || ! docker exec -i "${DB_CONTAINER}" pg_restore --list < "${predeploy_tmp}" >/dev/null; then
      rm -f "${predeploy_tmp}"
      echo "[deploy] ERROR: Pre-deploy pg_dump snapshot failed validation; aborting migrations!" >&2
      exit 1
    fi
    chmod 600 "${predeploy_tmp}"
    mv -f "${predeploy_tmp}" "${predeploy_dump}"
    predeploy_tmp=""
    # Keep last 3 pre-deploy snapshots only (never touches daily scada_*.dump or live DB rows)
    ls -1t "${predeploy_dir}/predeploy_${CLIENT_SLUG}_"*.dump 2>/dev/null | tail -n +4 | while IFS= read -r old_predeploy; do
      [ -n "${old_predeploy}" ] && rm -f "${old_predeploy}"
    done || true
  fi

  # Apply idempotent SQL migrations and OHT seed (zero drop/truncate/delete)
  echo "[deploy] Applying idempotent SQL migrations & OHT seed against ${DB_CONTAINER}..."
  if [ -d "${APP_DIR}/db/migrations" ]; then
    while IFS= read -r sql_file; do
      [ -f "${sql_file}" ] || continue
      echo "[deploy]   Applying migration $(basename "${sql_file}")..."
      docker exec -i -u postgres "${DB_CONTAINER}" psql \
        -h /var/run/postgresql -U "${PG_USER}" -d "${PG_DB}" -v ON_ERROR_STOP=1 < "${sql_file}"
    done < <(LC_ALL=C find "${APP_DIR}/db/migrations" -maxdepth 1 -type f -name '*.sql' | LC_ALL=C sort)
  fi
  if [ -f "${APP_DIR}/db/seed/001_seed_ohts.sql" ]; then
    echo "[deploy]   Applying seed 001_seed_ohts.sql..."
    docker exec -i -u postgres "${DB_CONTAINER}" psql \
      -h /var/run/postgresql -U "${PG_USER}" -d "${PG_DB}" -v ON_ERROR_STOP=1 < "${APP_DIR}/db/seed/001_seed_ohts.sql"
  fi

  # Ensure monthly partitions exist (+6 months ahead) before rolling app swap
  if [ -x "${APP_DIR}/infra/scripts/ensure-partitions.sh" ]; then
    "${APP_DIR}/infra/scripts/ensure-partitions.sh"
  fi

  echo "[deploy] Performing graceful rolling swap of ${CLIENT_SLUG}-app (30s SIGTERM drain + spool flush)..."
  docker compose up -d --no-deps --force-recreate app

  if command -v nginx >/dev/null 2>&1; then
    systemctl reload nginx || true
  fi

  for i in $(seq 1 30); do
    if curl -fsS "${LIVE_URL}" >/dev/null 2>&1 && curl -fsS "${READY_URL}" | grep -q '"ready":true'; then
      echo "[deploy] Containerized health checks (/health/live & /health/ready) passed on attempt ${i}."
      docker image prune -f >/dev/null 2>&1 || true
      exit 0
    fi
    sleep 2
  done

  echo "[deploy] ERROR: ${LIVE_URL} or ${READY_URL} did not become ready in time!" >&2
  docker compose logs --tail 40 app || true
  exit 1
fi

# Fallback mode: Legacy systemd + pnpm host deployment
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files dbl-scada-api.service >/dev/null 2>&1; then
  LIVE_URL="http://127.0.0.1:3001/health/live"
  READY_URL="http://127.0.0.1:3001/health/ready"
  echo "[deploy] Using legacy systemd deployment fallback..."

  pnpm install --frozen-lockfile
  pnpm --filter @dbl-scada/contracts build
  pnpm build

  sudo /bin/systemctl restart dbl-scada-api
  sudo /bin/systemctl reload nginx

  for i in $(seq 1 15); do
    if curl -fsS "${LIVE_URL}" >/dev/null 2>&1 && curl -fsS "${READY_URL}" | grep -q '"ready":true'; then
      echo "[deploy] Legacy systemd health checks (/health/live & /health/ready) passed on attempt ${i}."
      exit 0
    fi
    sleep 2
  done

  echo "[deploy] ERROR: ${LIVE_URL} or ${READY_URL} did not become ready in time!" >&2
  sudo /bin/journalctl -u dbl-scada-api -n 30 --no-pager || true
  exit 1
fi

echo "[deploy] ERROR: Neither ${DBL_POD_DIR}/docker-compose.yml nor dbl-scada-api.service found." >&2
exit 1
