-- DBL Gandhisagar WebSCADA - Add 28th OHT: OHT-28 (OHT J06 Lasur)
-- Migration: 018_add_oht28_lasur.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified data:
--   id: OHT-28
--   name: OHT J06 Lasur
--   mqtt_topic: dbl/oht/j06/lasur (exact case-sensitive)
--   RTU ID: 00601924123100033032
--   GPS: 24.57877, 75.065589 (GPS Map Camera stamp: H3h8+76, Kherkheda, Madhya Pradesh 458220)
--   capacity_kl: NULL (not present in Excel sheets — pending site confirmation)
--   has_flow_meter: TRUE (LT_level=95, flow_rate=0, totalizer=0, chlorine=0.01, temperature=20.8096, all err="0")
--   lt_mode: inverted_pct, totalizer_multiplier: 1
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
    'OHT-28',
    'OHT J06 Lasur',
    'Lasur',
    'Lasur',
    NULL,
    NULL,
    TRUE,
    28,
    'dbl/oht/j06/lasur',
    'inverted_pct',
    NULL,
    NULL,
    1,
    24.57877,
    75.065589,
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
