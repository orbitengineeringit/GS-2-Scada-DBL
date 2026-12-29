-- DBL Gandhisagar WebSCADA - Add 29th OHT: OHT-29 (OHT N76 Dansiya) & Backfill Verified Capacities/Staging
-- Migration: 019_add_oht29_dansiya_and_capacities.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-29 data:
--   id: OHT-29
--   name: OHT N76 Dansiya
--   site_label / zone: Dansiya (Excel ESR row 171 zone OHMBR-4, survey lat/long 24.40492, 74.98638)
--   mqtt_topic: dbl/oht/n76/dansiya (exact case-sensitive)
--   GPS: 24.404887, 74.986453 (physical tank GPS Map Camera photo 29/12/2026 11:54 AM IST, Cx3p+fx3, Dansiya, MP 458441)
--   capacity_kl: NULL, staged_height_meters: NULL (not present in Capacity Excel Sheet1 — do not guess)
--   has_flow_meter: TRUE (standard 5-sensor RTU unless live MQTT tap later proves otherwise)
--   lt_mode: inverted_pct, totalizer_multiplier: 1
-- Verified Capacity Excel (Sheet1) backfill strictly fills NULL fields ONLY (preserves all non-null values):
--   OHT-07, OHT-12, OHT-13, OHT-18, OHT-23: fill NULL capacity_kl & staged_height_meters
--   OHT-09, OHT-11, OHT-16, OHT-19, OHT-25, OHT-26: fill NULL staged_height_meters (capacities already match Sheet1)
--   Does NOT overwrite OHT-17 (140 vs 130) or any existing GPS coordinates.
-- Preserves ON DELETE RESTRICT foreign keys, RLS, and ZERO row deletions.

BEGIN;

INSERT INTO public.ohts (
    id,
    name,
    site_label,
    zone,
    capacity_kl,
    staged_height_meters,
    active,
    display_order,
    mqtt_topic,
    lt_mode,
    lt_full_offset_meters,
    lt_tank_height_meters,
    totalizer_multiplier,
    latitude,
    longitude,
    has_flow_meter
)
VALUES (
    'OHT-29',
    'OHT N76 Dansiya',
    'Dansiya',
    'Dansiya',
    NULL,
    NULL,
    TRUE,
    29,
    'dbl/oht/n76/dansiya',
    'inverted_pct',
    NULL,
    NULL,
    1,
    24.404887,
    74.986453,
    TRUE
)
ON CONFLICT (id) DO UPDATE SET
    name = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.name
        ELSE public.ohts.name
    END,
    site_label = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.site_label
        ELSE public.ohts.site_label
    END,
    zone = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.zone
        ELSE public.ohts.zone
    END,
    active = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.active
        ELSE public.ohts.active
    END,
    display_order = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.display_order
        ELSE public.ohts.display_order
    END,
    mqtt_topic = COALESCE(public.ohts.mqtt_topic, EXCLUDED.mqtt_topic),
    lt_mode = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.lt_mode
        ELSE public.ohts.lt_mode
    END,
    lt_full_offset_meters = COALESCE(public.ohts.lt_full_offset_meters, EXCLUDED.lt_full_offset_meters),
    lt_tank_height_meters = COALESCE(public.ohts.lt_tank_height_meters, EXCLUDED.lt_tank_height_meters),
    totalizer_multiplier = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.totalizer_multiplier
        ELSE public.ohts.totalizer_multiplier
    END,
    latitude = COALESCE(public.ohts.latitude, EXCLUDED.latitude),
    longitude = COALESCE(public.ohts.longitude, EXCLUDED.longitude),
    has_flow_meter = CASE
        WHEN public.ohts.mqtt_topic IS NULL THEN EXCLUDED.has_flow_meter
        ELSE public.ohts.has_flow_meter
    END,
    updated_at = NOW()
WHERE public.ohts.mqtt_topic IS NULL
   OR public.ohts.latitude IS NULL
   OR public.ohts.longitude IS NULL;

-- Sheet1 row 82: OHMBR-1 | Amarpura | N18 | 260 | 12
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 260),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-07'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 6: OHMBR-1 | Barvadiya | N5 | 80 | 12
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 80),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-12'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 20: OHMBR-1 | Badkua | N37-2 | 130 | 12
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 130),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-13'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 81: OHMBR-1 | Bhagori | N11 | 260 | 12
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 260),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-18'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 35: OHMBR-1 | Boradiya Kala | N54 | 160 | 12
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 160),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-23'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 18: N28 Ratanpura (capacity 130 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 130),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-09'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 47: N10 Banda (capacity 190 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 190),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-11'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 96: N12 Basaniya (capacity 330 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 330),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-16'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 73: S24 Vishanya (capacity 240 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 240),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-19'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 51: N15 Pipliya Singhadiya (capacity 210 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 210),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-25'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

-- Sheet1 row 3: N13 Bharampura (capacity 60 already matches Sheet1)
UPDATE public.ohts
SET capacity_kl = COALESCE(capacity_kl, 60),
    staged_height_meters = COALESCE(staged_height_meters, 12),
    updated_at = NOW()
WHERE id = 'OHT-26'
  AND (capacity_kl IS NULL OR staged_height_meters IS NULL);

COMMIT;
