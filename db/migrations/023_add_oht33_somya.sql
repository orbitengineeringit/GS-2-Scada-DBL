-- DBL Gandhisagar WebSCADA - Add 33rd OHT: OHT-33 (OHT S29-1 Somya)
-- Migration: 023_add_oht33_somya.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-33 data:
--   id: OHT-33
--   name: OHT S29-1 Somya
--   site_label / zone: Somya (Excel Sheet1 row 36: 35* | OHMBR-1 | Somya | S29-1 | 160 | 12 | Full 5902 | Container 4735 | Over Flow 4235*; ESR row 53 zone OHMBR-1 survey 24.30112, 75.07458)
--   mqtt_topic: dbl/oht/s29-1/somya (exact case-sensitive; RTU 00601924123100057997)
--   GPS: 24.301016, 75.074341 (physical tank GPS Map Camera photo 30/12/2026 02:20 PM IST, 832f+7rw, Somiya, MP 458553)
--   capacity_kl: 160.0, staged_height_meters: 12.0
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
        'OHT-33',
        'OHT S29-1 Somya',
        'Somya',
        'Somya',
        160.0,
        12.0,
        TRUE,
        33,
        'dbl/oht/s29-1/somya',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.301016,
        75.074341,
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
