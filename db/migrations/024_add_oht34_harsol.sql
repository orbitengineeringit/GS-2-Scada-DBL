-- DBL Gandhisagar WebSCADA - Add 34th OHT: OHT-34 (OHT S29-2 Harsol)
-- Migration: 024_add_oht34_harsol.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-34 data:
--   id: OHT-34
--   name: OHT S29-2 Harsol
--   site_label / zone: Harsol (Excel Sheet1 row 29: 28 | OHMBR-1 | Harsol | S29-2 | 150 | 14 | 5642 | 4475 | 3975; ESR row 54 zone OHMBR-1 survey 24.28938, 75.09614)
--   mqtt_topic: dbl/oht/s29-2/harsol (exact case-sensitive; RTU 00601924123100047021)
--   GPS: 24.289458, 75.096097 (physical tank GPS Map Camera photo 30/12/2026 03:04 PM IST, 73qw+rf8, Harsol, MP 458553)
--   capacity_kl: 150.0, staged_height_meters: 14.0
--   has_flow_meter: TRUE (all 5 sensors err:"0")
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
        'OHT-34',
        'OHT S29-2 Harsol',
        'Harsol',
        'Harsol',
        150.0,
        14.0,
        TRUE,
        34,
        'dbl/oht/s29-2/harsol',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.289458,
        75.096097,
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
