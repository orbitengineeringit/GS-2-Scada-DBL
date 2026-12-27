#!/usr/bin/env bash
set -euo pipefail

PGDATA_PATH="${PGDATA:-/var/lib/postgresql/data/pgdata}"
STANZA="${PGBACKREST_STANZA:-scada}"
REPO1_PATH="${PGBACKREST_REPO1_PATH:-/var/lib/pgbackrest}"
RETENTION_FULL="${PGBACKREST_RETENTION_FULL:-2}"
RETENTION_DIFF="${PGBACKREST_RETENTION_DIFF:-7}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-postgres}"

# Ensure required directories exist with postgres ownership when running as root
mkdir -p \
  /var/lib/postgresql/data \
  "${PGDATA_PATH}" \
  "${REPO1_PATH}" \
  /var/log/pgbackrest \
  /var/spool/pgbackrest \
  /var/run/postgresql \
  /etc/pgbackrest

if [ "$(id -u)" = "0" ]; then
  chown -R postgres:postgres \
    /var/lib/postgresql/data \
    "${REPO1_PATH}" \
    /var/log/pgbackrest \
    /var/spool/pgbackrest \
    /var/run/postgresql
  chmod 700 /var/lib/postgresql/data "${PGDATA_PATH}"
fi

# Render /etc/pgbackrest/pgbackrest.conf from template
sed \
  -e "s|__REPO1_PATH__|${REPO1_PATH}|g" \
  -e "s|__RETENTION_FULL__|${RETENTION_FULL}|g" \
  -e "s|__RETENTION_DIFF__|${RETENTION_DIFF}|g" \
  -e "s|__STANZA__|${STANZA}|g" \
  -e "s|__PGDATA__|${PGDATA_PATH}|g" \
  -e "s|__PG_USER__|${PG_USER}|g" \
  /etc/pgbackrest/pgbackrest.conf.tmpl > /etc/pgbackrest/pgbackrest.conf

if [ "$(id -u)" = "0" ]; then
  chown postgres:postgres /etc/pgbackrest/pgbackrest.conf
fi
chmod 640 /etc/pgbackrest/pgbackrest.conf

run_as_postgres() {
  if [ "$(id -u)" = "0" ]; then
    su -s /bin/sh postgres -c "$1"
  else
    sh -c "$1"
  fi
}

# Background stanza initialization once PostgreSQL is accepting connections
bootstrap_stanza() {
  local attempts=0
  while [ "${attempts}" -lt 60 ]; do
    if run_as_postgres "pg_isready -h /var/run/postgresql -U '${PG_USER}' -d '${PG_DB}'" >/dev/null 2>&1; then
      if [ ! -f "${REPO1_PATH}/backup/${STANZA}/backup.info" ]; then
        echo "[entrypoint-pg] Initializing pgBackRest stanza '${STANZA}'..."
        run_as_postgres "pgbackrest --stanza='${STANZA}' stanza-create"
      fi
      run_as_postgres "pgbackrest --stanza='${STANZA}' check" || \
        echo "[entrypoint-pg] WARNING: pgbackrest check deferred until WAL archiving warms up."
      return 0
    fi
    attempts=$((attempts + 1))
    sleep 1
  done
  echo "[entrypoint-pg] WARNING: Timed out waiting for PostgreSQL readiness during stanza check." >&2
}

# Stage internal TLS certificates into writable runtime directory with postgres:postgres + 0600 key
SSL_ARGS=()
SRC_CERT=""
SRC_KEY=""
if [ -f /etc/postgresql/certs/server.crt ] && [ -f /etc/postgresql/certs/server.key ]; then
  SRC_CERT="/etc/postgresql/certs/server.crt"
  SRC_KEY="/etc/postgresql/certs/server.key"
elif [ -f /etc/postgresql/certs/pg-server.crt ] && [ -f /etc/postgresql/certs/pg-server.key ]; then
  SRC_CERT="/etc/postgresql/certs/pg-server.crt"
  SRC_KEY="/etc/postgresql/certs/pg-server.key"
fi

if [ -n "${SRC_CERT}" ] && [ -n "${SRC_KEY}" ]; then
  mkdir -p /var/lib/postgresql/certs
  cp "${SRC_CERT}" /var/lib/postgresql/certs/server.crt
  cp "${SRC_KEY}" /var/lib/postgresql/certs/server.key
  if [ "$(id -u)" = "0" ]; then
    chown -R postgres:postgres /var/lib/postgresql/certs
  fi
  chmod 700 /var/lib/postgresql/certs
  chmod 644 /var/lib/postgresql/certs/server.crt
  chmod 600 /var/lib/postgresql/certs/server.key
  SSL_ARGS=(
    -c "ssl=on"
    -c "ssl_cert_file=/var/lib/postgresql/certs/server.crt"
    -c "ssl_key_file=/var/lib/postgresql/certs/server.key"
    -c "ssl_min_protocol_version=TLSv1.2"
  )
  echo "[entrypoint-pg] PostgreSQL TLS enabled from ${SRC_CERT} (staged in /var/lib/postgresql/certs)."
fi

if [ "${1:-postgres}" = "postgres" ]; then
  bootstrap_stanza &
  exec /usr/local/bin/docker-entrypoint.sh "$@" \
    -c "archive_command=pgbackrest --stanza=${STANZA} archive-push %p" \
    -c "shared_buffers=${PG_SHARED_BUFFERS:-768MB}" \
    -c "effective_cache_size=${PG_EFFECTIVE_CACHE_SIZE:-2GB}" \
    -c "work_mem=${PG_WORK_MEM:-16MB}" \
    -c "random_page_cost=${PG_RANDOM_PAGE_COST:-1.1}" \
    -c "effective_io_concurrency=${PG_EFFECTIVE_IO_CONCURRENCY:-200}" \
    ${SSL_ARGS[@]+"${SSL_ARGS[@]}"}
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
