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
  APP_PORT="$(read_env_var "${DBL_POD_DIR}/.env" "APP_PORT" "3001")"
  HEALTH_URL="http://127.0.0.1:${APP_PORT}/health/ready"

  echo "[deploy] Building hardened container images (${SCADA_APP_IMAGE}, ${SCADA_DB_IMAGE})..."
  docker build -t "${SCADA_APP_IMAGE}" -f "${APP_DIR}/Dockerfile" "${APP_DIR}"
  docker build -t "${SCADA_DB_IMAGE}" -f "${APP_DIR}/infra/postgres/Dockerfile" "${APP_DIR}/infra/postgres"

  if [ -f "${APP_DIR}/infra/scada-template/docker-compose.client.yml" ]; then
    cp "${APP_DIR}/infra/scada-template/docker-compose.client.yml" "${DBL_POD_DIR}/docker-compose.yml"
  fi

  cd "${DBL_POD_DIR}"
  echo "[deploy] Ensuring PostgreSQL pod container is up and healthy..."
  docker compose up -d db

  # Ensure monthly partitions exist before rolling app swap
  if [ -x "${APP_DIR}/infra/scripts/ensure-partitions.sh" ]; then
    "${APP_DIR}/infra/scripts/ensure-partitions.sh" || true
  fi

  echo "[deploy] Performing graceful rolling swap of dbl-app (30s SIGTERM drain + spool flush)..."
  docker compose up -d --no-deps --force-recreate app

  if command -v nginx >/dev/null 2>&1; then
    systemctl reload nginx || true
  fi

  for i in $(seq 1 30); do
    if curl -fsS "${HEALTH_URL}" | grep -q '"ready":true'; then
      echo "[deploy] Containerized health check passed on attempt ${i}."
      docker image prune -f >/dev/null 2>&1 || true
      exit 0
    fi
    sleep 2
  done

  echo "[deploy] ERROR: ${HEALTH_URL} did not become ready in time!" >&2
  docker compose logs --tail 40 app || true
  exit 1
fi

# Fallback mode: Legacy systemd + pnpm host deployment
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files dbl-scada-api.service >/dev/null 2>&1; then
  HEALTH_URL="http://127.0.0.1:3001/health/ready"
  echo "[deploy] Using legacy systemd deployment fallback..."

  pnpm install --frozen-lockfile
  pnpm --filter @dbl-scada/contracts build
  pnpm build

  sudo /bin/systemctl restart dbl-scada-api
  sudo /bin/systemctl reload nginx

  for i in $(seq 1 15); do
    if curl -fsS "${HEALTH_URL}" | grep -q '"ready":true'; then
      echo "[deploy] Legacy systemd health check passed on attempt ${i}."
      exit 0
    fi
    sleep 2
  done

  echo "[deploy] ERROR: ${HEALTH_URL} did not become ready in time!" >&2
  sudo /bin/journalctl -u dbl-scada-api -n 30 --no-pager || true
  exit 1
fi

echo "[deploy] ERROR: Neither ${DBL_POD_DIR}/docker-compose.yml nor dbl-scada-api.service found." >&2
exit 1
