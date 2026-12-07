# DBL Gandhisagar WebSCADA — Operations & Deployment Runbook

## 1. Production Architecture Summary (Single-KVM Containerized Pods)

- **Isolated Client Pods (`/srv/scadas/<slug>/`)**: Each deployment runs a dedicated 2-container pod (`<slug>-app` + `<slug>-db`) defined by `infra/scada-template/docker-compose.client.yml`.
- **Unified App + Static SPA (`<slug>-app`)**: Built from root `Dockerfile` (`node:20-alpine`, non-root `USER node`, `read_only: true`, `cap_drop: [ALL]`, `mem_limit: 512m`, `cpus: 0.75`, `NODE_OPTIONS=--max-old-space-size=320`, `stop_grace_period: 30s`). Fastify serves `apps/web/dist` (`SERVE_STATIC_WEB=true`, `WEB_DIST_DIR=/app/apps/web/dist`) and listens exclusively on `127.0.0.1:${APP_PORT}:3001`.
- **Database (`<slug>-db`)**: Built from `infra/postgres/Dockerfile` (`postgres:17-bookworm` + `pgbackrest` + `zstd`), attached **only** to an `internal: true` Docker network (`db_internal`) with zero host ports and zero external egress (`mem_limit: 1g`, `cpus: 1.5`). RLS (`002_enable_rls.sql`, `003_scada_sessions.sql`) and monthly `RANGE (bucket_at)` partitions (`004_partition_telemetry.sql`) are applied on initialization.
- **Durable Disk Spool**: If Postgres is temporarily unavailable or paused via `DB_MAINTENANCE_PAUSE_FILE`, `<slug>-app` persists incoming minute/hour/alarm/audit records to `/var/lib/dbl-scada/spool` (`fsync` NDJSON, `SPOOL_MAX_BYTES=536870912`) and replays them FIFO upon recovery.
- **Reverse Proxy & TLS**: Host **Nginx** (`infra/scada-template/nginx-client.conf.tmpl` or `infra/nginx/dbl-scada.conf`) terminates HTTPS (`443`) with Let's Encrypt TLS and proxies `/`, `/api/`, `/api/v1/live` (WebSocket), and `/health/` to `127.0.0.1:${APP_PORT}`.
- **MQTT Gateway**: Local authenticated TLS Mosquitto (`mqtts://127.0.0.1:8883`, `allow_anonymous false`) with read-only upstream bridge from `mqtt.orbitengineerings.com:1883` (`dbl/oht/n25/hanspur`, `dbl/oht/n03-01/khimla`, `dbl/oht/OHMBR-01`, `dbl/oht/n07/khetpaliya`, `dbl/oht/n08-02/jodmi`, `dbl/oht/n14-1/kundaliya`, `dbl/oht/n18/amarpura`, `dbl/oht/n19/kadikhurd`).
- **Auto-Deploy (`infra/scripts/deploy-dbl-scada.sh`)**: Rebuilds hardened container images, ensures monthly partitions, and performs a graceful rolling swap (`30s` SIGTERM drain) of `/srv/scadas/dbl/` (with legacy systemd fallback if `dbl-scada-api.service` is still active).
- **Single-KVM Protection**: Global `10m × 3` container log caps (`infra/docker/daemon.json`), zero external cloud buckets (no S3/R2/B2), zero Slack/Email alerting, **zero auto-delete of live DB rows**, and an **80% disk watermark circuit breaker**.

---

## 2. Common Operations

### Zero-RAM CLI Status Summary
```bash
sudo /opt/dbl-scada/infra/scripts/scada-ops-status.sh
```
Reports CPU load, RAM/Swap, Root Disk %, container status & memory, pending/quarantined spool chunks, DB size, latest `telemetry_minute.bucket_at`, latest `pgBackRest`/dump status, and latest Sunday restore drill result.

### Check Live Services & Logs
```bash
cd /srv/scadas/dbl && docker compose ps
docker logs -f --tail 100 dbl-app
docker logs -f --tail 100 dbl-db
sudo systemctl status nginx mosquitto
sudo nginx -t
```

### Verify Health & Telemetry Ingestion
```bash
curl -fsS http://127.0.0.1:3001/health/ready
docker exec -u postgres dbl-db psql -h /var/run/postgresql -U scada -d scada -c \
  "SELECT oht_id, bucket_at, level_pct_avg, chlorine_mg_l_avg, flow_m3h_avg, sample_count FROM telemetry_minute ORDER BY bucket_at DESC LIMIT 10;"
```

### Backups, Partitions & Restore Drills
- **Run manual backup** (pgBackRest `zstd` + `pg_dump -Fc` fallback, 80% disk circuit breaker, zero DB deletion):
  ```bash
  sudo /opt/dbl-scada/infra/scripts/backup-scada-db.sh
  ls -lh /var/backups/scada/dbl/
  ```
- **Run Sunday restore drill on demand** (ephemeral Postgres 17 container, verifies `telemetry_minute`, logs `PASS/FAIL` to `/var/log/scada-restore-drill.log`):
  ```bash
  sudo /opt/dbl-scada/infra/scripts/sunday-restore-drill.sh
  tail -n 10 /var/log/scada-restore-drill.log
  ```
- **Pre-create next 6 monthly partitions** (idempotent):
  ```bash
  sudo /opt/dbl-scada/infra/scripts/ensure-partitions.sh
  ```
- For full bare-metal and PITR recovery steps, see [DISASTER_RECOVERY_RUNBOOK.md](./DISASTER_RECOVERY_RUNBOOK.md).

### Provision a New Isolated Client Pod or Handover Bundle
- **New isolated client on this KVM:**
  ```bash
  sudo /opt/dbl-scada/infra/scripts/provision-client.sh <client-slug> <domain> <app-port> /opt/dbl-scada
  ```
- **Export secret-free standalone `.tar.gz` handover bundle:**
  ```bash
  /opt/dbl-scada/infra/handover-kit/export-handover-bundle.sh /tmp/handover-out
  ```

### Rotate SCADA Operator Password or Session Secret
```bash
cd /opt/dbl-scada
PW='NEW_STRONG_PASSWORD' pnpm --filter @dbl-scada/api exec tsx -e "import { hashPassword } from './src/auth/password.js'; console.log(await hashPassword(process.env.PW!));"
openssl rand -hex 32
```
Update `SCADA_PASSWORD_HASH` or `SESSION_SECRET` in `/srv/scadas/dbl/app.env` (note `app.env` is loaded via Compose `env_file` so `$argon2id$...` is never `$`-interpolated), then gracefully recreate `dbl-app`:
```bash
cd /srv/scadas/dbl && docker compose up -d --no-deps --force-recreate app
```

### Telemetry Freshness Thresholds (`LIVE` / `STALE` / `OFFLINE`)
Field RTUs (Hanspur, Khimla, Besala, Khetpaliya, Jodmi, Kundaliya, Amarpura, Kadikhurd) publish telemetry roughly every **30–60 seconds**. Backend defaults:
- `FRESHNESS_STALE_SECONDS=180` (3 minutes)
- `FRESHNESS_OFFLINE_SECONDS=600` (10 minutes)

Adjust these values in `/srv/scadas/dbl/app.env` and recreate `dbl-app`.

---

## 3. Linking a Custom Domain Later

1. Point your domain's `A` record to the KVM public IPv4 (and `AAAA` if applicable).
2. Update `server_name` in `/etc/nginx/sites-available/scada-dbl.conf` and issue a Let's Encrypt certificate:
   ```bash
   sudo certbot --nginx -d scada.yourdomain.com
   ```
3. Update `CORS_ORIGIN=https://scada.yourdomain.com` in `/srv/scadas/dbl/app.env` and recreate `dbl-app`:
   ```bash
   cd /srv/scadas/dbl && docker compose up -d --no-deps --force-recreate app
   ```
