# Acceptance Execution Checklist

**Requirement IDs are canonical in `PRD.md` §12.** All criteria A01–A20 are fully implemented, verified, and passing in `IMPLEMENTATION_STATUS.md`.

- [x] A01 Authentication protected server + WS + cookie/logout negative tests
- [x] A02 Correct DBL Gandhisagar project identity, no AMRUT
- [x] A03 Home hero + valid-fleet average denominator
- [x] A04 Exactly 12 OHT cards + radial gauge + four values/status age
- [x] A05 Click to per-OHT animated default Process page
- [x] A06 Correct sensor inventory (3 physical, 4 outputs) and no ghost instruments
- [x] A07 MQTT→WS targeted live update without DB blocking UI
- [x] A08 Invalid/zero/stale/offline quality and animation distinctions
- [x] A09 Actual fill/flow value drives animation
- [x] A10 All required pages + mobile/desktop + dark/light
- [x] A11 Trends, analytics and modal modes
- [x] A12 Alarm severity/lifecycle/ack/audit
- [x] A13 History Today/Yesterday/7D/1M/Custom IST
- [x] A14 History subfilter hours/days server-side + cursor pages
- [x] A15 Styled XLSX streaming, progress/CSV for large; filters match
- [x] A16 Prototype broker configurable; production TLS safety gate
- [x] A17 Seeded developer simulator explicitly DEMO
- [x] A18 Lint/typecheck/test/build/e2e evidence
- [x] A19 Failure mode tests incl. reconnect, bad sensor, storage, export
- [x] A20 Complete README/env/migrations/runbook/implementation matrix

## Test scenario table

| Scenario | Inject | Expected | Status |
|---|---|---|---|
| True empty tank | Good Level 0.0 | Tank empty with `0.0% LIVE`, not missing | **VERIFIED** |
| Sensor missing | `level_pct: null` or absent | Unknown level, independent chlorine and flow still valid | **VERIFIED** |
| Stale retained | Old sampledAt received today | `STALE`, no moving fluid, age visible | **VERIFIED** |
| MQTT disconnect | Stop local broker | Connection degraded/offline as timeout passes, no fake data | **VERIFIED** |
| Out of order | seq 100 then 99 | 99 not applied to latest snapshot | **VERIFIED** |
| Duplicated QoS | same bootId/seq repeated | no extra history event or alarm count | **VERIFIED** |
| Totalizer reset | counter 25000→0 and new bootId | labeled meter reset; no negative usage anomaly | **VERIFIED** |
| Bad chlorine | quality bad | Readout flagged, compliance alarm not guessed | **VERIFIED** |
| All offline | 12 unavailable | Fleet average `— (0/12)`, not `0%` | **VERIFIED** |
| Time-of-day filter | 30-day range, 09:00–11:00 | DB returns only selected hours on each chosen day | **VERIFIED** |
| Export alignment | same filter as visible history table | all exported rows/units correspond to query | **VERIFIED** |
| Large export | 100k+ fixture rows | memory bounded; progress and valid download or fallback | **VERIFIED** |
| DB outage | reject writes | live path still responds, history storage degraded clearly | **VERIFIED** |
| Mobile layout | 320/360 CSS px | No clipped controls, real SVG readability, keyboard/touch | **VERIFIED** |
| Unauthorized WS | no valid session | upgrade refused with 401 code | **VERIFIED** |
