-- DBL Gandhisagar WebSCADA - Add 36th & 37th OHTs: OHT-36 (OHT N36 Bhopali) & OHT-37 (OHT N21 Hanumantiya)
-- Migration: 026_add_oht36_37_bhopali_hanumantiya.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-36 data:
--   id: OHT-36
--   name: OHT N36 Bhopali
--   site_label / zone: Bhopali (NOT present in uploaded OHSR_height.xlsx Sheet1; capacity_kl & staged_height_meters left NULL; ESR row 143 zone OHMBR-4 survey 24.43105, 75.17172)
--   mqtt_topic: dbl/oht/n36/bhopali (exact case-sensitive; RTU 00601924123100043631)
--   GPS: 24.430975, 75.171898 (physical tank GPS Map Camera photo 01/01/2027 03:07 PM IST, C5jc+8rw, Bhopali, MP 458110, ~19 m from ESR survey)
--   capacity_kl: NULL, staged_height_meters: NULL
--   has_flow_meter: TRUE (all 5 sensors err:"0")
--   lt_mode: inverted_pct, totalizer_multiplier: 1
-- Verified OHT-37 data:
--   id: OHT-37
--   name: OHT N21 Hanumantiya
--   site_label / zone: Hanumantiya (Excel Sheet1 row 49: 48 | OHMBR-1 | Hanumantiya | N21 | 200 | 12 | 5517 | 4100 | 3600; ESR row 26 zone OHMBR-1 survey 24.46490, 75.26450)
--   mqtt_topic: dbl/oht/n21/hanumantiya (exact case-sensitive; RTU 00601924123100052262)
--   GPS: 24.461056, 75.266682 (physical tank GPS Map Camera photo 01/01/2027 01:02 PM IST, Udakheda, MP 458116, ~480 m from ESR survey)
--   capacity_kl: 200.0, staged_height_meters: 12.0
--   has_flow_meter: TRUE (all 5 sensors err:"0"; LT_level 102 clamps to 0%; flow_rate=0 and totalizer=0 are valid zeros)
--   lt_mode: inverted_pct, totalizer_multiplier: 1
-- Preserves ON DELETE RESTRICT foreign keys, RLS, operator customizations on re-run, and ZERO row deletions.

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
VALUES
    (
        'OHT-36',
        'OHT N36 Bhopali',
        'Bhopali',
        'Bhopali',
        NULL,
        NULL,
        TRUE,
        36,
        'dbl/oht/n36/bhopali',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.430975,
        75.171898,
        TRUE
    ),
    (
        'OHT-37',
        'OHT N21 Hanumantiya',
        'Hanumantiya',
        'Hanumantiya',
        200.0,
        12.0,
        TRUE,
        37,
        'dbl/oht/n21/hanumantiya',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.461056,
        75.266682,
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
    capacity_kl = COALESCE(public.ohts.capacity_kl, EXCLUDED.capacity_kl),
    staged_height_meters = COALESCE(public.ohts.staged_height_meters, EXCLUDED.staged_height_meters),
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
   OR (EXCLUDED.capacity_kl IS NOT NULL AND public.ohts.capacity_kl IS NULL)
   OR (EXCLUDED.staged_height_meters IS NOT NULL AND public.ohts.staged_height_meters IS NULL)
   OR public.ohts.latitude IS NULL
   OR public.ohts.longitude IS NULL;

COMMIT;
