#!/usr/bin/env bash
set -euo pipefail

STANZA="${PGBACKREST_STANZA:-scada}"
REPO1_PATH="${PGBACKREST_REPO1_PATH:-/var/lib/pgbackrest}"

if [ ! -f "${REPO1_PATH}/backup/${STANZA}/backup.info" ]; then
  echo "[initdb] Creating pgBackRest stanza '${STANZA}' during initial cluster bootstrap..."
  pgbackrest --stanza="${STANZA}" stanza-create || true
fi
