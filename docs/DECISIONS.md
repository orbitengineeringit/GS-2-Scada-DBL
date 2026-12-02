# Decisions Register — Open for project review

These parameters cannot safely be inferred from screenshots and must be approved by field/project engineering before production.

| ID | Status | Question | Safe development default |
|---|---|---|---|
| D01 | OPEN / P0 | Are MQTT payloads combined per OHT or per sensor; exact 12 topic strings? | Proposed versioned combined contract in `contracts/mqtt-example.json` |
| D02 | OPEN / P0 | Production authenticated TLS MQTT broker and unique publisher identity? | Public HiveMQ only for demonstrator, never production |
| D03 | PARTIAL / OHT-01 CONFIRMED | LT publishes percent, centimeters, meters or 4-20mA? Tank span/capacity per site? | **OHT-01 (OHT N 25 Hanspur) confirmed**: RTU publishes `LT_leveL` as an **inverted ultrasonic/radar air-gap (ullage) distance in meters** (sensor face down to water surface). `fullOffsetMeters = 2.027 m` (100% full; readings `<= 2.027 m` clamp to `100%`), `stagedHeightMeters = 4.5 m` (usable water depth, 500 KL), derived `emptyOffsetMeters = 2.027 + 4.5 = 6.527 m` (0% empty; readings `>= 6.527 m` clamp to `0%`). Formula: `level_pct = clamp(0, 100, ((6.527 - lt_level) / 4.5) * 100)` (configurable via `OHT01_LT_FULL_OFFSET_METERS` and `OHT01_LT_TANK_HEIGHT_METERS`). Frontend displays water column height `levelMeters = (clampedLevel / 100) * 4.5` (0..4.5 m). OHT-02..OHT-12 remain direct `level_pct` placeholders until field RTU mappings are confirmed. |
| D04 | OPEN / P0 | Free residual chlorine or total chlorine; approved limits and time-delay? | Show mg/L, disable automatic concentration alarms |
| D05 | OPEN / P0 | Is flow rate inlet or outlet, can it reverse, how does totalizer reset? | Label `Measured flow`; no inlet direction assumption |
| D06 | OPEN / P0 | RTU publishes at what cadence; QoS, retained flag, sequence, RTC synchronization? | Default adjustable freshness 30/90sec, QoS1 recommended |
| D07 | OPEN / P0 | Site location/ward name of OHT 01–12 and associated tank volume? | `OHT-01`…`OHT-12` placeholders |
| D08 | OPEN / P0 | Always-on hosting platform and domain/HTTPS credentials? | Dockerized Node deployment instructions |
| D09 | OPEN / P1 | Exact raw history retention, years of requested Excel exports, acceptable spend? | 30-day min, 12-month hour subject to 500 MB quota |
| D10 | OPEN / P1 | Approved DBL / Orbit logos and usage permission for dam image? | Approved placeholders and screenshot moodboard only |
| D11 | OPEN / P1 | Shared single credential okay for alarm acknowledgement audit, or individual operator identity needed? | Single account with documented audit limitation |
| D12 | OPEN / P2 | Audio/SMS alerting, multilingual UI, GIS map? | Out of scope v1 |
| D13 | OPEN / P1 | Motorized Flow Control Valve (FCV) actuator feedback register mapping on RTU? | Rendered in process KPI cards & trend curves per user target design (`user_target_kpi_graphs.png`); dynamically calibrated (default 35.0%) pending field RTU valve actuator register mapping |

When an item is approved, record approver, date and resulting config/API design change. Do not silently assume values.
