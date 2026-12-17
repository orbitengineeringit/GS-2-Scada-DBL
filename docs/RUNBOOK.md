> **17 December 2026 · Production hold.** See the [current release check](RELEASE_CHECK_2026-12-17.md) for live storage evidence, one-minute OHT cutover, report limits and outstanding TLS, capacity and recovery checks. This supersedes older readiness claims.

# DBL Gandhisagar WebSCADA — Operations & Deployment Runbook

## 1. Production Architecture Summary (Single-KVM Containerized Pods)

- **Isolated Client Pods (`/srv/scadas/<slug>/`)**: Each deployment runs a dedicated 2-container pod (`<slug>-app` + `<slug>-db`) defined by `infra/scada-template/docker-compose.client.yml`.
- **Unified App + Static SPA (`<slug>-app`)**: Built from root `Dockerfile` (`node:20-alpine`, non-root `USER node`, `read_only: true`, `cap_drop: [ALL]`, `mem_limit: 512m`, `cpus: 0.75`, `NODE_OPTIONS=--max-old-space-size=320`, `stop_grace_period: 30s`). Fastify serves `apps/web/dist` (`SERVE_STATIC_WEB=true`, `WEB_DIST_DIR=/app/apps/web/dist`) and listens exclusively on `127.0.0.1:${APP_PORT}:3001`.
- **Database (`<slug>-db`)**: Built from `infra/postgres/Dockerfile` (`postgres:17-bookworm` + `pgbackrest` + `zstd`), attached **only** to an `internal: true` Docker network (`db_internal`) with zero host ports and zero external egress (`mem_limit: 1g`, `cpus: 1.5`). `infra/postgres/entrypoint-pg.sh` copies read-only mounted `./certs/pg-server.{crt,key}` (or `server.{crt,key}`) into writable `/var/lib/postgresql/certs` (`postgres:postgres`, `0600` key) and enables TLS (`ssl=on`, `TLSv1.2+`); `<slug>-app` validates the connection via `DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt` (no `?sslmode=disable`). RLS (`002_enable_rls.sql`, `003_scada_sessions.sql`), monthly `RANGE (bucket_at)` partitions (`004_partition_telemetry.sql`), and monthly `RANGE (sampled_at)` partitions (`011_partition_process_observations.sql` across `intake_observations`, `wtp_observations`, and all 10 `ips*_observations`, zero auto-delete) are applied cleanly.
- **Durable Disk Spool**: If Postgres is temporarily unavailable or paused via `DB_MAINTENANCE_PAUSE_FILE`, `<slug>-app` persists incoming minute/hour/alarm/audit and process observation records to `/var/lib/dbl-scada/spool` (`fsync` NDJSON, `SPOOL_MAX_BYTES=536870912`) and replays them FIFO upon recovery.
- **Reverse Proxy & TLS**: Host **Nginx** (`infra/scada-template/nginx-client.conf.tmpl` or `infra/nginx/dbl-scada.conf`) terminates HTTPS (`443`) with Let's Encrypt TLS and proxies `/`, `/api/`, `/api/v1/live` (WebSocket), and `/health/` to `127.0.0.1:${APP_PORT}`.
- **MQTT Gateway**: Local authenticated TLS Mosquitto (`mqtts://127.0.0.1:8883`, `allow_anonymous false`) with read-only upstream bridge from `mqtt.orbitengineerings.com:1883` (`dbl/oht/n25/hanspur`, `dbl/oht/n03-01/khimla`, `dbl/oht/OHMBR-01`, `dbl/oht/n07/khetpaliya`, `dbl/oht/n08-02/jodmi`, `dbl/oht/n14-1/kundaliya`, `dbl/oht/n18/amarpura`, `dbl/oht/n19/kadikhurd`, `dbl/oht/n28/ratanpura`, plus `dbl/gandhisagar/intake/#`, `dbl/gandhisagar/wtp/#`, `dbl/gandhisagar/ips/#`).
- **Auto-Deploy (`infra/scripts/deploy-dbl-scada.sh`)**: Rebuilds hardened container images, ensures internal PostgreSQL TLS CA certs exist, applies idempotent SQL migrations (`db/migrations/*.sql`) and `db/seed/001_seed_ohts.sql` against `<slug>-db` (zero drop/truncate/delete), runs `ensure-partitions.sh` (+6m ahead), performs a graceful rolling swap (`30s` SIGTERM drain) of `/srv/scadas/dbl/`, and verifies both `/health/live` and `/health/ready`.
- **Single-KVM Protection**: Global `10m × 3` container log caps (`infra/docker/daemon.json`), zero external cloud buckets (no S3/R2/B2), zero Slack/Email alerting, **zero auto-delete of live DB rows**, and an **80% disk watermark circuit breaker**.

---

## 2. Common Operations

### Zero-RAM CLI Status Summary
```bash
sudo /opt/dbl-scada/infra/scripts/scada-ops-status.sh
```
Reports CPU load, RAM/Swap, Root Disk %, container status & memory, pending/quarantined spool chunks, `DATABASE_SSL_CA` & `DATABASE_URL` TLS check, DB size & row counts across `ohts`, `telemetry_minute`, `intake_observations`, `wtp_observations`, all 10 `ips*_observations`, and `process_trip_events`, latest `pgBackRest`/dump status, and latest Sunday restore drill result.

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
- **Pre-create next 6 monthly partitions** (idempotent across `telemetry_minute`, `telemetry_hour`, `intake_observations`, `wtp_observations`, and all 10 `ips*_observations` when partitioned via `004` / `011`, zero auto-delete):
  ```bash
  sudo /opt/dbl-scada/infra/scripts/ensure-partitions.sh
  ```
- **Internal PostgreSQL TLS CA (`DATABASE_SSL_CA`)**: `infra/scada-template/provision-client.sh` (and `infra/handover-kit/generate-pg-certs.sh`) generates `./certs/pg-ca.crt`, `./certs/pg-server.crt`, and `./certs/pg-server.key` (`0600` key, SAN `DNS:db,DNS:${SLUG}-db,DNS:localhost,IP:127.0.0.1`), mounts `./certs` read-only into `db` (`/etc/postgresql/certs`) and `app` (`/etc/scada/certs`), omits `?sslmode=disable` from `DATABASE_URL`, and sets `DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt`.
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
Field RTUs (Hanspur, Khimla, Besala, Khetpaliya, Jodmi, Kundaliya, Amarpura, Kadikhurd, Ratanpura — `OHT-09`, `130 KL`, pending GPS) publish telemetry roughly every **30–60 seconds**. Backend defaults:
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

## Intake Well

The gateway sends Intake on the existing authenticated WebSocket. The initial snapshot includes `intake`. Subsequent `intake.delta` frames replace the current Intake state. OHTs use their existing ID namespace and telemetry frames.

For the Gandhisagar deployment, copy the active `MQTT_INTAKE_TOPIC`, `INTAKE_TAG_MAP`, `MQTT_WTP_TOPIC` and `WTP_TAG_MAP` settings from the project `.env.example` into the gateway's runtime `app.env`. Both maps use `contract-ids` for publishers using the project signal names. Use an explicit JSON map for a site adapter with different names. After recreating the gateway, check the subscription grants for both topics in its logs.

1. Apply `db/migrations/005_intake_observations.sql` after the existing migrations. Keep the database URL and broker credentials on the gateway. Field operation requires the private authenticated TLS broker.
2. Configure `MQTT_INTAKE_TOPIC` with the approved exact topic. Set `INTAKE_TAG_MAP` to a JSON object mapping logical IDs to the RTU's distinct tag strings. Example development mapping: `{"p03_run":"fixture_run","pt02_bar":"fixture_pressure"}`. Existing tags must already supply engineering units. The field adapter must handle raw counts, integer status bits, scaling and polarity before emitting this contract.
3. The adapter sends one JSON envelope with `device_id` equal to `INTAKE-01`, `boot_id`, increasing integer `seq`, ISO timestamp `ts` including timezone, and partial `signals`. Each mapped tag supplies `{"value":0,"quality":"good"}` or a boolean feedback value. Missing, uncertain and bad quality are explicit. Packets may update any subset of mapped signals. Set `INTAKE_FLOW_DIRECTION` to `toward_wtp` or `away_from_wtp` only after the site confirms positive direction.
4. History and CSV accept the same signal, UTC interval and resolution. The UI shows IST. Intervals include the start and exclude the end. Bucketed results show the latest observation of each signal, including its quality. Intake alarms display reported trip assertions. Analog alarm thresholds require engineering approval. Memory history holds the latest 24,000 observations per source. PostgreSQL uses the indexed observation table and existing replay spool.
5. Run `pnpm build` then `node scripts/verify_intake.cjs` with Playwright and its browsers installed. Set `PLAYWRIGHT_MODULE_PATH` for an external Playwright installation, `CHROME_PATH` for system Chrome and `INTAKE_QA_REFERENCE` for the optional reference overlay. The script uses isolated loopback MQTT and disposable test authentication. For the SQL verification, set `INTAKE_TEST_DATABASE_URL` to an isolated local database and run `node scripts/verify-intake-postgres.mjs`. The test creates and removes its own schema.

### VT pump and pipe animation

A cutaway in each pump bowl shows the impeller turning on fresh RUN feedback. Its animation speed is illustrative. Well level uses the measured usable span. Flow through a branch elbow uses the optional signed branch measurements `p01_flow_m3h` through `p04_flow_m3h`; normalize positive values to mean delivery from the pump into the header. Leave these mappings absent if the RTU provides no such measurements.

Enable `INTAKE_MANIFOLD_CONFIRMED=true` only after confirming the drawn sequence of tees up to the common meter, with no other takeoffs or sources between them. Internal header travel then uses conservation of flow from the signed downstream meter, subtracting each downstream branch at the same sample time. Missing branch evidence stops the calculation at that tee. The unmatched upstream elbow stays static. A continuous blue-green strip illustrates the pipe interior across all four branches, the elbow and the header. Only directional marks represent measured travel. The strip remains visible at zero flow and with unknown telemetry. Pipe fullness requires independent site evidence.

## Water treatment plant

Open `/wtp` after sign-in. Set `MQTT_WTP_TOPIC` to the approved exact topic and `WTP_TAG_MAP` to a JSON object pairing WTP signal IDs with distinct RTU tags. The WTP contract is in `packages/contracts/src/wtp.ts`. The packet envelope uses `device_id` equal to `WTP-01`, a boot ID, increasing sequence number, sample timestamp and partial tag observations. The gateway owns the subscription. The UI has no process controls.

Use positive flow for travel in the direction drawn and negative flow for the reverse direction. Supply measured depths in metres, independently calibrated tank fill in percent, pressure in bar and filter flow in cubic metres per minute. Preserve missing and bad-quality observations. Verify each motor's RUN and TRIP polarity before mapping it. The labelled demo uses the development simulator gate.

Run `pnpm build` and `node scripts/verify_wtp.cjs` with Playwright and local browser engines available. The script creates isolated MQTT, HTTP and WebSocket connections and records fixture evidence in `docs/evidence/wtp`. Set `WTP_QA_REFERENCE` to the operator's artwork to generate the desktop comparison.

Apply migration `db/migrations/006_wtp_observations.sql` before using PostgreSQL history. To verify pagination, CSV parity and spool replay on a disposable loopback database, set `WTP_TEST_DATABASE_URL` and run `node scripts/verify-intake-postgres.mjs --wtp`.

## IPS stations

Apply migrations 007 through 009 before enabling database history. Configure each station independently using the paired MQTT topic and tag map examples in `.env.example`. Use `contract-ids` only when the publisher uses the signal names in `packages/contracts/src/ips.ts`. Set the packet device_id to IPS-01, IPS-03, IPS-04, IPS-06, IPS-07.1, IPS-08, IPS-12, IPS-17, IPS-18 or IPS-20 as appropriate. Disable demo simulation before enabling mappings. Positive inlet flow runs toward the tank. Positive branch flow runs toward the discharge header. Confirm polarity and tank calibration with the site. Use an authenticated private TLS broker for production. Run `node scripts/verify_ips.cjs` after the build with the same Playwright configuration as Intake.

Use MQTT_IPS071_TOPIC and IPS071_TAG_MAP for IPS-07.1. IPS-04 uses header_pressure_bar for pumps 1–3 and header2_pressure_bar for pumps 4–5. The two-pump stations use only p01 and p02 signals with pt01_bar and pt02_bar, plus header_pressure_bar. Map level_pct independently from level_m. Missing calibration leaves the vessel hatched.


## WTP process sections · 2026-12-13

For WTP-01 verify the approved tag list, quality, calibration and engineering units before configuring WTP_TAG_MAP. Use IO_FB1_ROF through IO_FB16_ROF directly in m³/h for filterNN_flow_m3h. Do not scale by 60 or substitute FLW_R_17..32. Missing tags require an update on the upstream publisher. Run node scripts/verify_wtp_sections.cjs with the local browser harness for responsive and loopback checks. Record with node scripts/record_plants_mobile.cjs --sections.

Use node scripts/record_plants_mobile.cjs --desktop with Chrome and FFmpeg to capture the overview followed by all six sections and their motion evidence. See docs/evidence/wtp/desktop-contact.png for the stills.


## CWR instruments · 2026-12-14

Map approved logical IDs via WTP_TAG_MAP on the existing WTP topic. See CWR_FEEDERS, CWR_METER_FIELDS, CWR_MOTORS and CWR_PROBES in packages/contracts/src/wtp.ts. Confirm power factor as a ratio in [-1,1], RMS magnitudes, power units and temperature in degrees Celsius. For frames above 32 KiB, send partial WTP observations with distinct increasing sequence numbers. Run node scripts/verify_cwr.cjs after pnpm build using the local Chrome harness.


### Process trip events

Apply `db/migrations/010_process_trip_events.sql` after migrations 001 through 009 in a test database first. Verify the gateway role has SELECT and INSERT on the observation tables, SELECT, INSERT and UPDATE on process_trip_events, and INSERT on audit_log. Check an approved trip point using a staging fixture before production deployment. Confirm a good TRUE creates one event, repeated TRUE keeps the same event, acknowledgement records the operator and session fingerprint, and a good FALSE closes the original event. Unavailable feedback leaves the last trip open. Verify the audit row with action PROCESS_TRIP_ACK. Investigate write failures in the gateway spool and database logs. The trigger runs inside the observation transaction.

The journal starts with newly inserted readings. Historical samples are still available under Trip samples & CSV. No existing observations are backfilled. Only mapped trip tags in the selected plant or IPS station are included. WTP supports a section filter. The recent event list selects up to 200 records for the requested state with active events first. Text search, sorting and priority apply to that list. Process bulk review applies only to matching visible event IDs confirmed in the dialog. Counts cover the selected equipment. The bell counts fresh asserted feedback even after acknowledgement. No acknowledgement writes to equipment. The demo and development memory journals are isolated, nonpersistent and limited to 2,000 recent events each per source.
