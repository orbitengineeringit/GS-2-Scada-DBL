-- DBL Gandhisagar WebSCADA - Add 31st & 32nd OHTs: OHT-31 (OHT N40 Khedi) & OHT-32 (OHT N44 Ankli)
-- Migration: 022_add_oht31_khedi_oht32_ankli.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive upsert into public.ohts with dynamic registry columns.
-- Verified OHT-31 data:
--   id: OHT-31
--   name: OHT N40 Khedi
--   site_label / zone: Khedi (Excel Sheet1 row 4: OHMBR-1 | Khedi | N40 | 60 | 12 | Full 4331 | Container 3650 | Over Flow 3150; ESR row 42 survey 24.34369, 75.17539)
--   mqtt_topic: dbl/oht/n40/khedi (exact case-sensitive; RTU 00601924123100039178)
--   GPS: 24.343785, 75.175242 (physical tank GPS Map Camera photo 30/12/2026 11:55 AM IST, 85vf+6cm, Khedi, MP 458113)
--   capacity_kl: 60.0, staged_height_meters: 12.0
--   has_flow_meter: TRUE (flow_rate err:"0"; totalizer currently err:"2" handled gracefully as missing/null)
--   lt_mode: inverted_pct, totalizer_multiplier: 1
-- Verified OHT-32 data:
--   id: OHT-32
--   name: OHT N44 Ankli
--   site_label / zone: Ankli (Excel Sheet1 row 16: OHMBR-1 | Ankli | N44 | 120 | 12 | Full 5825 | Container 4825 | Over Flow 4325; ESR row 46 survey 24.34225, 75.14033)
--   mqtt_topic: dbl/oht/n44/ankli (exact case-sensitive from MQTTBox screenshot; RTU 00601924123100048367)
--   GPS: 24.34258, 75.140397 (physical tank GPS Map Camera photo 30/12/2026 12:55 PM IST, Ankli, MP 458113)
--   capacity_kl: 120.0, staged_height_meters: 12.0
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
        'OHT-31',
        'OHT N40 Khedi',
        'Khedi',
        'Khedi',
        60.0,
        12.0,
        TRUE,
        31,
        'dbl/oht/n40/khedi',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.343785,
        75.175242,
        TRUE
    ),
    (
        'OHT-32',
        'OHT N44 Ankli',
        'Ankli',
        'Ankli',
        120.0,
        12.0,
        TRUE,
        32,
        'dbl/oht/n44/ankli',
        'inverted_pct',
        NULL,
        NULL,
        1,
        24.34258,
        75.140397,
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
