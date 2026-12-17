# WebSCADA Single-KVM Disaster Recovery & Operations Runbook

> **Scope:** Single-KVM host (`193 GiB` disk) running isolated 2-container WebSCADA client pods under `/srv/scadas/<slug>/`.
> **Hard Policy:** Zero external cloud storage (no S3/R2/B2, no 2nd VPS), zero Slack/Email alerting, and **zero auto-deletion of live database rows**.

---

## 1. Single-KVM Container Pod Architecture

Each WebSCADA deployment runs in an isolated directory `/srv/scadas/<slug>/` (for example `/srv/scadas/dbl/`):

| Component | Container / Path | Isolation & Resource Caps |
|---|---|---|
| **App + Static SPA** | `<slug>-app` (`dbl-scada-app:latest`) | `read_only: true`, `tmpfs /tmp (64m, noexec, nosuid)`, `cap_drop: [ALL]`, `no-new-privileges:true`, `pids_limit: 128`, `mem_limit: 512m`, `cpus: 0.75`, `NODE_OPTIONS=--max-old-space-size=320`, `stop_grace_period: 30s`, bound strictly to `127.0.0.1:${APP_PORT}:3001`. |
| **PostgreSQL 17 + pgBackRest** | `<slug>-db` (`dbl-scada-pg17:latest`) | Attached **only** to `internal: true` Docker network (`db_internal`), zero host ports, zero internet egress; internal TLS (`./certs/pg-server.{crt,key}` staged to `/var/lib/postgresql/certs` with `0600` key, verified by `<slug>-app` via `DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt`); `mem_limit: 1g`, `cpus: 1.5`, `pids_limit: 128`, `stop_grace_period: 30s`. |
| **Durable Spool & Exports** | `./data/spool`, `./data/exports` | `fsync` NDJSON disk WAL spool (`SPOOL_MAX_BYTES=536870912`, 256 MiB free-disk guard) protects live telemetry during DB maintenance or outages. |
| **pgBackRest Repository** | `./backups/pgbackrest` | Local `zstd`-compressed PITR archive (`repo1-retention-full=1`, `repo1-retention-diff=7`). |
| **Global Log Caps** | `infra/docker/daemon.json` | `/etc/docker/daemon.json` + per-service `json-file` caps (`max-size: 10m`, `max-file: 3`). |
| **TLS Ingress** | Host Nginx (`/etc/nginx/sites-available/scada-<slug>.conf`) | Per-client Nginx vhost proxying HTTPS (`443`) + WSS (`/api/v1/live`) to `127.0.0.1:${APP_PORT}`. |

---

## 2. Zero Auto-Delete Policy & Disk-Capped PITR

1. **Zero Auto-Delete of Live DB Rows:**
   - `infra/scripts/backup-scada-db.sh` **never** runs `DELETE FROM telemetry_minute`, `DELETE FROM telemetry_hour`, `DELETE FROM alarm_events`, or `DELETE FROM audit_log`.
   - `telemetry_minute` and `telemetry_hour` use UTC monthly `RANGE (bucket_at)` partitions (`db/migrations/004_partition_telemetry.sql`); `intake_observations`, `wtp_observations`, and all 10 `ips*_observations` (`ips01`, `ips03`, `ips04`, `ips06`, `ips071`, `ips08`, `ips12`, `ips17`, `ips18`, `ips20`) use UTC monthly `RANGE (sampled_at)` partitions (`db/migrations/011_partition_process_observations.sql`), all maintained +6 months ahead by `infra/scripts/ensure-partitions.sh` with zero auto-delete.
2. **Disk-Capped pgBackRest + Fallback Dumps:**
   - **Full backup:** Weekly on Sunday (or on first run if no full backup exists).
   - **Differential backup:** Daily Monday–Saturday.
   - **Continuous WAL archiving:** `archive_mode = on`, `wal_level = replica`, `wal_compression = zstd`, `archive_timeout = 300`, `synchronous_commit = on`.
   - **Retention:** `repo1-retention-full=1`, `repo1-retention-diff=7`, `repo1-retention-archive-type=diff`, `repo1-retention-archive=7` — expires **superseded WAL archive files ONLY**.
   - **Custom fallback:** `pg_dump -Fc -Z 6` saved to `/var/backups/scada/<slug>/scada_<slug>_<timestamp>.dump` (always retains at least the newest dump; prunes older dumps after 7 days) alongside `schema_<slug>_<timestamp>.sql.zst` and compose/Nginx configs.
3. **80% Disk Watermark Circuit Breaker:**
   - Before writing any new backup or running a restore drill, scripts check `df -P` disk usage.
   - If disk usage is **`>= 80%`**, `backup-scada-db.sh` expires superseded pgBackRest archive files and older `.dump` files first, re-checks disk %, and **aborts new backup writes** if still `>= 80%` so the 193 GiB KVM disk never reaches 100%.

---

## 3. Recommended Host Cron Schedule (Single KVM)

Install `/etc/docker/daemon.json` from `infra/docker/daemon.json` and restart Docker once during setup:
```bash
sudo mkdir -p /etc/docker
sudo cp /opt/dbl-scada/infra/docker/daemon.json /etc/docker/daemon.json
sudo systemctl reload docker || sudo systemctl restart docker
```

Configure root crontab (`sudo crontab -e`) for automated backups, monthly partition pre-creation, and Sunday restore drills:
```cron
# Daily pgBackRest + pg_dump fallback (01:15 UTC / 06:45 IST)
15 1 * * * /opt/dbl-scada/infra/scripts/backup-scada-db.sh

# Pre-create next 6 monthly partitions on the 1st of every month (00:30 UTC)
30 0 1 * * /opt/dbl-scada/infra/scripts/ensure-partitions.sh >> /var/log/scada-partitions.log 2>&1

# Sunday automated ephemeral restore drill (02:30 UTC / 08:00 IST)
30 2 * * 0 /opt/dbl-scada/infra/scripts/sunday-restore-drill.sh
```

Check operational health at any time with zero extra RAM overhead:
```bash
sudo /opt/dbl-scada/infra/scripts/scada-ops-status.sh
```

---

## 4. Client Provisioning & Standalone Handover Workflow

### Provision a New Isolated Client Pod on the Single KVM
```bash
sudo /opt/dbl-scada/infra/scripts/provision-client.sh <client-slug> <domain> <app-port> /opt/dbl-scada
```
This creates `/srv/scadas/<client-slug>/` with freshly generated `POSTGRES_PASSWORD` (`.env`), `SESSION_SECRET` / `DATABASE_URL` (`app.env`, no `?sslmode=disable`), internal PostgreSQL TLS CA + server cert (`./certs/pg-ca.crt`, `pg-server.crt`, `pg-server.key` with `DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt`), isolated `db_internal` networking, and an isolated Nginx vhost. Replace `SCADA_USERNAME`, `SCADA_PASSWORD_HASH`, and `MQTT_*` in `/srv/scadas/<client-slug>/app.env`, issue TLS via `certbot`, and run `docker compose up -d`.

### Export a Standalone Client Handover Bundle
Build the images and export a secret-free `.tar.gz` bundle (zero DBL `.env` files, certs, or live data):
```bash
docker build -t dbl-scada-app:latest -f Dockerfile .
docker build -t dbl-scada-pg17:latest -f infra/postgres/Dockerfile infra/postgres
./infra/handover-kit/export-handover-bundle.sh /tmp/handover-out
```
Hand the resulting `webscada-handover-bundle-*.tar.gz` (and `.sha256`) to the client and follow `infra/handover-kit/README_HANDOVER.md`.

---

## 5. Step-by-Step Bare-Metal / Fresh-KVM Restore Instructions

### Scenario A: Restore Latest State (or Point-in-Time) from `pgBackRest`

1. **Provision or prepare the host and pod directory** (`/srv/scadas/<slug>/`):
   - Install Docker Engine + Compose v2, restore `/srv/scadas/<slug>/docker-compose.yml`, `/srv/scadas/<slug>/.env` (`chmod 600`), `/srv/scadas/<slug>/app.env` (`chmod 600`), and `/srv/scadas/<slug>/backups/pgbackrest/`.
2. **Stop the pod cleanly** (if running):
   ```bash
   cd /srv/scadas/<slug>
   docker compose down
   ```
3. **Move any damaged `pgdata` aside** (never delete before verifying the restore):
   ```bash
   mv /srv/scadas/<slug>/data/pgdata "/srv/scadas/<slug>/data/pgdata.broken.$(date -u +%Y%m%dT%H%M%SZ)"
   mkdir -p /srv/scadas/<slug>/data/pgdata/pgdata
   ```
4. **Run `pgBackRest` restore into `./data/pgdata/pgdata`**:
   - **Latest committed state:**
     ```bash
     docker run --rm --network none \
       -v /srv/scadas/<slug>/data/pgdata:/var/lib/postgresql/data \
       -v /srv/scadas/<slug>/backups/pgbackrest:/var/lib/pgbackrest:ro \
       --entrypoint bash dbl-scada-pg17:latest -c "
         set -euo pipefail
         mkdir -p /var/lib/postgresql/data/pgdata
         chown -R postgres:postgres /var/lib/postgresql/data
         sed -e 's|__REPO1_PATH__|/var/lib/pgbackrest|g' \
             -e 's|__RETENTION_FULL__|1|g' \
             -e 's|__RETENTION_DIFF__|7|g' \
             -e 's|__STANZA__|scada|g' \
             -e 's|__PGDATA__|/var/lib/postgresql/data/pgdata|g' \
             /etc/pgbackrest/pgbackrest.conf.tmpl > /etc/pgbackrest/pgbackrest.conf
         chown postgres:postgres /etc/pgbackrest/pgbackrest.conf
         su -s /bin/sh postgres -c 'pgbackrest --stanza=scada --delta restore'
       "
     ```
   - **Point-in-Time Recovery (PITR) to a specific UTC timestamp** (e.g., `2026-12-08 06:00:00+00`):
     Replace the `pgbackrest` line above with:
     ```bash
     su -s /bin/sh postgres -c "pgbackrest --stanza=scada --delta --type=time --target='2026-12-08 06:00:00+00' --target-action=promote restore"
     ```
5. **Start the database container first and verify WAL replay**:
   ```bash
   cd /srv/scadas/<slug>
   docker compose up -d db
   docker logs -f <slug>-db
   ```
   Wait for `database system is ready to accept connections` and healthy status.
6. **Verify row counts and integrity**:
   ```bash
   docker exec -u postgres <slug>-db psql -h /var/run/postgresql -U scada -d scada -c "
     SELECT COUNT(*) AS ohts FROM ohts;
     SELECT COUNT(*) AS minute_rows, MAX(bucket_at) AS latest_minute FROM telemetry_minute;
     SELECT COUNT(*) AS intake_rows FROM intake_observations;
     SELECT COUNT(*) AS wtp_rows FROM wtp_observations;
     SELECT COUNT(*) AS trip_rows FROM process_trip_events;
     SELECT COUNT(*) AS alarm_rows FROM alarm_events;
     SELECT COUNT(*) AS audit_rows FROM audit_log;
   "
   ```
7. **Start the application container and verify readiness**:
   ```bash
   docker compose up -d app
   curl -fsS http://127.0.0.1:<APP_PORT>/health/ready
   ```

---

### Scenario B: Restore from Custom `pg_dump -Fc` Fallback (No `pgBackRest` Repo)

Use this when recovering onto a clean server with only `/var/backups/scada/<slug>/scada_<slug>_<timestamp>.dump`:

1. **Create a fresh empty `pgdata` directory and start `db` ONLY**:
   ```bash
   cd /srv/scadas/<slug>
   docker compose down
   rm -rf ./data/pgdata/*
   docker compose up -d db
   ```
   Wait until `<slug>-db` is healthy (`docker ps`).
2. **Restore the custom dump cleanly**:
   ```bash
   DUMP_FILE="/var/backups/scada/<slug>/scada_<slug>_YYYYMMDDTHHMMSSZ.dump"
   docker cp "${DUMP_FILE}" <slug>-db:/tmp/restore.dump
   docker exec -u postgres <slug>-db pg_restore \
     -h /var/run/postgresql -U scada -d scada \
     --clean --if-exists --no-owner --no-privileges /tmp/restore.dump
   docker exec <slug>-db rm -f /tmp/restore.dump
   ```
3. **Re-apply partitions check, verify integrity, and start `app`**:
   ```bash
   /opt/dbl-scada/infra/scripts/ensure-partitions.sh
   docker exec -u postgres <slug>-db psql -h /var/run/postgresql -U scada -d scada \
     -c "SELECT COUNT(*), MAX(bucket_at) FROM telemetry_minute;"
   docker compose up -d app
   curl -fsS http://127.0.0.1:<APP_PORT>/health/ready
   ```
