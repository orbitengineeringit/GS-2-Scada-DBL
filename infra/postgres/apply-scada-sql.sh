#!/usr/bin/env bash
set -euo pipefail

PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-postgres}"
SQL_ROOT="/opt/scada-initdb"

for subdir in migrations seed; do
  if [ -d "${SQL_ROOT}/${subdir}" ]; then
    for f in "${SQL_ROOT}/${subdir}"/*.sql; do
      [ -e "${f}" ] || continue
      echo "[initdb] Applying ${f}..."
      psql -v ON_ERROR_STOP=1 --username "${PG_USER}" --dbname "${PG_DB}" -f "${f}"
    done
  fi
done
