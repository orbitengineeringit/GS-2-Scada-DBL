> **17 December 2026 · Production hold.** See the [current release check](docs/RELEASE_CHECK_2026-12-17.md) for live storage evidence, one-minute OHT cutover, report limits and outstanding TLS, capacity and recovery checks. This supersedes older readiness claims.

# Production Readiness & Go-Live Blockers Report
## Project: Dilip Buildcon Limited (DBL) — Gandhisagar Package, District Neemuch
**System:** 12-OHT Water Supply Monitoring WebSCADA  
**Status:** HARDENED STAGING BUILD — PRODUCTION SIGNOFF BLOCKED PENDING EXTERNAL INFRASTRUCTURE & SITE APPROVALS

---

## 1. Executive Summary

The **DBL Gandhisagar WebSCADA** monorepo (`@dbl-scada/contracts`, `@dbl-scada/api`, `@dbl-scada/web`) has undergone transport, configuration, authentication, telemetry, and supply-chain hardening. In strict accordance with **PRD §6, §14** and **AGENTS.md**, the system must **NOT** be marked production-live until every external operational action and engineering sign-off listed below is completed.

---

## 2. Critical Production Blockers (P0 / P1)

| Blocker ID | Category | Current Status | Production Requirement for Sign-off |
|---|---|---|---|
| **BLK-01** | **MQTT Broker Security** | Prototype/dev defaults use unencrypted TCP `1883` (`mqtt.orbitengineerings.com` / `broker.hivemq.com`). `env.ts` **fails closed** in `NODE_ENV=production` on `broker.hivemq.com` or non-TLS `mqtt://`/`ws://`. | Provision a private authenticated TLS broker (`mqtts://...:8883` or `wss://`) with per-RTU client certificates/credentials and topic ACLs. |
| **BLK-02** | **RTU Topic & Payload Approval** | `OHT-01..OHT-09` (`OHT-09` = `OHT N28 Ratanpura`, `dbl/oht/n28/ratanpura`, `130 KL`, pending GPS) topic/payload adapters implemented; `OHT-10..OHT-12` use contract schema in `packages/contracts/src/telemetry.ts`. | Field RTU contractor must sign off exact topic strings, QoS (QoS 1 recommended), retain policy (`retain=false`), and payload format for `OHT-10..OHT-12` (and site GPS/staging for `OHT-09`). |
| **BLK-03** | **Level Transmitter Calibration** | `OHT-01..OHT-09` configured (`OHT-01` 230 KL / 4.5 m, `OHT-07` capacity null, `OHT-09` 130 KL / height pending); `OHT-10..OHT-12` use direct `level_pct` without site survey. | Site engineer must sign off physical tank heights, sensor mounting offsets, and usable capacities (KL) for `OHT-07`, `OHT-09` staging/GPS, and `OHT-10..OHT-12`. |
| **BLK-04** | **Chlorine Sensor & Alarms Approval** | Displays `chlorine_mg_l`; safety alarm thresholds remain disabled by default. | Site engineer must confirm free residual vs total chlorine measurement and approve low/high alarm setpoints, dwell, and hysteresis. |
| **BLK-05** | **Flow Meter & FCV Verification** | Displays `Measured Flow` (`flow_m3h`) and `Totalizer` (`totalizer_m3`); FCV register mapping open (`D13`). | Field confirmation of inlet/outlet installation, reverse-flow semantics, totalizer rollover behavior, and whether physical FCV telemetry exists. |
| **BLK-06** | **Always-On Persistent Host & TLS** | Docker dev harness (`docker-compose.yml`) is loopback-only (`127.0.0.1`) for local testing. | Deploy `apps/api` on an always-on container/VM host (ECS, Kubernetes, Railway, or Linux VM) behind HTTPS/WSS TLS termination. Serverless lambdas are prohibited. |
| **BLK-07** | **Supabase Quota & Retention** | Batch writes target `telemetry_minute` / `telemetry_hour` rollups; RLS policies checked into `db/migrations/002_enable_rls.sql`. | Verify retention purge jobs (30-day minute + 12-month hour) stay within the 500 MB Supabase Free quota (or upgrade tier) and enable automated backups. |

---

## 3. Application & Configuration Security Controls Implemented

- [x] **Fail-Closed Production Environment (`apps/api/src/config/env.ts`):** Blocks `NODE_ENV=production` startup if `SESSION_SECRET` (<32 chars or weak/default), `SCADA_USERNAME`, `SCADA_PASSWORD_HASH` (missing, invalid PHC, mock salt `dGVzdHNhbHR2YWx1ZQ`, or known dev/example hashes), `CORS_ORIGIN` (missing or `*`), `COOKIE_SECURE !== true`, `MQTT_BROKER_URL` (public `broker.hivemq.com` or non-TLS `mqtt://`/`ws://`), `MQTT_ALLOW_INSECURE_PROTOTYPE=true`, or placeholder `DATABASE_URL` when `STORAGE_MODE=postgres`. Fixes Zod boolean string coercion so `"false"` never evaluates to `true`.
- [x] **No Secrets in Source, Docs, or Frontend Bundle:** `.gitignore` ignores `.env`, `.env.*`, `apps/*/.env`, `temp_exports/`, `*.key`, `*.pem`, `*.p12`, `*.pfx`. `.env.example`, `README.md`, and `PRODUCTION_READINESS.md` contain placeholders only. `apps/web/vite.config.ts` enforces `build.sourcemap = false` and injects zero `process.env` secrets.
- [x] **Explicit CORS & WebSocket CSWSH Protection (`apps/api/src/server.ts`):** Replaces permissive `origin: true` with explicit `CORS_ORIGIN` allowlist parsing (disallows `*` and untrusted origins with `403`, never sends wildcard ACAO with credentials). WebSocket `/api/v1/live` validates `Origin` against the allowlist (and requires `Origin` in production) to block Cross-Site WebSocket Hijacking.
- [x] **HTTP Security Headers & Body Limits (`apps/api/src/server.ts`):** Sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`, `Cross-Origin-Opener-Policy: same-origin`, strict `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), and `Strict-Transport-Security` (in production/HTTPS). Sets `bodyLimit: 1_048_576` (1 MiB), `trustProxy: false`, exact pathname matching on public auth routes, sanitized `setErrorHandler` / `setNotFoundHandler` (no stack/SQL/host leakage), and minimized `/health/live` & `/health/ready` responses.
- [x] **Local Docker Harness Hardening (`docker-compose.yml`, `docker/mosquitto.conf`):** Binds Mosquitto (1883) and Postgres (5432) strictly to `127.0.0.1` and parameterizes DB credentials with explicit dev-only warnings.
- [x] **Read-Only SCADA & Session/CSRF/Telemetry Hardening:** Server-side Argon2id auth, HMAC-signed HttpOnly Secure SameSite cookies, CSRF token enforcement, role checks, IDOR protection, Zod MQTT payload validation, prototype-pollution guards, and CSV/XLSX formula-injection escaping.
- [x] **Internal PostgreSQL TLS & Partitioned Zero-Auto-Delete Storage:** `apps/api/src/config/env.ts` and `db.ts` forbid `?sslmode=disable` and non-loopback plaintext PostgreSQL connections, requiring `DATABASE_SSL_CA` (`/etc/scada/certs/pg-ca.crt`). `infra/postgres/entrypoint-pg.sh`, `infra/scada-template/`, and `infra/handover-kit/` provision and mount internal CA certs (`pg-ca.crt`, `pg-server.crt`, `pg-server.key`), while `004_partition_telemetry.sql` + `011_partition_process_observations.sql` + `infra/scripts/ensure-partitions.sh` maintain monthly UTC partitions (+6m ahead) with zero auto-delete.

---

## 4. Supply-Chain & Dependency CVE Audit (`pnpm audit`)

### Remediation Applied
- Removed unused `@fastify/static` and `@fastify/sensible` from `apps/api/package.json`, eliminating runtime `cross-spawn` (critical), `@fastify/static` (high/moderate), `glob`, and `minimatch` transitive advisories.
- Upgraded `ws` to `8.23.1` across `apps/api`, `@fastify/websocket`, and `mqtt`, resolving `GHSA-37g9-w4hg-h9qr` (high: memory exhaustion DoS).
- Upgraded root `vitest` from `1.6.0` to `1.6.1`, resolving `GHSA-9crc-q9x8-hgqq` (critical, dev-only).
- **Audit Count:** Reduced total vulnerabilities from **46 (`5 critical, 11 high, 24 moderate, 6 low`)** to **39 (`4 critical [dev-only], 9 high, 20 moderate, 6 low`)**; **production dependency audit (`pnpm audit --prod`) reports `0 critical, 8 high, 12 moderate, 5 low`**.

### Remaining Advisories Requiring Planned Major Upgrades & Compensating Controls

| Package | Advisory / Severity | Installed → Patched | Impact & Compensating Controls |
|---|---|---|---|
| `fastify` & `find-my-way` | `GHSA-jx2c-rxcm-jvmq`, `GHSA-667r-xxjv-c9mm`, `GHSA-p68q-wchp-6fh7`, `GHSA-hwr6-493r-vm6h`, `GHSA-9q9j-q6p8-xq58`, `GHSA-c96f-x56v-gq3h` (High) | `4.29.1` → `>=5.12.2` (Major breaking upgrade across Fastify plugins) | Server runs HTTP/1.1 (`trustProxy: false`, `bodyLimit: 1 MiB`), validates inputs with Zod instead of Fastify JSON schemas, normalizes exact pathnames in `onRequest` before routing, and sanitizes all errors. Schedule Fastify v5 + `@fastify/*` major upgrade in dedicated release. |
| `zod` | `GHSA-mrhx-c7xc-m3w5` (High) | `3.25.76` → `>=4.6.6` (Major v4 breaking change) | Fastify `bodyLimit: 1 MiB` and MQTT `16 KiB` cap bound input sizes before Zod parsing. Schedule Zod v4 migration across `@dbl-scada/contracts` and `apps/api`. |
| `react-router` | `GHSA-x8j4-g9rr-8j87` (High) | `6.30.6` → `>=7.18.3` (Major v7 upgrade) | Pure client-side SPA with fixed routes (`/login`, `/dashboard`, `/oht/:ohtId`, `/trends`, `/alarms`, `/history`), no SSR hydration, and no user-controlled redirect paths. |
| `vitest` / `tinypool` / `cross-spawn` / `vite` | `GHSA-5xrq-8626-4rwp`, `GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr`, `GHSA-ghv9-86vm-4v8m`, `GHSA-587h-7wmj-h5pm` (Critical/High, dev-only) | `vitest@1.6.1`, `vite@5.4.21` | **Dev/test/build tools only** — not shipped in production runtime containers (`apps/web` serves static built assets with `sourcemap: false`; never expose Vitest UI or Vite dev server on untrusted networks). |
| `echarts` | `GHSA-fgmj-fm8m-jvvx` (Moderate) | `5.6.0` → `>=6.1.0` | Chart tooltip formatters avoid raw HTML string interpolation (use DOM `textContent`), plus strict CSP header. |

---

## 5. Action Required Outside Repo (Before Go-Live)

1. **Private MQTT Broker TLS & ACL Provisioning:**
   - Replace prototype TCP `1883` brokers with a dedicated private broker listening on TLS port `8883` (`mqtts://`) with TLS 1.2+/1.3 certificates.
   - Enforce `allow_anonymous false`, per-RTU client credentials or mTLS certificates, and topic ACLs restricting each RTU to publish only its own `OHT-XX` topic and `apps/api` to subscribe read-only.
   - Do **not** reuse `docker-compose.yml` or `docker/mosquitto.conf` (which enable `allow_anonymous true` for local loopback testing only) in staging or production.
2. **Production Secrets Generation & Key Rotation:**
   - Generate a unique `SESSION_SECRET` (`>= 64` hex chars via `crypto.randomBytes(32).toString('hex')`).
   - Create production operator credentials and store **only** the Argon2id PHC hash in `SCADA_PASSWORD_HASH` via the hosting secret manager (never commit `.env` or plaintext credentials).
   - Rotate `SESSION_SECRET`, `SCADA_PASSWORD_HASH`, MQTT credentials, and PostgreSQL passwords at least every 90 days and immediately upon personnel or vendor changes.
3. **Hosting, HTTPS/WSS Termination & Environment Variables:**
   - Deploy `apps/api` on an always-on Node.js container/VM host (disable auto-sleep) with `NODE_ENV=production`, `COOKIE_SECURE=true`, `ENABLE_DEMO_SIMULATOR=false`, and `CORS_ORIGIN` set strictly to the production SPA origin(s) (e.g., `https://scada.example.com`).
   - Configure TLS termination (HTTPS + WSS) at the ingress reverse proxy / load balancer. Only enable `trustProxy` in Fastify if running behind a verified reverse proxy that strips client-spoofed `X-Forwarded-*` headers.
4. **PostgreSQL / Supabase Production Hardening & Backups:**
   - Apply `db/migrations/001_initial_schema.sql` through `011_partition_process_observations.sql` and `db/seed/001_seed_ohts.sql` (automated idempotently by `infra/scripts/deploy-dbl-scada.sh`). Confirm internal PostgreSQL TLS (`DATABASE_SSL_CA=/etc/scada/certs/pg-ca.crt`, no `?sslmode=disable`) and verify Supabase `anon`/`authenticated` roles have zero PostgREST read/write access to SCADA tables.
   - Maintain monthly UTC partitions via `infra/scripts/ensure-partitions.sh` (zero auto-delete), run daily `infra/scripts/backup-scada-db.sh` (`pgBackRest` zstd + `pg_dump -Fc` with 80% disk circuit breaker), and verify Sunday restore drills (`infra/scripts/sunday-restore-drill.sh`).
5. **Operational & Engineering Approvals:**
   - Complete sign-off of open decisions `D01`–`D13` in `docs/DECISIONS.md` and run staging E2E + resilience drills against the production-like TLS broker and PostgreSQL instance before operator handover.

## Intake commissioning

Field commissioning is pending. Confirm the as-built diagram, tag identities, reporting cadence, pressure units, pump feedback polarity, meter orientation, level span and totalizer behavior. Verify a known state transition on the authenticated site gateway, apply migration 005, and size raw Intake history retention against measured sample frequency and available storage. The visual materials are illustrative. Local browser, MQTT and PostgreSQL fixtures verify the software path.

## WTP commissioning

Apply migration 006 and confirm the approved private broker, site topic, tag map and storage retention for WTP observations. Verify equipment inventory, run/trip polarity, tank level calibration and signed meter directions against as-built piping. The supplied artwork defines the display layout. Production readiness requires a witnessed comparison with the field instruments.

## IPS expansion
Before enabling IPS-04, IPS-07.1, IPS-12, IPS-17, IPS-18 or IPS-20, apply migration 009 after 007 and 008, verify grants and persistence, and commission the station-specific mappings listed in docs/RUNBOOK.md on private authenticated TLS. Browser evidence uses loopback MQTT and in-memory history.


## WTP process sections · 2026-12-13

Field acceptance remains pending for the six WTP details. Verify as-built routing, individual mixer and pump feedback, tank scales, CWR sensors, all 16 filter IDs, overview correspondence and flow units against approved telemetry. Simulation and loopback tests do not certify the plant.


## CWR instruments · 2026-12-14

CWR electrical feeder identity, 275/500 kW motor order, engineering units, DE/winding/NDE sensor positions and RTU tags await site verification. No hydraulic pump association or alarm thresholds have been assumed.
