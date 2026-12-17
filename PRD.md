# DBL Gandhisagar Package — OHT Monitoring WebSCADA

**Product Requirements Document (PRD) + Architecture Specification**  
**Status:** Review draft, not approved for production  
**Version:** 1.0 · 16 October 2026  
**Project:** Dilip Buildcon Limited (DBL), Gandhisagar Package, District Neemuch, Madhya Pradesh, India  
**System:** Read-only, web-based monitoring for **12 Overhead Tanks (OHTs)**  
**Audience:** Project owner, engineering/SCADA team, React/Node implementer, Google Antigravity coding agent  
**Important:** Assumptions are marked `[ASSUMPTION]`; questions needing approval are marked `[DECISION NEEDED]`.

> **North star:** Build an operator-grade, exceptionally polished, genuinely live, responsive **blue-and-white** WebSCADA that never confuses simulated, offline, stale, and real telemetry. Match the functional richness shown in the reference screenshots, but create an original DBL/Gandhisagar visual identity. Implement all pages, contracts, tests, and fallbacks as one coherent system—not disconnected mockups.

---

## 1. Executive summary

Create a new single-project WebSCADA application for 12 OHTs, not a rebrand of the old AMRUT 2.0 project. Each OHT has **three physical instruments**: (a) one Level Transmitter (LT), (b) one chlorine sensor, and (c) one flow meter that publishes **two distinct logical measurements**: instantaneous flow rate and cumulative totalizer. Thus the system displays **12 OHTs, 36 physical instruments, and 48 logical metric values**, assuming all four metrics are reported per OHT.

**Primary experience**: secure login → project overview home with animated tank overview and honest average trends → 12-tank selection grid with radial level rings → tank-specific animated read-only process mimic → related trends, alarms, history, and Excel export.

**Required technologies:** current compatible stable releases at implementation time: React, TypeScript, Vite, Node.js, Fastify, MQTT.js, Supabase PostgreSQL. Browser gets authenticated live updates from the Node gateway via WebSockets; MQTT and database credentials never reach the browser. The gateway initially subscribes to `broker.hivemq.com:1883` for a **prototype/test environment**; production acceptance is BLOCKED until an authenticated encrypted production broker has been provided.

**Non-goals:** PLC/RTU commanding, turning pumps/valves on and off, dosing control, changing setpoints from browser, guaranteed exactly-zero network latency, historical retention beyond configured limits without archival storage, pretending demo data is real data, and installing unapproved external scripts or imagery.

---

## 2. Ground truth & project identity

| Item | Fixed requirement |
|---|---|
| Client | **Dilip Buildcon Limited (DBL)** |
| Project display title | **Gandhisagar Package** |
| Secondary display | **District Neemuch, Madhya Pradesh** |
| Product display | **DBL Gandhisagar WebSCADA** |
| Domain | Water supply, OHT monitoring only |
| OHT count | Exactly **12**: OHT-01 through OHT-12 |
| Per-OHT sensors | LT ×1, chlorine sensor ×1, flow meter ×1 (totalizer from same meter) |
| Per-OHT measurements | `level_pct`, `chlorine_mg_l`, `flow_m3h`, `totalizer_m3` |
| Primary colors | Blue, white, neutral gray; cyan only as a blue accent; status colors for meaning only |
| Themes | Light (default), dark, persisted by browser preference |
| Real-time source | MQTT RTU messages; gateway subscription and WebSocket fan-out |
| Requested prototype broker | `broker.hivemq.com` TCP port `1883` |
| Backend/data | Node.js gateway + Supabase Free-tier PostgreSQL initially |
| Authentication | One server-configured username and Argon2id password hash; do not ship them in React bundle |
| Interfaces | Desktop, tablet, small-screen Android/iOS web browsers |
| Locale/timezone | UI: `Asia/Kolkata` (IST); API/DB: UTC ISO-8601 |
| Control scope | **Monitoring/read-only**; no commands to field devices |

### 2.1 Reference image interpretation

- **`loginpage.png`**: final desired Gandhisagar/DBL dam/reservoir/OHT/login visual reference. Recreate its concept with real responsive HTML forms; request approved original logos and imagery rights. Do not reuse a whole screenshot as an input form.
- **`Screenshot (7).png`**: earlier blue-toned water-infrastructure login concept, helpful for a second lighting/background reference, not the final project brand authority.
- **`Screenshot (5).png`, `(6).png`, `(8).png`**: original home layout, hero, live status and cards references. Replace old AMRUT identity/section names with the new OHT-centric dashboard. `(8)` shows the full-page composition at a smaller zoom.
- **`Screenshot (1).png`**: existing Bichhiya OHT process with level, gauge and pipe, useful for detailed process mimic. Do not reproduce missing PT sensor / FCV data in the new 3-instrument scope.
- **`Screenshot (9).png`**: Mohgaon OHT process alternative with fill, FCV and pipe routing, useful for realism and animation concepts (but not proof that this project has FCV/PT).
- **`Screenshot (2).png`**: existing Level (LT) trend modal, realtime/historical, min/max/avg and rate-of-change modes.
- **`Screenshot (4).png`**: alarm history layout, counters, priority filters and acknowledgement.
- **`Screenshot (3).png`**: historical records page, date preset, asset filters, export toolbar and no-data state.
- References show *design patterns*, not valid telemetry values or operational assumptions. Never reuse old project names, operator names, fake readings, old credential fields, AMRUT branding, or unsupported signals.

### 2.2 Design / information hierarchy

Brand masthead: **DBL** · **Gandhisagar Package** · **Dist. Neemuch (M.P.)**. Supporting engineering partner/logo only with explicit approval and high-resolution official logo asset. Small secondary metadata: `WebSCADA | OHT Monitoring | Live Status`. Status chips visibly differentiate `LIVE`, `STALE`, `OFFLINE`, `DEMO`, and `SENSOR FAULT`. If RTU telemetry is not authenticated, show testing/prototype banner in non-production environments.

---

## 3. Routes, navigation and role of each screen

```text
/login
  └── /dashboard                 (home: project hero + OHT overview)
       ├── /oht                  (exactly 12 OHT selection cards)
       │    └── /oht/:ohtId      (one OHT; default tab: animated Process)
       │         ├── Process     (default, 4 live metrics and SVG mimic)
       │         ├── Trends      (tank-specific plots / analysis)
       │         └── History     (tank-specific history shortcut)
       ├── /trends               (cross-OHT analytics)
       ├── /alarms               (alarm timeline, severity, acknowledgement)
       └── /history              (query, filter, paginate, export)
```

Header nav: Overview, OHTs, Trends, Alarms, Historical Data; theme toggle, connection state, alerts (count), and authenticated logout. On mobile use compact sticky app bar and accessible bottom navigation or menu drawer. Direct deep links must work with auth guard. Page reload returns authenticated user to same route. Browser back/forward must work. Account/profile management is out-of-scope (one shared operator login).

### 3.1 Login — `/login`

- Full-viewport Gandhisagar-themed landscape/plant background inspired by provided reference; clean central card on desktop, comfortably sized form on mobile.
- Approved DBL logo, title `Gandhisagar Package`, `OHT Monitoring WebSCADA`, Dist. Neemuch; preserve attractive blue-white look and day/night switch.
- Username and password inputs, reveal-password button, accessible labels, loading/errors, submit on Enter, no form leakage in URLs.
- **Server-only identity:** `SCADA_USERNAME` and `SCADA_PASSWORD_HASH` (Argon2id); fixed single user configured from secrets; reject requests server side with constant-time-aware verification, login rate limits, lockout/backoff, and generic failure wording.
- Short-lived signed HttpOnly Secure SameSite cookie-backed session, CSRF protection for state-changing requests, server-side logout/revocation, auth middleware on REST + WS upgrade. Never store the password, access token, or database secret in localStorage. Never expose an unauthenticated WS endpoint.
- Prohibit default demo credentials in production. A shared account cannot reliably attribute actions to individual people: show this as an operational/audit limitation.

### 3.2 Home — `/dashboard`

**Top:** elegant project summary/identity: `Dilip Buildcon Limited`, `Gandhisagar Package`, `District Neemuch`, `12 Overhead Tanks`, prominent data-source status, last update timestamp.

**Main hero:** one large sophisticated water-tank SVG/illustration (not a stock photograph) with level fill and subtle ripple/particle movement. On real mode it represents **average level from only online, valid OHT level sensors**; label explicitly `Average of N/12 valid tanks`; no level displayed as trustworthy if `N=0` (show `—`, not `0%`). Next to it: number online, low-level tanks, active alarms, daily flow snapshot, fleet average chlorine with count. Only show aggregated flow/totalizer formulas that are physically meaningful; do **not** add cumulative meter totals into a fabricated “whole-scheme total” without approval, and do not call sum of all inflows a treated-water production KPI.

**Secondary:** three to four compact trend tiles (24-hour average level, distribution of OHT fill bands, fleet flow trend, chlorine status) with informative tooltips and a clearly named selected time range. If no valid history exists, render labeled empty states; do not inject aesthetic fake points in LIVE mode. If a visual-only demo is desired, give an obvious `SIMULATION` badge.

**CTA:** a large, inviting `Explore 12 OHTs →` tile navigates to `/oht`. Everything fits a meaningful mobile-first reading order.

### 3.3 OHT grid — `/oht`

- Exactly twelve cards `OHT-01` ... `OHT-12`, config-driven; optional approved site/ward/tank capacity name.
- Each card: compact custom SVG OHT miniature, **circular radial gauge** and numeric `level_pct`, status chip, last-updated age, chlorine, instantaneous flow, totalizer compact line, alarm badge, clickable view-process affordance.
- Circular gauge must reflect validated data: ring/progress fill, colored low/high warning only after approved alarm thresholds; theme-safe. `0%` represents real zero only when valid, `—` for missing/stale.
- Responsive grid: desktop 4 columns, medium 3, small tablet 2, phone 1 (2 only if card width and readability pass). All tiles independently update without remounting all 12 cards.
- Filters: All, Live, Attention, Offline; search by OHT ID; sort by identifier, level, or status. Cards must not sort-jump on each incoming MQTT message unless user explicitly enables live sort.
- Each card click → `/oht/OHT-XX` with `Process` view selected by default.

### 3.4 One-tank process & simulation — `/oht/:ohtId`

- `Process` is the default tab, satisfying the request that the OHT page opens directly in an animated simulation/mimic view. This is a **read-only representation of observed telemetry**, not a controller.
- Main responsive custom vector process graphic with: realistic tank shell, clear level fill and `LT` label, waterline ruler, animated fluid surface, labeled inlet flow-meter/totalizer component, pipe path with animated water arrows **only when observed flow > configured minimum**, chlorine sensor marker on sampling point, source freshness/status indicators. Do not draw a functioning FCV, PT gauge, pump or outlet instrumentation unless they are actually installed and mapped later.
- Live metric strip: (1) Level `%` (plus calibrated `m` only if installation/calibration provided), (2) Chlorine `mg/L`, (3) Flow `m³/h`, (4) Totalizer `m³` — with timestamp and quality on each.
- Detail context: OHT ID, approved site name, capacity if known, signal quality, last sample received time, communication diagnostics, active alarms.
- Beneath process: individual mini-sparklines, min/max/avg for selected time window, clickable trend modal / full trends page, recent alarms, historical link.
- If data stale: stop water animation, desaturate/freeze tank fill as *last known*, show `STALE — last received HH:MM:SS`, never animate indefinitely as live. If no valid data: unknown display and gray tank. If real `0` or `0 m³/h`: tank is empty / flow arrows stop; these are distinct from missing data.
- Responsive: SVG scales with `viewBox` and consistent aspect ratio on desktop; change composition to a vertical/wrapping process diagram on small screens (not microscopic shrink-to-fit). Respect `prefers-reduced-motion`.
- `Simulation Mode` is a **separate, gated developer/demo input provider**, labeled `DEMO DATA – NO LIVE MQTT`; production default and accessible screens use real provider only. Never silently substitute simulation during outages.

### 3.5 Trends — `/trends` and tank-specific modal

- Metric selector (Level, Chlorine, Flow, Totalizer), single/multi-tank selector with legend, live/historical toggle, presets 15m / 1h / 6h / 24h / 7d / custom with granularity appropriate to range.
- Charts: readable blue filled line for level, chlorine with approved reference bands, flow rate time series, totalizer cumulative line. Never plot totalizer as instantaneous flow without a labeled derived series.
- Historical aggregates: min, max, mean, latest, measured observation count; `Rate of Change` only if at least two valid temporally ordered points. Timezone consistently IST.
- Crosshair synchronized timestamp/tooltips, pan/zoom, hover details, pause live updates, SVG/PNG export optional P2. Chart empty/loading/error states. No unbounded frontend arrays; limit rendered point count via server downsampling (and decimation if necessary).
- Clicking chart icons on OHT process opens details similar to reference modal with `Realtime | Historical`, `Color Trend | Min/Max/Avg | Rate of Change`, time-range selector and Refresh.

### 3.6 Alarms — `/alarms`

- Summary cards: `Today's Alarms`, `Unacknowledged`, `High Priority`, `Low Priority`; use database/computed events, never hardcoded screenshot counts.
- Table/list columns: timestamp, OHT, metric, priority, measured value/unit, readable alarm message, source, status, acknowledged by/time; filter by date, OHT, severity, active/cleared/acknowledged.
- Severity tabs and mobile-friendly row cards. `Acknowledge` and `Acknowledge All` require authenticated confirm flow for bulk action and logged audit record.
- **Event lifecycle**: `active/unacknowledged` → `active/acknowledged` and/or `cleared/unacknowledged` → `cleared/acknowledged`. Acknowledgement does **not** mean condition cleared. Preserve all history. A `Clear History` UX action may only archive/hide already cleared events after confirmation and permission check; never destructive-delete active or audit records.
- Alarm sources: approved high/low level, high/low chlorine, optional abnormal flow, telemetry heartbeat timeout, device quality fault, backend connectivity/persistence fault. Configurable hysteresis, dwell/confirmation window, deduplication; do not guess industrial/safety thresholds. Unknown thresholds remain **disabled until site engineer approval**.
- Alarm blinking or audio must be nonintrusive, user-mutable, and not trigger on each render. Browser notifications optional only with explicit consent.
- One default shared username means audit identifies that account and a session/device fingerprint only, not a named operator; document this limitation.

### 3.7 Historical data — `/history`

- Presets: **Today, Yesterday, Last 7 Days, Last 1 Month, Custom** (IST boundary applied then converted to UTC query bounds). Clearly show inclusive start/exclusive end behavior and selected range.
- Filters: All OHTs / one / multi-OHT, metric type, valid/invalid quality, time-of-day window (e.g. 09:00–13:00 across all selected days), day selection within a month, configurable time interval (`raw`, 1m, 5m, 15m, 1h depending on retention), server-side sorting/search and cursor pagination.
- **Two-level filtering:** date range selects DB query envelope; day/time subfilters narrow the query **on the server** (not after downloading a whole month). Apply all filters identically to table rows, chart and export request.
- Historical table: Date Time (IST), OHT, Level %, Chlorine mg/L, Flow m³/h, Totalizer m³, quality/valid count, and sampling aggregation label. Clear indication when showing 1-min/hourly aggregates rather than original raw RTU readings.
- Show asynchronous query skeleton, row count (exact when inexpensive, estimated otherwise), clear no-results states, retry, cancel prior query on filter change, cached *historical queries only* with short bounded lifetime. Real-time screens are never populated from cached historical values while presented as live.
- Exports: formatted Excel workbook with `Summary`, `Data`, `Definitions/Units` sheets; project name, OHT coverage, selected dates/filter/timezone, aggregation interval, generated-at timestamp, header fill/alternating rows, frozen heading, autofilter, number formats and source-quality flags. Multi-tank exports may use a `Data` sheet or split worksheets before Excel limits.
- Small filtered downloads can stream directly. Medium/large jobs generate in an **always-on backend worker** with streaming XLSX writing and bounded memory, plus progress/status and secure download. Use CSV streaming as explicit fast alternative for very large datasets; never promise instant completion for arbitrary multi-year XLSX. An Excel sheet has a limit of **1,048,576 rows**. Bound export ranges, split sheets or propose archive for excessive row counts. Download links must be authenticated, short lived, and scoped to the session.
- Free-tier retention limitations must be communicated before users request unavailable dates; do not invent missing archived telemetry.

---

## 4. User interface / design system

### 4.1 Art direction

- **Visual signature:** premium municipal-infrastructure command center; bright white/cool blue and delicate cyan reflections; precise geometric typography; refined shadow and thin borders; strong spacing; gentle gradients; subtle grid texture kept behind content.
- **Light mode:** near-white canvas `#F6FAFD`, surfaces `#FFFFFF`, ink `#172B45`, primary `#0669D4`, rich navy `#073A79`, aqua accents `#19A7CF`. Neutral/card border `#DCE6F0`.
- **Dark mode:** deep navy `#081725`, panels `#0E2437`, bright neutral text `#E8F3FC`, primary `#4CA6FF`, cyan accent `#34C5DA`, carefully tuned grid lines. Do not merely invert images.
- Status-only palettes (accessible labels always): healthy green `#18A975`, attention amber `#E6A230`, alarm red `#EA4D4D`, stale slate `#71849C`; ensure WCAG contrast. Blue/white remains dominant.
- Typography: Inter or a system sans fallback; numeric values use tabular numerals. Body 14–16px on desktop, minimum comfortably legible on phone; critical readings larger.
- Components: header, app nav, status chip, OHT radial, OHT tank SVG, four metric cards, tab control, empty states, alarms table, responsive charts, date/time-range filter, export job panel, toast, confirmations, skeleton loading, network fault banner.
- Make information visual but **not deceptive**: labels and numbers always accompany gauge/ripple effects, alarm severity isn't conveyed by color alone, and live effects are driven by valid state.

### 4.2 Fluid animation rules

1. Water fill height is derived only from **validated LT**, clamped for drawing to 0–100% while displaying `OUT OF RANGE` if original invalid. Smooth tween on value changes; do not visually overshoot the measured reading.
2. Small ripple/distortion only for online, fresh data; reduced-motion mode is static. Animation must not imply the RTU sampling faster than it does.
3. Pipe pulse/arrows play when fresh valid inlet flow exceeds configured measurement-noise threshold. If no directional signal exists, label `Measured flow` without asserting inlet/outlet direction unless site topology confirms it.
4. Chlorine badge changes only on approved compliance ranges; no guessed chemical quality claim.
5. Offline and stale stop animations; `Last known` readings may remain faint with their age, or `—` for invalid/no reading.
6. Keep SVG DOM small; animate transforms/opacity over layout properties; avoid long-running per-card JS timers where CSS motion suffices.

### 4.3 Responsive breakpoints (guidance, not hard-coded assumptions)

| Viewport | Primary layout | Process graphic | Navigation |
|---|---|---|---|
| ≥1440px | Large centered 12-column canvas; OHT grid 4 columns | Wide landscape mimic + right-hand metrics | Top header + full labels |
| 1024–1439px | 3-column OHT grid, condensed hero | Landscape with wrapping metrics | Compact header |
| 768–1023px | 2-column cards | SVG wraps to metrics below | Compact header / drawer |
| 360–767px | 1-column cards, full-width controls | Vertical process graphic; no sideways clipping | Sticky header + bottom nav/menu |
| 320–359px | Emergency narrow layout: test legibility | Compact vertical and zoomable reading labels | Drawer; no inaccessible actions |

Target 360px as the main narrow breakpoint while testing 320px and 375px. Support touch >=44 CSS px for main controls, keyboard, screen readers, correct focus, safe area insets, high zoom.

---

## 5. End-to-end technical architecture

```text
    FIELD / RTUs (12 OHTs; 4 measurements each)
                     │
                     │ MQTT JSON; device event time + sequence
                     ▼
       [Prototype: broker.hivemq.com:1883]
       [Production: private ACL/TLS MQTT broker]
                     │
                     │ 1 persistent MQTT.js subscriber
                     ▼
     ┌─────────────────────────────────────────┐
     │ Always-on Node.js / Fastify Gateway      │
     │  • schema + topic/device validation      │
     │  • time/sequence/freshness/quality rules  │
     │  • latest reading per OHT in memory       │
     │  • alarm evaluator and auth              │
     │  • WebSocket subscription / fan-out      │
     │  • minute-bucket batching                │
     │  • history/export APIs & export worker   │
     └─────────────┬───────────────┬───────────┘
                   │               │
          push live WebSocket      │ batched write / query
                   │               ▼
                   │      Supabase PostgreSQL
                   │      telemetry_minute, telemetry_hour,
                   │      OHT metadata, alarm history, audit
                   ▼
           React + TypeScript SPA
           • tokenless browser MQTT access (none)
           • current state via WS snapshot/delta
           • tank SVG and radial gauges
           • trends and paginated history
           • read-only controls and exports
```

### 5.1 Deployable services

1. **`apps/web`**: React + TypeScript + Vite, React Router, TanStack Query for history/API, a small Zustand store for ephemeral live state, Tailwind CSS or typed CSS variables plus a consistent component library, Apache ECharts (lazy-loaded on chart routes) or equivalent high-quality visualization. Static CDN hosting with SPA fallback.
2. **`apps/api`**: Node.js LTS compatible with selected latest Vite, Fastify + `@fastify/websocket`, MQTT.js, Zod for JSON validation, `pg`/Kysely for PostgreSQL, Argon2id for login, Pino for structured logs, ExcelJS **streaming** writer in Node for exports.
3. **`packages/contracts`**: shared validated data types (Zod schemas + TypeScript inferred types), event types, enums, unit mapping and error shapes.
4. **`packages/ui`** optional only if it avoids duplicated code; do not prematurely distribute a small project into microservices.
5. **Database migrations**: checked into `db/migrations/`; versioned SQL/typed migrations, documented seed for 12 OHT identities, explicit RLS/privilege expectations. Browser cannot query privileged tables directly.
6. **Background jobs:** export worker inside the always-on Node service for this scale, with strict worker concurrency and persisted job states; separate worker if volumes grow. Reuse a single MQTT ingestion owner: **do not scale 2 subscribers that both write duplicate aggregates unless you implement leader election or durable stream coordination**.

**Infrastructure constraint:** Vercel/other serverless request functions must not be the only home of an always-on TCP MQTT subscriber. The gateway must run on a provider that supports long-lived Node processes and WebSockets and doesn't suspend the worker when idle. Supabase is storage, **not** the persistent MQTT subscriber. Verify hosting budget before production.

### 5.2 Real-time data path and latency budget

- On MQTT `message`, validate and compute normalized state immediately; publish one small WebSocket delta **without waiting for PostgreSQL commit**. Store only latest state in RAM, then batch/archive as a separate asynchronous responsibility.
- First authenticated WS message is a snapshot of all 12 OHTs, with snapshot `gateway_time`, each metric `sampled_at` and `received_at`, `quality`, age, sequence, broker status. Future WS updates are `telemetry.delta`, `alarm.event`, `connection.status`, and heartbeats. Reconnect → reauthenticate → new snapshot → replay only if an event buffer permits; never show an old client cache as `LIVE`.
- **Provisional non-contractual targets, test on production-like infrastructure:** under normal connectivity, MQTT-gateway processing p95 <100ms, gateway-to-browser WS fan-out p95 <250ms, frontend visible update after WS arrival p95 <100ms, excluding uncontrolled RTU sampling period / internet roundtrip; record measurable end-to-end p50/p95 with time-synchronized producer clocks. These are targets, NOT guarantees.
- UI freshness default `[ASSUMPTION]`: fresh for <=30s since **last valid received measurement** per metric, `STALE` 30–90s, `OFFLINE` >90s or loss-of-link indication. Make intervals site configurable and based on actual RTU publishing cadence. Broker connection alone does not imply sensors are online.
- Apply two clocks: `sampled_at` device UTC + `received_at` trusted gateway UTC; reject absurd/future timestamps, mark uncertain clock skew separately, include ingestion delay. Retained MQTT values must remain last-known/stale until confirmed fresh; broker reconnect does not reset freshness.
- Sequence/dedupe: if RTU supports `boot_id + seq`, track (device_id, boot_id, seq) to reject duplicated/reordered messages; after restart, gracefully allow new `boot_id`. Do not assume guaranteed ordering across arbitrary publishers on a public shared topic.
- Reconnect with backoff and jitter; resubscribe on reconnect; on browser WS disconnect show visible reconnection status; bounded outgoing queue and slow-client backpressure; no unbounded memory or re-render loops.

### 5.3 MQTT contract (initial proposed schema; RTU team must approve)

**Prototype endpoint:** `mqtt://broker.hivemq.com:1883`.  
**Topic proposal:** `dbl/gandhisagar/oht/v1/OHT-01/telemetry` through `OHT-12/telemetry` (namespace example, not a reserved or secure namespace).  
**MQTT subscription:** topic wildcard constrained to approved project prefix, then validate exact OHT IDs, topic-device match and payload size <=16KB. Prefer RTU publish QoS 1 if supported, `retain=false` for changing telemetry. Public-broker data is untrusted and spoofable.

```json
{
  "schema_version": 1,
  "device_id": "OHT-01",
  "boot_id": "rtu-boot-20261016-01",
  "seq": 15298,
  "ts": "2026-10-16T06:40:12.154Z",
  "metrics": {
    "level_pct": 43.3,
    "chlorine_mg_l": 0.48,
    "flow_m3h": 17.4,
    "totalizer_m3": 27599.2
  },
  "quality": {
    "level_pct": "good",
    "chlorine_mg_l": "good",
    "flow_m3h": "good",
    "totalizer_m3": "good"
  }
}
```

- `level_pct`: validated % of configured physical tank operating span, 0–100 under normal conditions (exception readings flagged instead of blindly clamped).
- `chlorine_mg_l`: **free residual or total chlorine?** `[DECISION NEEDED]`; match actual installed instrument and engineering alarm ranges.
- `flow_m3h`: instantaneous flow rate, m³/h; confirm whether this is inlet or outlet and reverse flow semantics.
- `totalizer_m3`: cumulative positive counter, m³; support device reset/rollover detection and never derive false massive negative consumption.
- Missing/null/bad-quality metrics update per-metric quality without overwriting unrelated valid metrics with zeros. Validate `NaN`, infinities, negatives, physically impossible ranges, string numbers and timestamps according to a strict schema. Preserve invalid-event count and reason; malformed payload must not crash subscriber.
- If RTU publishes one topic **per sensor** instead of combined JSON, implement adapter modules under `ingest/adapters/` to map to the same normalized contract, **not** a second frontend protocol.
- RTU → MQTT message interval and device timestamp accuracy are `[DECISION NEEDED]`; do not assume 1 Hz unless confirmed.
- A shared public broker cannot authenticate the source. **Production deployment requires private broker with TLS, per-device identity, ACLs, and preferably RTU message integrity/replay controls**. Public broker is strictly for demo/integration.

### 5.4 Database model (Supabase Free-tier–conscious)

**Tables** (initial schema design; SQL migration in implementation must match these contracts):

| Table | Purpose | Important columns/index |
|---|---|---|
| `ohts` | 12 configured OHTs | `id` PK, `name`, `site_label`, `capacity_kl` nullable, `active` |
| `telemetry_minute` | 1-min aggregate, **one row per OHT/minute**, with per-metric avg/min/max, last totalizer, sample_count, quality coverage | PK (`oht_id`,`bucket_at`), index `bucket_at DESC` |
| `telemetry_hour` | older/hourly rollups; do not double-count means: weight by sample_count | PK (`oht_id`,`bucket_at`) |
| `alarm_rules` | approved, typed thresholds/dwell/hysteresis | `oht_id` nullable / group, metric, comparator, enabled, version |
| `alarm_events` | immutable alarm onset, active/clear/ack timeline | event id, `oht_id`, `rule_id`, `state`, `raised_at`, `cleared_at`, `ack_at` |
| `audit_log` | logins, alarm acknowledgements, export requests/admin edits | actor, session id, action, timestamps, JSON context |
| `export_jobs` | export state/parameters/TTL | job id, filter digest, requested_at, status, size, object path, expires_at |
| `ingest_health` | DB writer / broker health information | last persistence success/failure timestamps |

Optional `telemetry_events` raw event table ONLY with explicit retention limits and quotas, primarily for diagnostics/high-resolution short windows. Frontend data should never rely on a full raw history write **per message** on free tier.

**Retention proposal, subject to a storage calculation:** last 30 days of 1-minute aggregates; last 12 months of hourly aggregates; alarm/audit events longer as quota allows; raw events off by default (or very short bounded retention). At 12 OHTs × 1 record per minute: up to **17,280 minute records per day** and about **518,400 in 30 days** before indexing/metadata. Row size varies; instrument this and enforce a storage warning threshold. Provide daily rollup/purge jobs with `pg_cron` or the backend scheduler, idempotent transactional updates.

Supabase Free has a **500 MB database quota** and free projects may pause with insufficient activity. Never advertise indefinite unthrottled raw history on free tier. If long history at fine resolution is mandatory, approve paid database or inexpensive object-storage archive. Confirm current limits at deployment and monitor percentage usage. Avoid excessive data polling and expensive cross-table joins. See sources in §16.

**DB correctness:** normalized readings/UTC timestamps, bucket idempotency, indexes aligned to (OHT,time), SQL bound parameters, transactions for deduped alarm state transitions, database query timeout, least privilege. Precompute fleet averages from minute rollups and query only necessary ranges. Backend DB connection pool small and configurable (choose direct/session pool for a persistent backend according to host's IP support). No Supabase service-role key in browser; restrict Postgres schema privileges and RLS where direct APIs are enabled.

**Durability limitation:** browser live push is independent of DB commit; if DB is down, live monitoring may continue but **history can be incomplete** unless a durable local ingest queue (persisted volume) or RTU replay exists. Explicitly display `HISTORY STORAGE DEGRADED`; bound retries and buffer sizes. For production-grade no-loss historical guarantees, require durable spool + RTU replay or managed message queue. Don't claim exactly-once or zero loss on public MQTT and a free database.

### 5.5 API and WebSocket contracts

REST endpoints under `/api/v1`, all authenticated except login and narrow readiness/liveness endpoints:

```text
POST   /api/v1/auth/login           { username, password } -> session cookie
POST   /api/v1/auth/logout
GET    /api/v1/auth/session
GET    /api/v1/project              DBL project identity and UI flags
GET    /api/v1/ohts                 12 configured OHTs (not fabricated readings)
GET    /api/v1/ohts/:id/snapshot    most recent (with age/quality)
GET    /api/v1/summary             fleet metrics, counts, denominators
GET    /api/v1/trends?ohtIds=&metric=&from=&to=&resolution=
GET    /api/v1/history?from=&to=&ohtIds=&timeOfDay=&days=&resolution=&cursor=&limit=
GET    /api/v1/alarms?priority=&state=&from=&to=&ohtIds=&cursor=
POST   /api/v1/alarms/:id/ack
POST   /api/v1/alarms/ack-bulk
POST   /api/v1/exports             filtered, validated export job
GET    /api/v1/exports/:jobId       status/progress
GET    /api/v1/exports/:jobId/file  auth-guarded short-lived download
GET    /health/live                process alive (no secrets)
GET    /health/ready               broker/db dependencies ready (restrict exposure)
WS     /api/v1/live                auth-cookie WS (snapshot + deltas + heartbeat)
```

Return consistent errors `{code, message, requestId, details?}`, pagination `nextCursor`, caps on time spans/selected OHTs/page sizes, UTC ISO-8601 always; use timezone only in UI or explicit filter projection. WebSocket contract includes event `schemaVersion`, `type`, `serverSentAt`, `ohtId`, `metrics`, `quality`, `sampledAt`, `receivedAt`, `seq`; heartbeat includes `brokerConnected`, `persistenceHealthy`. Use idempotent acknowledgement and export submission requests.

---

## 6. Security, safety and industrial integrity

**High priority release blockers:**

1. `broker.hivemq.com:1883` is shared and unencrypted. Anyone with topic knowledge may publish lookalike data; **not suitable for production monitoring decisions**. Demo environments must show this limitation. Production: authenticated TLS private broker (8883 or approved secure port), per-RTU ACL, network control, secure rotation and verification.
2. SCADA is **read-only**. Do not create clickable pump, valve, chlorine dosing, RTU restart or setpoint commands. No browser-to-MQTT publishing.
3. A **single credential is not inherently “more secure”**. Keep login secret as server-only hashed config and harden transport, sessions and rate limits. For real accountability, individual users and RBAC should be considered a future phase.
4. No invented process state. Monitoring only these four mapped metrics; an animated arrow is a visual representation of measured flow, never proof of pump on/valve open. Clarify field wiring and units with engineer.
5. Mark missing/stale/bad/untrusted explicitly; never coerce `undefined` to zero; no historical snapshot masquerading as LIVE.
6. Site engineer must approve alarms, level span calibration, chlorine compliance band and flow direction before real alarms are enabled.
7. HTTPS/WSS at frontend/API, `Secure/HttpOnly/SameSite` cookies, CSRF, strict CORS, CSP, HSTS where applicable, validated input/body limits, never console-log secrets, dependency/license scanning and backups.
8. Frontend does not use `supabase` privileged credentials, generic broker ports or SQL connections; use server API only.
9. Audit changes, alarm acknowledgements, failed login and export requests. Do not permanently erase audit trail from a Clear History action.
10. Define disaster recovery: service restart, RTU offline, broker disconnect, DB outage, runaway payload rate, stale data on phone sleep, export job failure, out-of-storage.

---

## 7. Performance and export design

**Realtime is not history:** Store current readings in a tiny keyed Zustand store; patch only the affected OHT. Do not refetch every 250ms. `requestAnimationFrame` or bounded update batching can coalesce bursts without materially delaying display. Charts maintain capped in-memory time windows; older data comes from aggregated API queries on demand.

**Historical queries:** indexed SQL predicates over `oht_id` + UTC bucket boundaries; apply time-of-day/day filters server-side; cursor pagination (100-250 rows default), never fetch all 30 days just to show 50; server-select aggregation based on width/zoom; AbortController cancels superseded requests; timeouts/bounded concurrency, cache only immutable time windows with carefully scoped keys.

**Export performance:**

- <10k rows `[ASSUMPTION]`: direct `Streaming XLSX` with formatted headers; monitor actual timings and RAM.
- 10k–200k `[ASSUMPTION]`: queued streaming XLSX, progress (query/writing/finalizing), a single worker, temporary disk limits and retries.
- Larger than 200k: offer faster streamed CSV (or archive/partitioned XLSX), explicit estimated rows, limits and UI notice. Chunk SQL cursor, stream row-by-row and avoid loading entire result in Node memory. Excel workbook style is still reasonably professional, but each style has overhead; reuse immutable formats.
- Always export **exactly the selected filtered data and its declared aggregation resolution**. A preview count + cost estimate prevents surprise. No fake instant button when a 1-year export really takes time. Large-task success criterion is memory bounded, responsive UI and reasonable tested completion rather than literal zero seconds.

**Proposed measurable release targets:** production bundle route-based splits; page visual navigation p95 <250ms on warm device for local route changes; 12-card incremental update no main-thread blocking >50ms per input burst; history first page typical target <2s for one-month aggregated query in staging; export of 50k filtered records measured and budgeted on target host, target <30s subject to load and exact formatting. Test instead of promise.

---

## 8. Simulated data and no-data handling

- **Default app boot**: attempt authenticated gateway and real MQTT data. If unavailable, display no-data/stale/offline states. Never quietly run fake sensors.
- **Explicit DEMO/SIM mode for build verification**: deterministically generate 12 OHT sequences at tunable rates (e.g. 1s per device), with reproducible seeds, separate namespace/adapter; toggle behind development config only. Large watermark `DEMO / SIMULATION — NOT LIVE DATA` throughout; do not insert simulated values into production history.
- Scenario fixtures: normal filling/draining, a realistic 0% tank, stable 100%, low chlorine, high chlorine, missing one metric, no telemetry, delayed/retained event, out-of-order seq, duplicate QoS delivery, totalizer reset, MQTT reconnect, DB unavailable, slow WS, partial OHT fleet, changing theme, tiny screen.
- Integration testing uses local Mosquitto container or injectable MQTT transport, never requires real public-broker credentials or live external dependency in CI.

---

## 9. Accessibility and usability

- WCAG 2.2 AA as target; keyboard-accessible interactions, visible focus, appropriate aria labels for gauges and alerts, accessible chart text equivalents, color + icon + text alarm communication.
- Tests at 320/360/375/768/1024/1440/1920 widths, landscape phones, browser zoom 200%, touch targets at least 44px.
- Default reduced motion respected; SVG tank remains informative without animation.
- Precise numerical formatting: `43.3%`, `0.48 mg/L`, `17.4 m³/h`, `27,599.2 m³`; no arbitrary units. Graceful decimal handling, null placeholder `—`, timestamps in IST with relative age.
- Dark theme: contrast, correct chart grids, popup overlays, tables and water fill colors; preserve theme after refresh; no hydration flash as feasible.

---

## 10. Repository and code design

```text
dbl-gandhisagar-webscada/
├── PRD.md                         # single product source of truth
├── AGENTS.md                      # non-negotiable agent instructions
├── ANTIGRAVITY_START_PROMPT.md    # one-shot orchestration prompt
├── .agents/skills/
│   ├── scada-architecture/SKILL.md
│   ├── scada-ui-engineering/SKILL.md
│   └── scada-test-and-verify/SKILL.md
├── apps/
│   ├── web/src/
│   │   ├── app/                    # routes, providers, auth guard
│   │   ├── pages/                  # Login, Dashboard, OHTGrid, OHTDetail, ...
│   │   ├── components/scada/       # TankSvg, RadialLevel, MetricCard, Status
│   │   ├── features/live/          # typed WS client, store, connection state
│   │   ├── features/alarms/
│   │   ├── features/history/
│   │   ├── features/trends/
│   │   ├── design/                 # tokens, themes, typography
│   │   └── test/
│   └── api/src/
│       ├── ingest/                 # mqtt subscriber, validation, dedupe
│       ├── live/                   # snapshot & websocket broadcast
│       ├── telemetry/              # state, quality, aggregation
│       ├── alarms/                 # rule engine, persistence
│       ├── history/                # queries, filters, pagination
│       ├── exports/                # streaming jobs and downloads
│       ├── auth/                   # sessions, cookies, argon2, csrf
│       └── test/
├── packages/contracts/src/        # API/MQTT/WS Zod and inferred TS
├── db/migrations/                 # reproducible versioned schema
├── db/seed/                       # 12 OHT configurations only
├── docs/
│   ├── DECISIONS.md               # unresolved and approved site facts
│   ├── ACCEPTANCE_TESTS.md        # measurable ship gates
│   ├── REFERENCE_MAP.md           # image-to-feature mapping
│   └── RUNBOOK.md                 # setup, backup, recovery, deploy
├── contracts/
│   └── mqtt-example.json
├── docker-compose.yml             # optional local Mosquitto, Postgres
├── .env.example                   # placeholders only; no secrets
└── README.md
```

Implementation practices: TypeScript `strict: true`, no casual `any`, Zod at trust boundaries, configured path aliases, clean project-relative imports, eslint/prettier, testable domain services, no big `App.tsx`, typed API responses, no redundant network state across Zustand and TanStack Query. Prefer reusable designs over one-off inline controls. Check actual current compatible stable npm versions at build time and commit package lockfile. No hard-coded sensor payload in visual components.

---

## 11. Build sequencing (one Antigravity assignment, verified phases)

**Phase 0 — Clarify and freeze safe defaults**: inspect image references + PRD and list unknown field parameters in `docs/DECISIONS.md`; use explicitly labeled assumptions, never invent production thresholds, RTU topics or passwords. Draw architecture and checklist. The user asked for a single-shot build; agent must proceed through all phases autonomously using safe placeholders, while recording blockers clearly.

**Phase 1 — Monorepo foundation and contracts:** build React/Vite and Node/Fastify projects, type-safe Zod packages, environment validation, lint/test/build scripts, migrations and 12 configs. Verification: clean install, typecheck, unit tests.

**Phase 2 — Auth and platform:** single server-configured credential + sessions, login design, secure routing, responsive global shell, dark/light themes, headers/logo placeholders. Verification: login flows, denied routes/WS, screenshot responsive checks.

**Phase 3 — MQTT and live-state spine:** MQTT adapter, validation, event ordering, freshness, WS snapshot/delta, reconnection and explicit demo input. Verification: local simulated publisher, one-tank message changes only its card within target latency; stale/disconnect logic.

**Phase 4 — Core screens:** dashboard average hero, 12 card grid, individual OHT full SVG process, animations, metric cards. Verification: all 12 from same normalized data provider; no invented PT/FCV controls, null ≠0, 320px layout.

**Phase 5 — Trends and alarms:** live/historical chart components, custom ranges, modal subviews, alarm engine/rules/ack/audit; meaningful UI states. Verification: fault injection, duplicate prevention, rule thresholds disabled until configured.

**Phase 6 — History and export:** minute/hour aggregation, indexed paginated queries, date + time-of-day filters, export queue and formatted XLSX/CSV, retention jobs. Verification: DB query plans, 50k-record export bounded memory, exported rows match filter/count.

**Phase 7 — hardening and delivery:** e2e tests, screenshot visual review, security review, performance tests, deployment configs, runbook, error logging, rollback plan; update a `IMPLEMENTATION_STATUS.md` feature-by-feature matrix showing implemented/tested/deferred and exact commands/results. Do not claim tested without actually running tests.

**No “frontend only is finished” shortcut.** Ship full runnable integration with an explicit `DEMO` provider and integration path if credentials/infrastructure are not provided. Produce a working example, not a gallery of static components. Commit code only after each phase passes quality gates.

---

## 12. Definition of Done / acceptance criteria

| ID | Must-pass acceptance test |
|---|---|
| A01 | Unauthenticated user lands on `/login`; direct URL and WS are blocked; server-only credential check, hashed password, secure cookie and logout work |
| A02 | Header and login accurately identify DBL Gandhisagar Package, District Neemuch; **no AMRUT 2.0** anywhere in new app |
| A03 | Dashboard contains the one large animated OHT hero, average denominator `N/12`, real-only statistics and `Explore 12 OHTs` CTA |
| A04 | `/oht` displays exactly twelve cards with miniature tank, circular level, 4 metric values/representations and data age |
| A05 | Card click opens `/oht/OHT-XX` in Process view, with realistic responsive SVG tank/pipes and readable sensor values |
| A06 | Four logical measurements map to only three physical instruments per OHT; no phantom pressure/FCV/pump sensor |
| A07 | New MQTT message updates correct OHT via authenticated WebSocket; no mandatory DB round-trip and no page refresh |
| A08 | Invalid / missing / retained / stale / offline readings visibly differ from a measured zero; animation stops when stale |
| A09 | Measured LT changes tank liquid height and radial gauge without misleading overshoot; positive valid measured flow changes pipe animation |
| A10 | Login, dashboard, grids, detail, trends, history and alarm pages work in light and dark themes at mobile and desktop sizes |
| A11 | Trends include all four metric types, live/historical views, selected time ranges, min/max/avg and rate of change with correct units |
| A12 | Alarm summary, priority filter, OHT filter, acknowledgement and audit trail work; acknowledgement does not clear condition |
| A13 | History presets Today, Yesterday, 7 Days, 1 Month, Custom honor IST bounds and accurately query PostgreSQL |
| A14 | History supports selected hours/days **within** a larger date range via server-side predicates + cursor pagination |
| A15 | Formatted XLSX exports honor same filters/aggregation as table, include project metadata and units; large export is streaming/progress-aware |
| A16 | Prototype uses configurable broker endpoint; production configuration rejects anonymous public broker or clearly blocks go-live |
| A17 | Simulator provides seeded scenario fixtures and obvious DEMO badge; no simulated readings shown as production LIVE |
| A18 | CI commands for lint, typecheck, unit, integration, and production build pass; e2e login→dashboard→12 grid→OHT flow passes |
| A19 | Staging demonstrates disconnect/reconnect, missing sensor, totalizer reset, DB outage and large export failure recovery |
| A20 | Maintained deployment README, `.env.example`, migration/seed scripts and truthful `IMPLEMENTATION_STATUS.md` provided |

A feature is **done** only if UI, backend, data contract, empty/error states, accessibility, and at least relevant automated tests exist. Keep an explicit checklist and feature matrix. Failing release blocker = not production-ready.

---

## 13. Test plan & verification matrix

**Unit:** data contract validation, tank level boundaries, average exclusions, QoS deduplication, time-skew handling, totalizer rollover/reset, alarm hysteresis and transitions, history filters and IST daylight-invariant conversion.

**Integration:** locally published MQTT JSON → subscriber → WebSocket deltas → React card and SVG → batched minute DB row; query history filtering against test Postgres; export a known fixture and verify worksheet names/cell values/number formats; denied WS on missing session.

**End-to-end (Playwright):** login negative/positive, dashboard, click home CTA, count 12, click OHT-06, process values change after event, alarms ack semantics, historical sub-range, export and download, logout, direct deep-link refresh, dark mode retained. Run at 360 and 1440 CSS px, at least one tablet, test keyboard nav.

**Resilience/observability:** broker reconnect, DB read-only quota, session expiry mid-WS, inbound 16KB+ payload, unknown topic, disconnected RTU, offline browser, duplicate events, out-of-order events, high frequency burst, malformed JSON; alert/log without app crash. Publish telemetry counters: message rate, dropped invalid messages, current WS count, per-OHT last seen age, queue depth, DB batch lag/error rate, export worker time/size, and process heap.

**Performance:** run with 12 simulated RTUs at real expected publish interval and at burst 10×; measure p50/p95 RTU–gateway–browser freshness, CPU/RAM and DB bytes/day. Measure large XLSX on staging; tune before sign-off. Never say 'zero latency' or 'instant export' without instrumentation.

---

## 14. Decisions needed before go-live

| Priority | Decision / site input | Proposed temporary development approach |
|---|---|---|
| P0 | Exact MQTT topic per RTU, JSON schema, interval, QoS, retain policy, timestamp, boot ID | Use documented example adapter; mark assumptions |
| P0 | Dedicated production TLS broker and RTU authentication | Public HiveMQ for *prototype only*; block production sign-off |
| P0 | OHT-specific installation labels and 12 site/ward names | OHT-01…OHT-12 placeholders |
| P0 | Level measurement calibration: sensor output % or m, tank usable depth, true tank capacity | Support direct `level_pct`; capacity left null, no fake m |
| P0 | Chlorine measure: free residual vs total; engineer-approved alarms | Label chlorine mg/L; warning thresholds disabled |
| P0 | Flow meter installation/direction and totalizer reset semantics | Label `Measured Flow` and `Meter Total`; no flow-direction assertion |
| P0 | Live publish cadence and stale/offline thresholds | 30s / 90s configurable assumptions |
| P0 | Production host for always-on Node process | Provide Docker deployments and choose always-on supported host |
| P1 | Export date horizon, desired granularity/retention and free-tier storage budget | 30-day minute + 12-month hour, quota dependent |
| P1 | DBL and engineering partner original vector logos; rights to supplied background image | Neutral approved text/logo placeholders, design based on screenshot |
| P1 | Whether OHT location/map/capacity metadata exists | Keep schema optional, omit map until provided |
| P1 | Who may acknowledge alarms if single shared user | One account with audit limitation, no user-by-user attribution |
| P1 | Deployment domain, DNS, HTTPS/TLS certificates, CORS origins, backup method | Local-only sample config; no insecure production deployment |
| P2 | Audio alarm alerts, WhatsApp/SMS alerting, notification channels | Not included in v1; can add later |
| P2 | Exact branded welcome copy, wording preference English/Hindi | English UI with easily localizable strings |

---

## 15. Out-of-scope and future phases

Not in v1: SCADA control commands, dosing/pump/valve setpoint manipulation, RTU firmware management, high-availability clustered ingestion, geospatial OHT GIS map without coordinates, SMS/WhatsApp alarm broadcasting, individual operators/RBAC, predictive ML and leak models, guaranteed long-term raw event archives on the Free tier. These can be separately estimated after operator feedback and verified field data.

**Potential v2:** per-device secure certificate identities, operator RBAC, secure audit dashboard, predictive chlorine/flow anomaly analysis, archival cold storage, OPC-UA/Modbus bridge where approved, mobile push notifications, redundant ingestion/disaster recovery.

---

## 16. Implementation references (verified official documentation)

- Google Antigravity skill locations and format: https://www.antigravity.google/docs/skills?tab=ide — workspace `.agents/skills/<name>/SKILL.md` with YAML frontmatter.
- Vite official scaffold and Node requirements: https://vite.dev/guide/
- HiveMQ public broker caveat: https://www.hivemq.com/mqtt/public-mqtt-broker/ — shared public broker for experiments, not private/production data.
- Supabase Free 500MB DB behavior: https://supabase.com/docs/guides/platform/database-size
- Supabase project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- PostgreSQL connection guidance: https://supabase.com/docs/guides/database/connecting-to-postgres
- MQTT.js events and reconnection: https://github.com/mqttjs/MQTT.js
- Excel workbook worksheet row limit: Microsoft Excel specifications, 1,048,576 rows/worksheet.

### Operator-requested Intake extension · 9 December 2026

The project now includes a separate read-only Intake Well at `/intake`. Its four pump positions, branch pressure instruments, header, flow meter and wet-well illustration follow the operator-supplied design. Live feedback and process movement depend on approved signal mappings. The dashboard also links to the water treatment plant at `/wtp` and the planned IPS module at `/ips`. The twelve-OHT contract and inventory apply to the OHT module. See [Intake commissioning decisions](docs/DECISIONS.md#intake-monitoring-extension).

**End of PRD — Review draft.** Approval of open engineering decisions is required before production deployment, but implementation can proceed with conspicuously labeled development defaults.
