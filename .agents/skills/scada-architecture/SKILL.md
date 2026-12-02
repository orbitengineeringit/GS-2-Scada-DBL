---
name: scada-architecture
description: Architects and implements real-time read-only water OHT SCADA gateways, Node.js MQTT.js ingestion, WebSockets, Supabase PostgreSQL retention, authentication, alarm state machines and industrial telemetry correctness. Use when designing or editing backend, contracts, realtime or historical data paths for the DBL Gandhisagar WebSCADA.
---

# SCADA Architecture — Staff-Engineer Protocol

**Read:** `PRD.md` §§2,5,6,7,10–14 and `AGENTS.md`. Also check `contracts/mqtt-example.json`. This skill applies to all backend and data-contract work.

## Decision tree

- Is the feature receiving current RTU values? → validate MQTT topic + payload with shared Zod; dedupe/time/freshness; publish WS delta first; buffer aggregate separately. **Do not read DB to display a live value**.
- Is the feature requesting past samples or a plot? → choose minute/hour resolution, indexed SQL, server filters, strict range/page limits; use TanStack Query only on frontend.
- Is the feature an alarming condition? → require an engineer-approved, enabled rule, hysteresis and dwell; persist lifecycle + acknowledgement independently.
- Is the feature an export? → query via same normalized filter as history; stream cursor rows; bounded memory; job progress, short-lived auth link.
- Is this security/control code? → server-only secrets, session auth, no process commands, public broker blocked for production.

## Engineering invariants

1. A physical flow meter yields `flow_m3h` AND `totalizer_m3`, but is still only one instrument.
2. `0` is distinct from missing/no sample/stale/bad quality. Per-metric freshness and quality.
3. `sampled_at`, `received_at` and `gateway_sent_at` are different clocks. Never label retained data live merely due to recent receipt.
4. MQTT duplicates, reordered messages and device reboots are expected; use `(device,boot_id,seq)` or conservative fallback.
5. One ingestion owner per topic; use leader coordination before horizontal scaling.
6. All subscriptions and WS messages respect per-session authorization, payload caps and allowed OHT IDs.
7. Bulk acknowledgements use transactions or explicit idempotent update; ack status and cleared condition separate.
8. No live-value promise depends on asynchronous DB write. No false history-guarantee while DB unavailable.
9. Retention designed against Free quota; measure actual bytes/day and vacuum/index overhead.
10. Never assume production access to public anonymous broker is trusted.

## Required outputs whenever touching related modules

- Domain flow diagram or short ADR in `docs/DECISIONS.md` if architecture changes.
- Shared Zod schema + invalid/valid examples.
- Test at least: normal, null vs zero, duplicate, retained, out-of-order, timestamp skew, stale, RTU offline, invalid schema, DB outage.
- Observability counters/logs and a reproducible command to exercise the scenario.
- Document whether site sign-off required, especially chlorine alarm setpoints.

## Performance checklist

- bounded WS subscriber queues, throttling only to protect UI without hiding freshest value
- no unindexed multi-month raw table scan
- choose partial-row updates only after strict validation
- use batch DB writes, small pool, rollups and retention
- avoid promises of exact zero latency/exactly-once on uncontrolled networks
- support process crash/WS reconnect and broker reconnect safely
