# WebSCADA Standalone Client Handover Bundle

This bundle deploys a self-contained, read-only 19-OHT WebSCADA stack (`app` + PostgreSQL 17 with `pgBackRest` PITR + optional `caddy` HTTPS reverse proxy) on any Linux server with Docker Engine and Docker Compose v2.

> **Security Notice:** This handover bundle contains **zero DBL credentials, session secrets, database passwords, or TLS certificates**. You must generate fresh credentials for your environment before starting the stack.

---

## 1. Prerequisites

- Linux host (Ubuntu 22.04/24.04 or Debian 12 recommended)
- Docker Engine 24+ and Docker Compose plugin (`docker compose version`)
- At least 2 vCPU, 2 GiB RAM, and 20 GiB free disk space
- Inbound TCP ports `80` and `443` (if using Caddy HTTPS) and outbound `8883` to your private TLS MQTT broker

---

## 2. Unpack & Load Container Images

```bash
tar -xzf webscada-handover-bundle-*.tar.gz
cd webscada-handover-bundle-*

# Load pre-built application and PostgreSQL 17 + pgBackRest images
docker load -i webscada-images.tar.gz
```

---

## 3. Generate Secrets & Configure `.env` and `app.env`

Compose reads `.env` for image/port/PostgreSQL settings (no `$` characters), while the `app` container loads `app.env` via `env_file` so `$argon2id$...` hashes are passed verbatim without Compose variable interpolation.

```bash
cp .env.example .env
cp app.env.example app.env
chmod 600 .env app.env
```

Generate a fresh `SESSION_SECRET`, `POSTGRES_PASSWORD`, and Argon2id `SCADA_PASSWORD_HASH`:

```bash
# 1. Generate 64-char SESSION_SECRET
openssl rand -hex 32

# 2. Generate URL-safe 32-char POSTGRES_PASSWORD
openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32; echo

# 3. Generate Argon2id PHC hash for operator login password
docker run --rm --entrypoint node -e PW='YOUR_STRONG_OPERATOR_PASSWORD' dbl-scada-app:latest -e "
  const { createRequire } = require('module');
  const requireApi = createRequire('/app/apps/api/package.json');
  const { argon2id } = requireApi('hash-wasm');
  const crypto = require('crypto');
  const salt = crypto.randomBytes(16);
  argon2id({ password: process.env.PW, salt, parallelism: 4, iterations: 3, memorySize: 65536, hashLength: 32, outputType: 'encoded' })
    .then(h => console.log(h));
"
```

Edit `.env` and populate:
- `SCADA_DOMAIN` (when using `--profile caddy`)
- `POSTGRES_PASSWORD`

Edit `app.env` and populate:
- `CORS_ORIGIN=https://<your-domain>`
- `SCADA_USERNAME`, `SCADA_PASSWORD_HASH`, `SESSION_SECRET`
- `DATABASE_URL` (matching `POSTGRES_PASSWORD` in `.env`, without `?sslmode=disable`) and `DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt`
- `MQTT_BROKER_URL=mqtts://...`, `MQTT_USERNAME`, `MQTT_PASSWORD` (and place custom CA PEM in `./certs/mqtt-ca.crt` with `MQTT_CA_FILE=/etc/scada/certs/mqtt-ca.crt` if using a private CA), plus any site-approved `MQTT_OHT09_TOPIC`, `MQTT_OHT10..19_TOPIC`, `MQTT_INTAKE_TOPIC`, `MQTT_WTP_TOPIC`, and `MQTT_IPS*_TOPIC` mappings

Generate the internal PostgreSQL TLS CA & server certificate before starting the stack (`./certs/pg-ca.crt`, `./certs/pg-server.crt`, `./certs/pg-server.key` with SAN `DNS:db,DNS:scada-handover-db,DNS:localhost,IP:127.0.0.1`):

```bash
./generate-pg-certs.sh
```

---

## 4. Start the Stack

### Option A: Built-in Automatic HTTPS with Caddy (Recommended for Standalone Host)
```bash
docker compose --profile caddy up -d
```

### Option B: Loopback App Only (Behind Your Existing Nginx / Load Balancer)
```bash
docker compose up -d
```
The web UI and API listen on `127.0.0.1:3001`.

Verify readiness:
```bash
curl -fsS http://127.0.0.1:3001/health/ready
```

---

## 5. Backups & Point-in-Time Recovery (pgBackRest)

`db` runs continuous WAL archiving (`zstd` compressed) into the `scada_pgbackrest` Docker volume (`repo1-retention-full=1`, `repo1-retention-diff=7`).

Run an immediate full backup:
```bash
docker exec -u postgres scada-handover-db pgbackrest --stanza=scada --type=full backup
```

Run a differential backup:
```bash
docker exec -u postgres scada-handover-db pgbackrest --stanza=scada --type=diff backup
```

Inspect backup inventory:
```bash
docker exec -u postgres scada-handover-db pgbackrest --stanza=scada info
```
