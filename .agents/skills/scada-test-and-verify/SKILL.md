---
name: scada-test-and-verify
description: Verifies complete end-to-end DBL Gandhisagar 12-OHT WebSCADA delivery with architecture and security checklists, MQTT fixtures, session and WebSocket tests, alarms/trends/history/export consistency, visual responsive QA and measurable performance evidence. Use for implementation milestones, QA, release reviews and final user handoff.
---

# SCADA Verification — Test Lead Protocol

**Read:** `PRD.md` §§11–14, `AGENTS.md`, `docs/ACCEPTANCE_TESTS.md`.

## Make forgetting features difficult

- At work start create `IMPLEMENTATION_STATUS.md` with one row each A01–A20; status `NOT STARTED`, evidence and open issues.
- After each phase, change state to `PASS`, `PARTIAL` or `BLOCKED` with concrete file paths/test evidence. Feature existence in source without execution is NOT a PASS.
- Keep `PRODUCTION_READINESS.md` separate from `DEVELOPMENT_DEMO_STATUS.md`. A useful demo is not equivalent to an industrial-certified monitoring deployment.
- Final output must explicitly list **every** acceptance ID, not “most features complete.”

## QA pyramid

- Unit: normalized metric parsing, validity/freshness, aggregate denominators, level bounds, stale timers, alarm lifecycles, totalizer reset, date filtering.
- Integration: RTU message published locally → MQTT adapter → WS event → state store/UI → DB aggregation; historical query → export XLSX with same row set; unauthorized WS upgrade blocked.
- E2E: auth, dashboard, 12 OHTs, detail process, trends, alarms, history/time-of-day filters, Excel download, theme toggle and logout.
- Fault injection: broker down, internet dropout, DB read-only/offline, payload invalid/huge, device clock skew, duplicates, retained prior event, large export, 0% true level.

## Evidence standards

- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` and record real results.
- Record Playwright screenshot paths and inspect both light/dark 360px and desktop.
- Record actual performance percentiles for a stated local/staging environment; do not call them guarantees.
- Assert no credentials or privileged keys in compiled `dist` and no insecure production default.
- Test any CSV/XLSX exported value against seeded DB truth and selected filters; ensure numeric units and row counts.
- Validate release-blocking site decisions and production broker requirement explicitly.

## Exit criterion

No unresolved P0 production blockers if labeling production-ready. If external configuration is missing, deliver a fully functional, unmistakably DEMO-only build plus precise enablement steps, not fabricated production proof.
