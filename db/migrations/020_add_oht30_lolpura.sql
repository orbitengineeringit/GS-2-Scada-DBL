-- DBL Gandhisagar WebSCADA - Add 30th OHT: OHT-30 (OHT N68 Lolpura)
-- Migration: 020_add_oht30_lolpura.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-30 data:
--   id: OHT-30
--   name: OHT N68 Lolpura
--   site_label / zone: Lolpura (Excel ESR row 166 zone OHMBR-4, survey lat/long 24.50853, 74.91364)
--   mqtt_topic: dbl/oht/n68/lolpura (exact case-sensitive)
--   GPS: 24.508697, 74.913619 (physical tank GPS Map Camera photo 29/12/2026 02:29 PM IST, Neemuch - Ratangarh Rd, Lolpura, MP 458441)
--   capacity_kl: NULL, staged_height_meters: NULL (not present in Capacity Excel Sheet1 — do not guess)
--   has_flow_meter: TRUE (standard 5-sensor RTU unless live MQTT tap later proves otherwise)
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
VALUES (
    'OHT-30',
    'OHT N68 Lolpura',
    'Lolpura',
    'Lolpura',
    NULL,
    NULL,
    TRUE,
    30,
    'dbl/oht/n68/lolpura',
    'inverted_pct',
    NULL,
    NULL,
    1,
    24.508697,
    74.913619,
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

COMMIT;
