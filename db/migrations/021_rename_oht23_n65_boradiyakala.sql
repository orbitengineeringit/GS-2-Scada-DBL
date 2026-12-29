-- DBL Gandhisagar WebSCADA - Rename OHT-23 to OHT N65 Boradiyakala & switch live MQTT topic
-- Migration: 021_rename_oht23_n65_boradiyakala.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive UPDATE on public.ohts; zero row deletions.
--
-- Proven live evidence (2026-12-29):
--   - Previous topic dbl/oht/n54/boradiyakala stopped at 09:01:00Z (14:31 IST) with
--     level=100% (LT_level=-39), flow=11.20 m3/h, totalizer=234.55 m3, Cl=0.01 mg/L, temp=NULL (nan).
--   - Renamed RTU 00601924123100043927 now actively publishes on dbl/oht/n65/borkhedikalan
--     (at 10:33:00Z / 16:03 IST: LT_level=-39, flow=10.6354 m3/h, totalizer=250.92 m3
--     [+16.37 m3 matches 10.64 * 1.533h], Cl=0.01 mg/L, temp=nan).
--
-- Unchanged pending user confirmation:
--   - site_label='Boradiyakala', zone='Boradiyakala'
--   - capacity_kl=160.0, staged_height_meters=12.0, latitude=24.4598, longitude=74.94595
--   - All historical telemetry_minute rows (4,006 rows under OHT-23) are preserved intact.

BEGIN;

UPDATE public.ohts
SET name = 'OHT N65 Boradiyakala',
    mqtt_topic = 'dbl/oht/n65/borkhedikalan',
    updated_at = NOW()
WHERE id = 'OHT-23'
  AND (name IS DISTINCT FROM 'OHT N65 Boradiyakala'
       OR mqtt_topic IS DISTINCT FROM 'dbl/oht/n65/borkhedikalan');

COMMIT;
