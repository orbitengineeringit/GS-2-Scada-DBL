# Paste this prompt into Google Antigravity (single assignment)

You are acting as a **staff/principal full-stack software engineer, SCADA systems architect, realtime data engineer, security reviewer, product designer, and QA lead**.

**Project:** Build a production-shaped but safely labeled **DBL Gandhisagar Package, Dist. Neemuch — 12-OHT Monitoring WebSCADA**, according to the attached `PRD.md`. I am giving you the entire starter repository, including `AGENTS.md` and three specialized skills in `.agents/skills/`. I will also attach all reference screenshots including `loginpage.png`. Read the complete PRD, `AGENTS.md`, reference map and all three skills before writing code. Do not copy AMRUT branding or use screenshots as telemetry.

**CRITICAL: ONE-SHOT IMPLEMENTATION WITHOUT FORGETTING FEATURES**

1. Start by extracting the acceptance IDs A01–A20 from PRD §12 into `IMPLEMENTATION_STATUS.md`, initially all unchecked. Preserve an **evidence column** for file path + test command/result. Track open site decisions in `docs/DECISIONS.md`.
2. Implement the full system in the precise PRD §11 phase order. Phase completion requires passing validation; proceed to the next phase automatically after fixing issues. Do not stop after generating a mock dashboard. Do not skip API, MQTT, DB schema, auth, alarms, historical filters, exports or tests.
3. Build React/TypeScript Vite frontend + persistent Node/Fastify backend + Supabase Postgres schema/migrations; use `packages/contracts` Zod schemas for MQTT/API/WS. Keep all secrets exclusively server-side. Use an Argon2id hash of one environment-configured password (no shipped default credentials). Strict, type-safe frontend and backend.
4. Ingest RTU JSON via MQTT.js on configurable `broker.hivemq.com:1883` for local/prototype development; validate/dedupe/order/time/freshness, instantly fan out verified deltas via authenticated WS, asynchronously batch data into minute history. Public broker must never silently be called production-secure. Provide private TLS broker deployment configuration notes.
5. Create polished, **original** blue/white engineering UI using attached reference images as visual inspiration: branded Gandhisagar dam login; dashboard with animated average OHT hero and meaningful graphs; exactly 12 mini-OHT cards with radial level gauges; detailed fully responsive SVG OHT Process mimic; live/historical trends modal and page; alarms page; History with Today/Yesterday/7 Days/Month/Custom + hours/days filters; formatted streaming Excel export + CSV fallback. Beautiful light and dark themes.
6. Only 3 actual instruments per OHT: LT, chlorine, flow meter with totalizer output. Do NOT create extra pressure gauges, FCV actuation, pump operation, dosing controls or guessed alarm thresholds. 0 ≠ missing; stale/offline stop animation. Demonstrate seeded simulator only with highly visible `DEMO` marker.
7. Build server-side single-user login, secure HTTP-only cookie session, login rate limit, WS auth, CSRF controls, strict validation; audit alarm acknowledgements. All pages require authentication. No destructive alarm deletion.
8. Implement indexed, bounded, paginated server-side historical queries and efficient archive/retention strategy for 500 MB Supabase Free; direct small XLSX, queued streaming larger XLSX with progress, CSV alternative when huge. Exports must match filtering and units precisely.
9. Build automated tests for contracts, validation, time bounds, alarm lifecycle, stale events, reconnect, rendering and history/export. Use Playwright at 360px and desktop. Confirm actual command results. Run build/lint/typecheck/test and inspect visual screenshots. Fix issues, do not bury red tests.
10. Finish by preparing `README.md`, `.env.example`, `docker-compose.yml` (local test harness), reproducible migrations, test publisher/simulator instructions, production environment checklist, `PRODUCTION_READINESS.md`, complete `IMPLEMENTATION_STATUS.md` and a short honest test/evidence summary. State what requires real RTU credentials, private broker, DB secret and engineer approval; do not claim those integration tests passed unless actually executed.

**Required architectural constraints:** Do not overuse context in one huge generated file. Organize code into small typed domain modules and reusable UI components, use route-based lazy loading, bounded history charts, resilient WebSocket reconnections, real data quality states and clear performance measurements. Shared diagrams/visuals should be vector-first and responsive. Do not use network polling every 500ms for live data.

**Visual quality bar:** Premium dashboard, consistent tokenized spacing, readable chart tooltips, superb 12-card grid, realistic modern OHT SVG tank/water/pipe animations without gaming visuals, project-accurate branded login, graceful empty/loading/offline states, no clipping or browser horizontal scroll at 320/360px, WCAG-friendly contrasts and reduced-motion support. Reference images should inspire the structure but the result should look more polished than the old SCADA.

**Completion output format:**

- Status table of **A01–A20** with `PASS / PARTIAL / BLOCKED`, path/test evidence and gap notes.
- Exact local setup instructions (`pnpm install`, migration, env, dev servers, simulator, tests).
- Description of the full UI and confirmed demo workflow, and performance test measurements where available.
- Separate, clearly labeled **production blockers** including public HiveMQ security, real RTU schema/IDs, OHT labels/calibration/thresholds, always-on host and retention limits.
- A final architecture diagram and changed-file summary.

I want a real, working, validated application—not an attractive but fake interface. Begin now and execute phases systematically, while leaving all unsafe unknowns as clearly documented review decisions.
