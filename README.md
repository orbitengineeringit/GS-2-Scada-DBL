> **17 December 2026 · Production hold.** See the [current release check](docs/RELEASE_CHECK_2026-12-17.md) for live storage evidence, one-minute OHT cutover, report limits and outstanding TLS, capacity and recovery checks. This supersedes older readiness claims.

# DBL Gandhisagar WebSCADA — 12-OHT Water Monitoring System
### Dilip Buildcon Limited — Gandhisagar Package, District Neemuch (M.P.)

> **Read-only industrial WebSCADA application** engineered to monitor **12 Overhead Tanks (`OHT-01` through `OHT-12`)** across the Gandhisagar water distribution network in District Neemuch, Madhya Pradesh.

---

## 1. System Architecture

```mermaid
flowchart TD
    subgraph Field ["Field Level (12 OHT Sites)"]
        direction TB
        RTU["12x Site RTUs / PLCs"]
        LT["Level Transmitter (LT-01)"] --> RTU
        CL["Chlorine Analyzer (CL-01)"] --> RTU
        EMF["Electromagnetic Flow Meter (FIT-01)"] --> RTU
    end

    subgraph Broker ["Message Broker Gateway"]
        direction TB
        MQTT["MQTT Broker\n(Prototype: TCP 1883\nProduction: Private TLS 8883)"]
    end

    subgraph Backend ["Persistent Ingestion Engine (apps/api - Node.js Fastify)"]
        direction TB
        Ingest["MQTT Ingest Client\n(Deduplication + Sequence Check)"]
        LiveStore["Authoritative LiveStore\n(In-Memory Microsecond Cache)"]
        Watchdog["1s Freshness Watchdog\n(Stale @ 45s / Offline @ 180s configurable)"]
        AlarmEng["Alarm State Machine\n(Hysteresis + Dwell + Ack)"]
        DBEngine["Dual-Mode Storage Engine\n(PostgreSQL / Memory Fallback)"]
        WSServer["Authenticated WebSocket Hub\n(Origin-Checked Snapshot + Deltas)"]
        ExportWorker["Multi-Sheet ExcelJS Worker\n(Streaming XLSX & CSV)"]

        Ingest --> LiveStore
        LiveStore --> Watchdog
        LiveStore --> AlarmEng
        LiveStore -.->|Async Queue| DBEngine
        LiveStore --> WSServer
        AlarmEng --> WSServer
    end

    subgraph Database ["Persistent Storage (Supabase / PostgreSQL)"]
        Postgres[("PostgreSQL\nUTC Timestamps\nHistorical Telemetry + Audit")]
        DBEngine <--> Postgres
    end

    subgraph Frontend ["WebSCADA Client (apps/web - React 18 + Vite)"]
        direction TB
        WSClient["WebSocket Client\n(Auto-Reconnect + Resync)"]
        Zustand["Zustand Live State Store"]
        AuthCtx["Argon2id Session Guard"]
        ProcessView["P&ID Process Mimic\n(Dynamic SVG Water & Animated Flow)"]
        Dashboard["Executive Dashboard\n(N/12 Fleet Reporting & Hero Tank)"]
        Trends["Interactive Trends Engine\n(Min/Max/Avg & Rate of Change)"]
        HistoryUI["Historical Explorer\n(IST Filter + Cursor Pagination)"]

        WSClient --> Zustand
        Zustand --> ProcessView
        Zustand --> Dashboard
        Zustand --> Trends
    end

    RTU -->|MQTT Publish| MQTT
    MQTT -->|MQTT Subscribe| Ingest
    WSServer <==>|Authenticated WS| WSClient
    DBEngine <==>|HTTP REST / Cookies| HistoryUI
    ExportWorker ==>|XLSX Stream Download| HistoryUI
```

---

## 2. Core Functional Specifications

| Parameter | Specification | Compliance Details |
|---|---|---|
| **Fleet Scope** | Exactly 12 Overhead Tanks | Configured as `OHT-01` through `OHT-12` from `@dbl-scada/contracts` source of truth. |
| **Instrumentation** | 3 physical instruments per OHT | 1. Ultrasonic/Radar Level Transmitter (`LT-01`)<br>2. Residual Chlorine Sensor (`CL-01`)<br>3. Electromagnetic Flow Meter (`FIT-01`) |
| **Logical Metrics** | 4 primary logical outputs | 1. Water Level (`level_pct`, %)<br>2. Chlorine Concentration (`chlorine_mg_l`, mg/L)<br>3. Flow Rate (`flow_m3h`, m³/h)<br>4. Cumulative Totalizer (`totalizer_m3`, m³) |
| **SCADA Mode** | **Strictly Read-Only** | No setpoints, valve commands, pump actuations, or browser MQTT publishing permitted. |
| **Branding** | **DBL Gandhisagar Package, Dist. Neemuch** | Strictly Dilip Buildcon Limited project identity (no legacy branding). |
| **Security** | Argon2id + Signed HttpOnly Cookies + CSRF | Passwords hashed server-side with Argon2id; strict `CORS_ORIGIN` allowlist + CSWSH WS `Origin` check; CSP/HSTS/XFO security headers; 1 MiB body limit; fail-closed `NODE_ENV=production` config validation. |
| **Data Quality** | Physical `0.0` vs `null` vs `STALE` | Measured `0.0` renders as valid `0.00`; missing/bad sensors show `—`; stale telemetry halts SVG fluid animations. |
| **History & Time** | IST (+05:30) Time Boundaries | All UI dates, filters, and Excel exports use Indian Standard Time over UTC PostgreSQL timestamps with server-side time-of-day filtering. |

---

## 3. Quick Start & Developer Runbook

### Prerequisites
- **Node.js**: `v20.11.0` or higher (`v20.11.1` tested)
- **Package Manager**: `pnpm` (`v8.0+` / `v12+`)
- **Optional**: Docker & Docker Compose (for local loopback-bound PostgreSQL and Mosquitto testing)

### Installation
Install all dependencies across the monorepo:
```bash
pnpm install
```

### Environment Configuration
Copy `.env.example` to `.env` (or `apps/api/.env`) and populate local values. **Never commit `.env` files, private keys, or real hashes to Git.**

1. Generate a 64-character random hex `SESSION_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Generate an Argon2id `SCADA_PASSWORD_HASH` (read password from environment variable so it isn't hardcoded in files):
   ```bash
   PW='your-strong-password' pnpm --filter @dbl-scada/api exec tsx -e "import { hashPassword } from './src/auth/password.js'; console.log(await hashPassword(process.env.PW!));"
   ```
3. Configure `.env` using the keys in `.env.example`:
   - `PORT=3001`, `HOST=0.0.0.0`, `NODE_ENV=development`
   - `CORS_ORIGIN=http://localhost:5173`
   - `SCADA_USERNAME`, `SCADA_PASSWORD_HASH`, `SESSION_SECRET`, `COOKIE_SECURE` (`true` required in production)
   - `MQTT_BROKER_URL` (production requires `mqtts://` or `wss://`; public `broker.hivemq.com:1883` is blocked in `NODE_ENV=production`)
   - `OHT01_LT_FULL_OFFSET_METERS=2.027`, `OHT01_LT_TANK_HEIGHT_METERS=4.5`
   - `STORAGE_MODE=memory` (or `postgres` with `DATABASE_URL`)
   - `ENABLE_DEMO_SIMULATOR=false` (set `true` only when explicitly testing in DEMO/SIM mode)

> **Security Note:** Production startup (`NODE_ENV=production`) **fails closed** if `SESSION_SECRET`, `SCADA_USERNAME`, `SCADA_PASSWORD_HASH`, `CORS_ORIGIN`, `COOKIE_SECURE=true`, encrypted `MQTT_BROKER_URL`, or `DATABASE_URL` (when `STORAGE_MODE=postgres`) are missing, unencrypted, or use default/placeholder values.

---

## 4. Running the Application

### Option A: Complete Development Environment (API + Web)
Run the backend API and frontend Vite server concurrently:
```bash
pnpm dev
```
To publish deterministic simulated telemetry in `DEMO` mode (with `ENABLE_DEMO_SIMULATOR=true`):
```bash
pnpm simulator
```
Open **`http://localhost:5173`** in your browser.

### Option B: Individual Service Launch
```bash
# Start backend API (Fastify on http://localhost:3001)
pnpm dev:api

# Start frontend WebSCADA (Vite on http://localhost:5173)
pnpm dev:web

# Launch 12-OHT telemetry simulator
pnpm simulator
```

---

## 5. Verification & Test Suite

```bash
# Run all unit & integration tests across workspaces
pnpm test

# Run TypeScript typechecks across all packages
pnpm run typecheck

# Run linter across all packages
pnpm run lint

# Compile production-ready bundles for API and Web (sourcemap: false)
pnpm run build
```

---

## 6. Database Migrations & Local Harness

The repository includes a **local dev/test only** infrastructure harness via Docker Compose (bound strictly to `127.0.0.1`):

```bash
# Start local loopback PostgreSQL and Mosquitto test broker
docker-compose up -d

# Apply database migrations and initial 12 OHT seed (use your configured POSTGRES_PASSWORD)
psql "postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:5432/dbl_gandhisagar_scada" -f db/migrations/001_initial_schema.sql
psql "postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:5432/dbl_gandhisagar_scada" -f db/migrations/002_enable_rls.sql
psql "postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:5432/dbl_gandhisagar_scada" -f db/seed/001_seed_ohts.sql
```

> **Resilient In-Memory Fallback:**
> When `STORAGE_MODE=memory`, `apps/api` runs with a self-contained in-memory store for testing. When `STORAGE_MODE=postgres` is active, live telemetry streaming remains independent of database write latency, while historical persistence uses PostgreSQL.

---

## 7. Telemetry Simulator Scenarios

The simulator (`apps/api/src/simulator/telemetrySimulator.ts`) provides deterministic 12-OHT verification scenarios stamped with `isDemo: true` and displayed with an explicit `DEMO / SIM` indicator so simulated values are never mistaken for live RTU telemetry.

---

## 8. Production Readiness & Release Blockers

Before connecting to field RTUs and commissioning the live network, review **`PRODUCTION_READINESS.md`** for all P0/P1 blockers, the dependency CVE audit summary, and required external infrastructure actions:
1. **P0 — Private Authenticated TLS MQTT Broker:** Replace unencrypted prototype TCP 1883 with a private `mqtts://...:8883` broker, per-RTU credentials/certificates, and strict topic ACLs.
2. **P0 — Field RTU Topic & Payload Sign-Off:** Confirm topic strings, QoS, retain policy, and JSON mapping for `OHT-02..OHT-12`.
3. **P0 — Level Transmitter Calibration:** Confirm tank heights, sensor offsets, and usable capacities for `OHT-02..OHT-12`.
4. **P1 — Residual Chlorine Disinfection Thresholds:** Obtain signed public-health engineering approval before enabling chlorine alarms.
5. **P1 — Flow Meter Directionality & Totalizer Rollover:** Confirm installation orientation and meter rollover behavior.
6. **P1 — Always-On Node Host & HTTPS Proxy:** Deploy `apps/api` on a long-lived container/VM host behind HTTPS/WSS TLS termination.
7. **P2 — PostgreSQL Retention & Quota Management:** Enforce retention/rollup jobs to stay within database tier limits.

---

## 9. Monorepo Structure

```text
DBL OHT SCADA/
├── .agents/skills/          # SCADA domain skills (Architecture, UI, Test & Verify)
├── apps/
│   ├── api/                 # Node.js + Fastify backend (MQTT, WS, Auth, Alarms, Excel)
│   └── web/                 # React 18 + TypeScript + Vite + Tailwind frontend
├── packages/
│   └── contracts/           # Shared Zod schemas & TypeScript types (ESM)
├── db/
│   ├── migrations/          # PostgreSQL table schemas, indexes, and RLS policies
│   └── seed/                # Seed script for 12 OHT master metadata
├── docker/
│   └── mosquitto.conf       # Local test harness Mosquitto config (NOT for prod)
├── docker-compose.yml       # Local loopback Mosquitto & PostgreSQL test harness
├── .env.example             # Placeholders only; never put real secrets here
├── IMPLEMENTATION_STATUS.md # Acceptance criteria verification matrix (A01–A20)
├── PRODUCTION_READINESS.md  # Production blockers, CVE audit & external ops actions
└── PRD.md                   # Product Requirements Document (Source of Truth)
```

---

## 10. Licensing & Project Authority

- **Client:** Dilip Buildcon Limited (DBL)
- **Project:** Gandhisagar Package, District Neemuch (M.P.)
- **Authority:** Proprietary industrial monitoring system for municipal water infrastructure. All rights reserved.

## Intake Well

Open **Intake** on the dashboard, or go to `/intake` after signing in. Select a pump or transmitter to inspect its feedback, quality, age and trend. The mobile instrument list provides the same information as the diagram. Open **WTP** or visit `/wtp` for the treatment plant process diagram, equipment inspection, trends and records. The [WTP commissioning runbook](docs/RUNBOOK.md#water-treatment-plant) describes tag mapping and local validation. Open **IPS** at `/ips` to select IPS-1, IPS-3, IPS-4, IPS-6, IPS-7.1, IPS-8, IPS-12, IPS-17, IPS-18 or IPS-20. Each station has its own read-only mimic, signal details, trends and records. See the [IPS configuration](docs/RUNBOOK.md#ips-stations).

The project's default configuration subscribes to the Intake and WTP topics below. For an isolated development demonstration, use a local test broker and memory storage, remove both `MQTT_INTAKE_TOPIC` and `MQTT_WTP_TOPIC` from the active environment files, set both tag maps to `{}`, and enable `ENABLE_DEMO_SIMULATOR=true`. Start the API and web app with `pnpm dev`. The gateway generates the explicitly labelled simulated observations.

See [Intake configuration and verification](docs/RUNBOOK.md#intake-well) for the adapter contract, storage migration and test commands.

### Intake and WTP publisher configuration

| Device ID | Exact MQTT topic | Example signal key |
| --- | --- | --- |
| `INTAKE-01` | `dbl/gandhisagar/intake/v1/INTAKE-01/telemetry` | `well_level_pct` |
| `WTP-01` | `dbl/gandhisagar/wtp/v1/WTP-01/telemetry` | `cwr_level_pct` |

With `INTAKE_TAG_MAP=contract-ids` and `WTP_TAG_MAP=contract-ids`, publishers use signal keys from `packages/contracts/src/intake.ts` and `packages/contracts/src/wtp.ts`. Send the device ID in `device_id`, UTC sample time in `ts`, a boot identifier in `boot_id`, an increasing `seq` and a `signals` object containing each observed key with its `value` and `quality`. A site using different keys can supply an explicit JSON tag map. The gateway subscribes read-only. A first valid observation is required before a reading appears.


## WTP process sections · 2026-12-13

Open /wtp and select CLF, Chemical, Filter, Blower, CWR or Sludge pump for a separate read-only mimic. Direct links use /wtp?section=clf with clf, chemical, filter, blower, cwr or sludge. Tap an instrument for quality, age and trend access. See [mobile walkthrough](docs/evidence/wtp/sections-mobile.mp4) recorded in simulation.


## CWR instruments · 2026-12-14

Open WTP > CWR > MFM-1 or Pump Temperature. Direct links are /wtp?section=cwr&view=mfm and /wtp?section=cwr&view=temperature. Select a reading for its trend. On mobile, choose one meter feeder at a time.


## Plant reports and alarms

Select Intake, WTP, IPS or OHTs in Home, Trends, Reports or Alarms. Navigation retains the selected plant and IPS station. For example, open /history?plant=ips&station=IPS-07.1 or /alarms?plant=wtp. An unqualified /history or /alarms opens the OHT view. Use /history?oht=OHT-06 for an individual tank.

Process reports support a single signal or all signals, rolling windows and IST dates up to 31 days inclusive. A bucket contains the last observation per signal. Refresh updates the history window. CSV uses the same bounds, signal and resolution across pages, with UTC timestamps and a Plant column. The operator screen shows IST.

On Intake, WTP and IPS, the bell counts fresh asserted trip signals. Select a device to see its reported trip samples. The Alarms panel groups repeated trip assertions into one event until good clear feedback arrives. Operators and admins can review and acknowledge events for the selected plant or station. The OHT event engine remains independent. PostgreSQL deployments need migration 010 after the observation tables. See [Process trip events](docs/RUNBOOK.md#process-trip-events). Use scripts/verify_plant_navigation.cjs with the existing local Chrome verification environment and repeat with INTAKE_UNKNOWN=1 for the isolated MQTT fixture.

### Gandhisagar station telemetry

Use the server-side `gandhisagar-v1` preset in INTAKE_TAG_MAP, WTP_TAG_MAP and each enabled IPSxx_TAG_MAP alongside its exact topic in .env.example. The preset resolves to apps/api/src/config/siteTags.ts. Apply database migrations through 010 before starting the gateway. The canonical device packet format and custom JSON maps remain supported. TCP 1883 is for untrusted prototyping only. Use authenticated TLS in production.
