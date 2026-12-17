#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Export a standalone, secret-free Client Handover Bundle (.tar.gz)
# Usage: export-handover-bundle.sh [output-dir] [--skip-images]
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
OUT_DIR="${1:-${PWD}}"
SKIP_IMAGES="false"

for arg in "$@"; do
  if [ "${arg}" = "--skip-images" ]; then
    SKIP_IMAGES="true"
  fi
done

if [ "${OUT_DIR}" = "--skip-images" ]; then
  OUT_DIR="${PWD}"
fi

APP_IMAGE="${SCADA_APP_IMAGE:-dbl-scada-app:latest}"
DB_IMAGE="${SCADA_DB_IMAGE:-dbl-scada-pg17:latest}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BUNDLE_NAME="webscada-handover-bundle-${TIMESTAMP}"
OUT_TAR="${OUT_DIR%/}/${BUNDLE_NAME}.tar.gz"

mkdir -p "${OUT_DIR}"
STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "${STAGE_DIR}"' EXIT

BUNDLE_ROOT="${STAGE_DIR}/${BUNDLE_NAME}"
mkdir -p "${BUNDLE_ROOT}/initdb/migrations" "${BUNDLE_ROOT}/initdb/seed" "${BUNDLE_ROOT}/certs"

# Copy clean templates and documentation ONLY (zero live .env/app.env, zero keys/certs)
cp "${SCRIPT_DIR}/docker-compose.handover.yml" "${BUNDLE_ROOT}/docker-compose.yml"
cp "${SCRIPT_DIR}/.env.handover.example" "${BUNDLE_ROOT}/.env.example"
cp "${SCRIPT_DIR}/app.env.handover.example" "${BUNDLE_ROOT}/app.env.example"
cp "${SCRIPT_DIR}/generate-pg-certs.sh" "${BUNDLE_ROOT}/generate-pg-certs.sh"
chmod 755 "${BUNDLE_ROOT}/generate-pg-certs.sh"
cp "${SCRIPT_DIR}/Caddyfile" "${BUNDLE_ROOT}/Caddyfile"
cp "${SCRIPT_DIR}/README_HANDOVER.md" "${BUNDLE_ROOT}/README_HANDOVER.md"

if [ -d "${REPO_ROOT}/db/migrations" ]; then
  cp "${REPO_ROOT}/db/migrations/"*.sql "${BUNDLE_ROOT}/initdb/migrations/" 2>/dev/null || true
fi
if [ -d "${REPO_ROOT}/db/seed" ]; then
  cp "${REPO_ROOT}/db/seed/"*.sql "${BUNDLE_ROOT}/initdb/seed/" 2>/dev/null || true
fi

# Export Docker images unless --skip-images was passed
if [ "${SKIP_IMAGES}" != "true" ]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "ERROR: docker CLI not found. Re-run with --skip-images or install Docker." >&2
    exit 1
  fi
  echo "[handover] Exporting Docker images (${APP_IMAGE}, ${DB_IMAGE})..."
  docker save "${APP_IMAGE}" "${DB_IMAGE}" | gzip -c > "${BUNDLE_ROOT}/webscada-images.tar.gz"
fi

# Fail-closed guard: verify NO secret files or DBL certs entered the bundle
LEAKED_FILES="$(find "${BUNDLE_ROOT}" -type f \( \
  -name ".env" -o \
  -name ".env.local" -o \
  -name ".env.production" -o \
  -name "app.env" -o \
  -name "*.pem" -o \
  -name "*.key" -o \
  -name "*.crt" -o \
  -name "*.p12" -o \
  -name "*.pfx" \
\) || true)"

if [ -n "${LEAKED_FILES}" ]; then
  echo "ERROR: Refusing to package bundle; secret or certificate files detected:" >&2
  echo "${LEAKED_FILES}" >&2
  exit 1
fi

tar -C "${STAGE_DIR}" -czf "${OUT_TAR}" "${BUNDLE_NAME}"
chmod 600 "${OUT_TAR}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_TAR}" > "${OUT_TAR}.sha256"
  echo "[handover] SHA-256: $(cat "${OUT_TAR}.sha256")"
fi

echo "[handover] Bundle created cleanly at ${OUT_TAR}"
