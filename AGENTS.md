# DBL Gandhisagar WebSCADA — Agent Rules

> READ FIRST, then read `PRD.md` in full. These rules apply to every AI coding agent implementing this repository.

## Mission and authority

Implement the complete **DBL Gandhisagar Package / District Neemuch** read-only **12-OHT** WebSCADA specified in `PRD.md`. The PRD is product source-of-truth; this document governs implementation quality. Do **not** reuse AMRUT 2.0 branding. Reference screenshots inform aesthetic and user flows, not actual telemetry values or installed equipment.

## Never break these constraints

1. EXACTLY **12 OHT IDs**, `OHT-01..OHT-12`, configured from one source-of-truth and reused everywhere.
2. Each OHT has **3 physical instruments** (level, chlorine, one flow meter) and **4 logical outputs** (level %, chlorine mg/L, flow m3/h, totalizer m3). Do not add pressure, pump, valve or FCV state absent mapping.
3. READ-ONLY SCADA. No process-control, setpoint or MQTT publishing action from the UI.
4. Secure app credential must be server environment/secrets only as an **Argon2id hash**. No passwords/tokens/supabase elevated secrets in frontend source, browser storage, `.env.example` or Git.
5. Public HiveMQ TCP 1883 is PROTOTYPE ONLY. Explicitly mark untrusted; require private authenticated TLS broker for production signoff.
6. Live data flows MQTT → persistent Node ingestion/validation → authenticated WebSocket → targeted React state update. Do not poll the DB for each sample or wait on DB persistence to render.
7. `0` is a valid number; `null`, missing, bad quality, stale or offline are **not 0**. Treat each metric independently. Show sample age and stop live animations if stale.
8. Demo/simulated values **only** in separately gated, obvious `DEMO / SIMULATION` mode. Never silently use demo when telemetry is missing.
9. History uses server-side filters, bounded cursor pagination, indexed SQL, UTC storage and IST boundaries. Export uses exactly the same filters and resolution as table.
10. Responsive and accessible at 320, 360, 375, 768, 1024, 1440 widths; blue/white premium visual language + genuine dark theme.
11. Tests, scripts, working configs, and truthful status evidence are mandatory. Do not say a test passed unless run and its output confirmed.
12. Do not invent RTU topics, alarms or site calibration. Use typed placeholders and record blockers in `docs/DECISIONS.md`; do not enable unapproved safety-relevant thresholds.

## Implementation procedure (every phase)

For each phase in PRD §11:
1. Read related PRD subsection, relevant `.agents/skills/*/SKILL.md` and acceptance IDs.
2. Plan exact file touches, data contract and success tests.
3. Build vertical slices end-to-end (contracts → gateway → state → UI → tests) rather than giant unvalidated component dumps.
4. Run formatter + lint + TypeScript typecheck + focused unit/integration tests; fix failures.
5. Capture visual screenshots at desktop + 360px after UI phases and inspect for overflow/clipping/contrast.
6. Update `IMPLEMENTATION_STATUS.md` with what works, gaps, test command/output summary; list blockers clearly.
7. Continue autonomously through all phases. One-shot request is not permission to skip testing or pretend external credentials exist.

## Architecture boundaries

- `apps/api` owns secrets, DB queries, MQTT connection, auth, alarm logic, export jobs and streaming.
- `packages/contracts` owns trusted schemas and typed events; validate MQTT inbound at boundaries with Zod.
- `apps/web` owns visual rendering and client experience only; never directly connects to MQTT TCP or privileged Postgres.
- Separate current live state from historical HTTP query cache. WS reconnect requests fresh authoritative snapshot.
- Backend persistent runner required. No ephemeral serverless-only MQTT subscriber.
- 12 cards share ONE normalized stream/store and subscribe to small selectors; no 12 independent MQTT connections.
- Only validated fields may affect animated SVG positions. Unknown data is visually identified.
- Use safe CSS transforms/opacity for animation; support reduced motion and low-end mobiles.

## Implementation quality gates

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` are documented runnable root scripts.
- E2E harness: Playwright (auth, dashboard, OHT grid/detail, alarms, history/export).
- Integration harness: local MQTT simulator/Mosquitto adapter plus test database; repeatable seed.
- No hardcoded 500 alarms, 43.3% fake levels, 32 active sensors or screenshots' demo readings.
- Disable destructive Clear History. Acknowledge cannot clear active alarm.
- Never make unsafe status claims: displays must say `LIVE / STALE / OFFLINE / DEMO` as warranted.
- Keep `README.md`, `.env.example` (placeholders only), Docker/deployment instructions, migration and runbook current.

## Working with uncertainty

When a field parameter is unknown, use clearly marked development assumption and build an adapter/config so the RTU can be mapped later. Record it in `docs/DECISIONS.md`. Critical unknowns block production release but should not block a runnable **explicitly simulated** development build. Add a `PRODUCTION_READINESS.md` report that calls out public broker, retention/storage and site-calibration blockers.
