#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Provision an isolated WebSCADA client pod under /srv/scadas/<slug>/
# Usage: provision-client.sh <client-slug> <domain> <app-port> [repo-root]
# =============================================================================

usage() {
  echo "Usage: $0 <client-slug> <domain> <app-port> [repo-root]" >&2
  echo "Example: $0 neemuch-west scada-west.example.com 3011 /opt/dbl-scada" >&2
  exit 1
}

if [ "$#" -lt 3 ] || [ "$#" -gt 4 ]; then
  usage
fi

CLIENT_SLUG="$1"
DOMAIN="$2"
APP_PORT="$3"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${4:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
BASE_DIR="${SCADAS_BASE_DIR:-/srv/scadas}"
CLIENT_DIR="${BASE_DIR}/${CLIENT_SLUG}"
NGINX_SITES_AVAILABLE="${NGINX_SITES_AVAILABLE:-/etc/nginx/sites-available}"
NGINX_SITES_ENABLED="${NGINX_SITES_ENABLED:-/etc/nginx/sites-enabled}"

if ! echo "${CLIENT_SLUG}" | grep -Eq '^[a-z0-9][a-z0-9-]{1,23}$'; then
  echo "ERROR: client-slug must match ^[a-z0-9][a-z0-9-]{1,23}$" >&2
  exit 1
fi

if ! echo "${DOMAIN}" | grep -Eq '^[A-Za-z0-9.-]+$'; then
  echo "ERROR: Invalid domain '${DOMAIN}'" >&2
  exit 1
fi

if ! echo "${APP_PORT}" | grep -Eq '^[0-9]+$' || [ "${APP_PORT}" -lt 1024 ] || [ "${APP_PORT}" -gt 65535 ]; then
  echo "ERROR: app-port must be an integer between 1024 and 65535" >&2
  exit 1
fi

if [ -e "${CLIENT_DIR}" ]; then
  echo "ERROR: Target directory ${CLIENT_DIR} already exists. Refusing to overwrite." >&2
  exit 1
fi

# Prevent APP_PORT collisions across existing provisioned clients
if [ -d "${BASE_DIR}" ]; then
  if grep -Eq "^APP_PORT=${APP_PORT}$" "${BASE_DIR}"/*/.env 2>/dev/null; then
    echo "ERROR: APP_PORT=${APP_PORT} is already assigned to another client under ${BASE_DIR}." >&2
    exit 1
  fi
fi

# Generate URL-safe strong random secrets locally (zero DBL secrets inherited)
gen_alnum_secret() {
  local len="$1"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "${len}"
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "${len}"
  fi
}

gen_hex_secret() {
  local bytes="$1"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "${bytes}"
  else
    od -An -tx1 -N "${bytes}" /dev/urandom | tr -d ' \n'
  fi
}

PG_PASSWORD="$(gen_alnum_secret 32)"
SESSION_SECRET="$(gen_hex_secret 32)"
# Nginx map variable name must use underscores instead of hyphens
NGINX_SLUG="$(echo "${CLIENT_SLUG}" | tr '-' '_')"

echo "[provision] Creating isolated directory tree at ${CLIENT_DIR}..."
mkdir -p \
  "${CLIENT_DIR}/data/pgdata" \
  "${CLIENT_DIR}/data/spool" \
  "${CLIENT_DIR}/data/exports" \
  "${CLIENT_DIR}/data/maintenance" \
  "${CLIENT_DIR}/backups/pgbackrest" \
  "${CLIENT_DIR}/certs" \
  "${CLIENT_DIR}/initdb/migrations" \
  "${CLIENT_DIR}/initdb/seed"

# postgres:17-bookworm runs postgres as UID/GID 999; node runtime runs as UID/GID 1000
chown -R 999:999 "${CLIENT_DIR}/data/pgdata" "${CLIENT_DIR}/backups/pgbackrest" 2>/dev/null || true
chown -R 1000:1000 "${CLIENT_DIR}/data/spool" "${CLIENT_DIR}/data/exports" 2>/dev/null || true
chmod 700 "${CLIENT_DIR}/data/pgdata" "${CLIENT_DIR}/backups/pgbackrest"
chmod 755 "${CLIENT_DIR}/certs" "${CLIENT_DIR}/data/maintenance"

if ! command -v openssl >/dev/null 2>&1; then
  echo "ERROR: openssl is required to generate internal PostgreSQL TLS CA certificates." >&2
  exit 1
fi

echo "[provision] Generating internal PostgreSQL TLS CA & server cert (SAN: db, ${CLIENT_SLUG}-db, localhost, 127.0.0.1)..."
openssl genrsa -out "${CLIENT_DIR}/certs/pg-ca.key" 4096 >/dev/null 2>&1
openssl req -x509 -new -nodes -key "${CLIENT_DIR}/certs/pg-ca.key" \
  -sha256 -days 3650 \
  -subj "/CN=${CLIENT_SLUG}-pg-ca" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out "${CLIENT_DIR}/certs/pg-ca.crt"

openssl genrsa -out "${CLIENT_DIR}/certs/pg-server.key" 2048 >/dev/null 2>&1
openssl req -new -key "${CLIENT_DIR}/certs/pg-server.key" \
  -subj "/CN=db" \
  -out "${CLIENT_DIR}/certs/pg-server.csr"

cat > "${CLIENT_DIR}/certs/pg-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:db,DNS:${CLIENT_SLUG}-db,DNS:localhost,IP:127.0.0.1
EOF

openssl x509 -req -in "${CLIENT_DIR}/certs/pg-server.csr" \
  -CA "${CLIENT_DIR}/certs/pg-ca.crt" -CAkey "${CLIENT_DIR}/certs/pg-ca.key" -CAcreateserial \
  -out "${CLIENT_DIR}/certs/pg-server.crt" -days 3650 -sha256 \
  -extfile "${CLIENT_DIR}/certs/pg-server.ext" >/dev/null 2>&1

rm -f "${CLIENT_DIR}/certs/pg-server.csr" "${CLIENT_DIR}/certs/pg-server.ext" "${CLIENT_DIR}/certs/pg-ca.srl"
chmod 600 "${CLIENT_DIR}/certs/pg-ca.key" "${CLIENT_DIR}/certs/pg-server.key"
chmod 644 "${CLIENT_DIR}/certs/pg-ca.crt" "${CLIENT_DIR}/certs/pg-server.crt"

cp "${SCRIPT_DIR}/docker-compose.client.yml" "${CLIENT_DIR}/docker-compose.yml"

if [ -d "${REPO_ROOT}/db/migrations" ]; then
  cp "${REPO_ROOT}/db/migrations/"*.sql "${CLIENT_DIR}/initdb/migrations/" 2>/dev/null || true
fi
if [ -d "${REPO_ROOT}/db/seed" ]; then
  cp "${REPO_ROOT}/db/seed/"*.sql "${CLIENT_DIR}/initdb/seed/" 2>/dev/null || true
fi

# Render isolated .env (Compose & Postgres vars only; no `$` characters)
sed \
  -e "s|^CLIENT_SLUG=.*|CLIENT_SLUG=${CLIENT_SLUG}|" \
  -e "s|^APP_PORT=.*|APP_PORT=${APP_PORT}|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${PG_PASSWORD}|" \
  "${SCRIPT_DIR}/.env.client.example" > "${CLIENT_DIR}/.env"

# Render isolated app.env (passed via env_file without Compose `$` interpolation)
sed \
  -e "s|^CORS_ORIGIN=.*|CORS_ORIGIN=https://${DOMAIN}|" \
  -e "s|^SESSION_SECRET=.*|SESSION_SECRET=${SESSION_SECRET}|" \
  -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://scada:${PG_PASSWORD}@db:5432/scada|" \
  -e "s|^DATABASE_SSL_CA=.*|DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt|" \
  -e "s|^MQTT_CLIENT_ID=.*|MQTT_CLIENT_ID=${CLIENT_SLUG}-scada-gateway|" \
  "${SCRIPT_DIR}/app.env.client.example" > "${CLIENT_DIR}/app.env"

chmod 600 "${CLIENT_DIR}/.env" "${CLIENT_DIR}/app.env"

# Render isolated Nginx vhost config
NGINX_OUT="${CLIENT_DIR}/nginx-${CLIENT_SLUG}.conf"
sed \
  -e "s|__CLIENT_SLUG__|${NGINX_SLUG}|g" \
  -e "s|__SERVER_NAME__|${DOMAIN}|g" \
  -e "s|__APP_PORT__|${APP_PORT}|g" \
  "${SCRIPT_DIR}/nginx-client.conf.tmpl" > "${NGINX_OUT}"

if [ -d "${NGINX_SITES_AVAILABLE}" ] && [ -w "${NGINX_SITES_AVAILABLE}" ]; then
  cp "${NGINX_OUT}" "${NGINX_SITES_AVAILABLE}/scada-${CLIENT_SLUG}.conf"
  if [ -d "${NGINX_SITES_ENABLED}" ]; then
    ln -sf "${NGINX_SITES_AVAILABLE}/scada-${CLIENT_SLUG}.conf" "${NGINX_SITES_ENABLED}/scada-${CLIENT_SLUG}.conf"
  fi
  echo "[provision] Installed Nginx site at ${NGINX_SITES_AVAILABLE}/scada-${CLIENT_SLUG}.conf"
else
  echo "[provision] Nginx config rendered to ${NGINX_OUT} (install into ${NGINX_SITES_AVAILABLE} with sudo)."
fi

cat <<EOF

[provision] Provisioned client '${CLIENT_SLUG}' successfully:
  Directory : ${CLIENT_DIR}
  App Port  : 127.0.0.1:${APP_PORT}
  Domain    : https://${DOMAIN}
  PG TLS CA : ${CLIENT_DIR}/certs/pg-ca.crt (mounted to /etc/scada/certs/pg-ca.crt)

Next steps:
  1. Edit ${CLIENT_DIR}/app.env and replace:
     - SCADA_USERNAME
     - SCADA_PASSWORD_HASH (Argon2id PHC hash; placed in app.env to avoid Compose dollar interpolation)
     - MQTT_BROKER_URL (mqtts://...), MQTT_USERNAME, MQTT_PASSWORD
  2. Issue TLS certificate:
     sudo certbot --nginx -d ${DOMAIN}
  3. Start isolated pod:
     cd ${CLIENT_DIR} && docker compose up -d
EOF
