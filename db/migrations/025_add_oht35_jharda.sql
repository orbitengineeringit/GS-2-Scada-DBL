-- DBL Gandhisagar WebSCADA - Add 35th OHT: OHT-35 (OHT S23 Jharda)
-- Migration: 025_add_oht35_jharda.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-35 data:
--   id: OHT-35
--   name: OHT S23 Jharda
--   site_label / zone: Jharda (Excel Sheet1 row 95: 94 | OHMBR-1 | Jharda | S23 | 320 | 12 | 6317 | 4650 | 4150; ESR row 50 zone OHMBR-1 survey 24.35197, 75.10527)
--   mqtt_topic: dbl/oht/s23/jharda (exact case-sensitive; RTU 00601924123100082808)
--   GPS: 24.351885, 75.105171 (physical tank GPS Map Camera photo 31/12/2026 11:29 AM IST, 9423+hmj, Bordia, MP 458553)
--   capacity_kl: 320.0, staged_height_meters: 12.0
--   has_flow_meter: TRUE (all 5 sensors err:"0"; temperature -100.144 rejected as bad out-of-range)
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
        'OHT-35',
        'OHT S23 Jharda',
        'Jharda',
        'Jharda',
        320.0,
        12.0,
        TRUE,
        35,
        'dbl/oht/s23/jharda',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.351885,
        75.105171,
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
   OR public.ohts.capacity_kl IS NULL
   OR public.ohts.staged_height_meters IS NULL
   OR public.ohts.latitude IS NULL
   OR public.ohts.longitude IS NULL;

COMMIT;
