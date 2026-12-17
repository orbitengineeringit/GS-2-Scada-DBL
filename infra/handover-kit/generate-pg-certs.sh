#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Generate Internal PostgreSQL TLS CA & Server Certificate for Handover Stack
# Outputs into ./certs/:
#   - pg-ca.crt, pg-ca.key       (internal CA; pg-ca.crt mounted into app)
#   - pg-server.crt, pg-server.key (SAN: db, scada-handover-db, localhost, 127.0.0.1)
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERTS_DIR="${1:-${SCRIPT_DIR}/certs}"
SLUG="${CLIENT_SLUG:-scada-handover}"

if ! command -v openssl >/dev/null 2>&1; then
  echo "ERROR: openssl is required to generate PostgreSQL TLS certificates." >&2
  exit 1
fi

mkdir -p "${CERTS_DIR}"
chmod 755 "${CERTS_DIR}"

if [ -f "${CERTS_DIR}/pg-ca.crt" ] && [ -f "${CERTS_DIR}/pg-server.crt" ] && [ -f "${CERTS_DIR}/pg-server.key" ]; then
  echo "[certs] Existing PostgreSQL TLS certs found in ${CERTS_DIR}; keeping them intact."
  chmod 644 "${CERTS_DIR}/pg-ca.crt" "${CERTS_DIR}/pg-server.crt"
  chmod 600 "${CERTS_DIR}/pg-server.key"
  [ -f "${CERTS_DIR}/pg-ca.key" ] && chmod 600 "${CERTS_DIR}/pg-ca.key"
  exit 0
fi

echo "[certs] Generating internal PostgreSQL TLS CA & server cert in ${CERTS_DIR}..."
openssl genrsa -out "${CERTS_DIR}/pg-ca.key" 4096 >/dev/null 2>&1
openssl req -x509 -new -nodes -key "${CERTS_DIR}/pg-ca.key" \
  -sha256 -days 3650 \
  -subj "/CN=${SLUG}-pg-ca" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out "${CERTS_DIR}/pg-ca.crt"

openssl genrsa -out "${CERTS_DIR}/pg-server.key" 2048 >/dev/null 2>&1
openssl req -new -key "${CERTS_DIR}/pg-server.key" \
  -subj "/CN=db" \
  -out "${CERTS_DIR}/pg-server.csr"

cat > "${CERTS_DIR}/pg-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:db,DNS:${SLUG}-db,DNS:localhost,IP:127.0.0.1
EOF

openssl x509 -req -in "${CERTS_DIR}/pg-server.csr" \
  -CA "${CERTS_DIR}/pg-ca.crt" -CAkey "${CERTS_DIR}/pg-ca.key" -CAcreateserial \
  -out "${CERTS_DIR}/pg-server.crt" -days 3650 -sha256 \
  -extfile "${CERTS_DIR}/pg-server.ext" >/dev/null 2>&1

rm -f "${CERTS_DIR}/pg-server.csr" "${CERTS_DIR}/pg-server.ext" "${CERTS_DIR}/pg-ca.srl"
chmod 600 "${CERTS_DIR}/pg-ca.key" "${CERTS_DIR}/pg-server.key"
chmod 644 "${CERTS_DIR}/pg-ca.crt" "${CERTS_DIR}/pg-server.crt"

echo "[certs] Generated pg-ca.crt, pg-server.crt, pg-server.key (SAN: db, ${SLUG}-db, localhost, 127.0.0.1)."
