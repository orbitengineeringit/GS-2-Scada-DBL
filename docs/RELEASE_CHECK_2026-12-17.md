# Release check • 17 December 2026 • Gandhisagar

**Hold public deployment.** Local development gateway restarted around 18:10 IST with an empty spool. Ready afterwards with zero queued writes. A short MQTT reconnect gap is possible. No Hostinger deployment or plant control changes were made.

## PostgreSQL observations

The 60-second verification window ending around 18:11 IST compared all rows from independent SQL reads with paginated application history and the database export iterator. Valid signals count distinct IDs with at least one good sample in the window. A valid zero is retained. Missing feedback is not a stopped pump.

| Station | Rows | Valid signals |
|---|---:|---:|
| Intake | 33 | 11 |
| WTP | 2688 | 201 |
| IPS-01 | 40 | 10 |
| IPS-03 | 30 | 7 |
| IPS-04 | 45 | 8 |
| IPS-06 | 40 | 10 |
| IPS-07.1 | 32 | 8 |
| IPS-08 | 30 | 7 |
| IPS-12 | 32 | 8 |
| IPS-17 | 32 | 6 |
| IPS-18 | 24 | 6 |
| IPS-20 | 32 | 6 |

Total 3,058 rows. WTP had 224 signals per packet and 23 unavailable MFM readings. CLF bridge/agitator feedback still needs confirmation. Intake water is illustrative.

At the separate OHT check near 18:12 IST the latest telemetry_minute buckets were 18:11 on OHT-01/03/04/05/08, 17:55 on OHT-02/06, 18:05 on OHT-07, and 8 December 01:15 and 01:20 on OHT-11 and 12 respectively. No rows were found for OHT-09/10. These are database timestamps, not proof of device failure or source authenticity.

## Report semantics and capacity

- New OHT records are one-minute aggregates. Older five-minute records and the transition bucket remain at their original precision. The OHT raw view reads stored aggregates. Coarser OHT reports use sample-count weights and the last available totalizer. Per-metric valid counts are not stored for old aggregates, so mixed-quality weighted averages cannot reconstruct exact raw sensor means.
- Intake, WTP and IPS preserve individual observations with quality. Rollups use the last observation per signal per IST bucket. Day filters include the selected last date and exclude the next midnight. UI supports up to 3660 days at daily resolution. Finer intervals are bounded to 31 days for processes and 366 days for OHT. Trends keep a 31-day custom range in the UI.
- Five-year daily date bounds passed on existing data. WTP history covered about 94 minutes and occupied 51 MB including indexes at the check. At 224 signals every five seconds, continuous operation would produce about 3.87 million WTP rows per day. Actual growth depends on cadence and retention. Multi-year load, archive recovery, simultaneous downloads and timeout behaviour at that volume are unverified. Size storage, validate partitions, implement approved retention and preaggregation, then run a representative soak and restore drill before rollout.
- OHT CSV and XLSX use paged reads and streaming output with a ceiling of 1,000,000 rows. More detailed requests beyond that ceiling must be divided or rolled up. Process exports use a read-only database cursor. Live ingestion uses a prototype broker with QoS 0. Lossless delivery through an outage is not established.

## Evidence and remaining gates

- pnpm lint (TypeScript control-flow checks replacing echo scripts), pnpm typecheck, pnpm test (7 contracts, 77 API, 31 web), pnpm build passed. Vite warns of a large main bundle.
- New tests check IST boundaries, long-range handling and final values in 10,003-row CSV and XLSX files. PostgreSQL checks include quality filters, daily IST hours and overnight filters, and 1m/5m/15m/1h/1d. The SQL audit can be repeated from the project root with node --env-file=apps/api/.env scripts/verify_saved_history.cjs.
- Isolated Chrome checks passed for process reports, Excel, trends, alarms, navigation and mobile mimics at 320, 360, 375, 568, 768, 800, 1024 and 1440 widths. WTP daily light/dark screenshots are in docs/evidence/dashboard/daily-*.png. These UI exercises use explicit simulation.
- Local settings were development, Postgres, simulator off, cookie secure false, plaintext MQTT. Verified DB TLS failed with SELF_SIGNED_CERT_IN_CHAIN. The existing development adapter connected. Provision trusted CA, private authenticated TLS broker with read-only ACLs, HTTPS and WSS, secure cookies, protected server secrets, persistent spool, backups and monitoring. Verify the deployed configuration with actual telemetry and database recovery. Four configured secret values had no exact matches in 19 compiled frontend files. This check does not certify security.

## Acceptance coverage for this run

A01 pass local auth tests. A02 partial identity review. A03 partial dashboard. A04 partial fleet freshness. A05 partial details. A06 partial site inventory. A07 pass sampled live path. A08 pass automated quality cases. A09 partial physical calibration. A10 partial device matrix. A11 pass scoped trend exercises. A12 partial site feedback and alarm signoff. A13 pass date checks. A14 pass sampled SQL and pagination. A15 partial multi-year scale. A16 blocked broker and TLS verification. A17 pass isolated simulation. A18 pass local build and focused browser suite. A19 partial outage and recovery testing. A20 partial deployment and retention procedures.
