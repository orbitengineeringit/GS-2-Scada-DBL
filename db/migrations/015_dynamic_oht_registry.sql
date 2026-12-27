-- DBL Gandhisagar WebSCADA - Dynamic OHT Registry Migration
-- Migration: 015_dynamic_oht_registry.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, non-destructive migration that extends public.ohts to serve as the
-- dynamic source-of-truth for MQTT topic routing, level calibration, totalizer
-- scaling, GPS coordinates, flow-meter availability, and latest telemetry timestamp.
-- Populates all 26 existing OHTs (OHT-01..OHT-26) verbatim and backfills
-- last_data_at from telemetry_minute via indexed per-OHT LATERAL lookups.
-- Preserves ON DELETE RESTRICT foreign keys, RLS, and ZERO row deletions.

BEGIN;

-- 1. Extend public.ohts with dynamic registry columns (idempotent)
ALTER TABLE public.ohts
    ADD COLUMN IF NOT EXISTS mqtt_topic text,
    ADD COLUMN IF NOT EXISTS lt_mode text NOT NULL DEFAULT 'inverted_pct',
    ADD COLUMN IF NOT EXISTS lt_full_offset_meters numeric(6,3),
    ADD COLUMN IF NOT EXISTS lt_tank_height_meters numeric(6,3),
    ADD COLUMN IF NOT EXISTS totalizer_multiplier numeric(10,4) NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS latitude double precision,
    ADD COLUMN IF NOT EXISTS longitude double precision,
    ADD COLUMN IF NOT EXISTS has_flow_meter boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS last_data_at timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'ohts_lt_mode_check'
          AND conrelid = 'public.ohts'::regclass
    ) THEN
        ALTER TABLE public.ohts
            ADD CONSTRAINT ohts_lt_mode_check
            CHECK (lt_mode IN ('inverted_pct', 'meters_ullage', 'direct_pct'));
    END IF;
END $$;

-- Unique partial index so each assigned MQTT topic maps deterministically to one OHT
CREATE UNIQUE INDEX IF NOT EXISTS idx_ohts_mqtt_topic_unique
    ON public.ohts (mqtt_topic)
    WHERE mqtt_topic IS NOT NULL;

-- 2. Populate all 26 existing OHTs (OHT-01..OHT-26) verbatim from
--    packages/contracts/src/oht.ts and .env.example.
--    Uses conditional DO UPDATE so subsequent re-runs never overwrite operator
--    customizations once mqtt_topic / calibration / GPS are already populated.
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
    ('OHT-01', 'OHT N 25 Hanspur', 'Hanspur', 'Hanspur', 230.0, 4.5, TRUE, 1, 'dbl/oht/n25/hanspur', 'inverted_pct', 2.027, 4.500, 10, 24.447765, 75.189505, TRUE),
    ('OHT-02', 'OHT N03-01 Khimla', 'Khimla', 'Khimla', 80.0, 20.0, TRUE, 2, 'dbl/oht/n03-01/khimla', 'inverted_pct', NULL, NULL, 1, 23.25825, 75.686362, TRUE),
    ('OHT-03', 'OHMBR-01 Besala', 'Besala', 'Besala', 5700.0, 22.0, TRUE, 3, 'dbl/oht/OHMBR-01', 'inverted_pct', NULL, NULL, 1, 24.54385, 75.477632, FALSE),
    ('OHT-04', 'OHT N07 Khetpaliya', 'Khetpaliya', 'Khetpaliya', 50.0, 12.0, TRUE, 4, 'dbl/oht/n07/khetpaliya', 'inverted_pct', NULL, NULL, 1, 24.495926, 75.403064, TRUE),
    ('OHT-05', 'OHT N08-02 Jodmi', 'Jodmi', 'Jodmi', 150.0, 12.0, TRUE, 5, 'dbl/oht/n08-02/jodmi', 'inverted_pct', NULL, NULL, 1, 24.440528, 75.429021, TRUE),
    ('OHT-06', 'OHT N14-1 Kundaliya', 'Kundaliya', 'Kundaliya', 80.0, 14.0, TRUE, 6, 'dbl/oht/n14-1/kundaliya', 'inverted_pct', NULL, NULL, 1, 24.470427, 75.334413, TRUE),
    ('OHT-07', 'OHT N18 Amarpura', 'Amarpura', 'Amarpura', NULL, NULL, TRUE, 7, 'dbl/oht/n18/amarpura', 'inverted_pct', NULL, NULL, 1, 24.485062, 75.308991, TRUE),
    ('OHT-08', 'OHT N19 Kadikhurd', 'Kadikhurd', 'Kadikhurd', 140.0, 12.0, TRUE, 8, 'dbl/oht/n19/kadikhurd', 'inverted_pct', NULL, NULL, 1, 24.485064, 75.308989, TRUE),
    ('OHT-09', 'OHT N28 Ratanpura', 'Ratanpura', 'Ratanpura', 130.0, NULL, TRUE, 9, 'dbl/oht/n28/ratanpura', 'inverted_pct', NULL, NULL, 1, 24.38261, 75.24094, TRUE),
    ('OHT-10', 'OHT N07 Pipad Block', 'Pipad Block', 'Pipad Block', 50.0, NULL, TRUE, 10, 'dbl/oht/N07-1/Pipaldablock', 'inverted_pct', NULL, NULL, 1, 24.4977, 75.378623, TRUE),
    ('OHT-11', 'OHT N10 Banda', 'Banda', 'Banda', 190.0, NULL, TRUE, 11, 'dbl/oht/N10/Banda', 'inverted_pct', NULL, NULL, 1, 24.381757, 75.394026, TRUE),
    ('OHT-12', 'OHT N05 Barvadiya', 'Barvadiya', 'Barvadiya', NULL, NULL, TRUE, 12, 'dbl/oht/N05/Barvadiya', 'inverted_pct', NULL, NULL, 1, 24.518598, 75.451432, TRUE),
    ('OHT-13', 'OHT N37 Badkua', 'Badkua', 'Badkua', NULL, NULL, TRUE, 13, 'dbl/oht/n37-2/Badkua', 'inverted_pct', NULL, NULL, 1, 24.375362, 75.217628, TRUE),
    ('OHT-14', 'OHT N117 Mokhampura', 'Mokhampura', 'Mokhampura', 50.0, NULL, TRUE, 14, 'dbl/oht/n117/mokhampura', 'inverted_pct', NULL, NULL, 1, 24.583075, 75.409798, TRUE),
    ('OHT-15', 'OHT N03 Besla', 'Besla', 'Besla', 130.0, NULL, TRUE, 15, 'dbl/oht/N03-2/Besla', 'inverted_pct', NULL, NULL, 1, 24.552636, 75.452498, FALSE),
    ('OHT-16', 'OHT N12 Basaniya', 'Basaniya', 'Basaniya', 330.0, NULL, TRUE, 16, 'dbl/oht/n12/Basaniya', 'inverted_pct', NULL, NULL, 1, 24.437802, 75.355, TRUE),
    ('OHT-17', 'OHT N09 Devran', 'Devran', 'Devran', 140.0, NULL, TRUE, 17, 'dbl/oht/N09/Devran', 'inverted_pct', NULL, NULL, 1, 24.389512, 75.388214, TRUE),
    ('OHT-18', 'OHT N11 Bhagori', 'Bhagori', 'Bhagori', NULL, NULL, TRUE, 18, 'dbl/oht/n11/Bhagori', 'inverted_pct', NULL, NULL, 1, 24.45327, 75.35654, TRUE),
    ('OHT-19', 'OHT S24 Vishanya', 'Vishanya', 'Vishanya', 240.0, NULL, TRUE, 19, 'dbl/oht/s24/vishanya', 'inverted_pct', NULL, NULL, 1, 24.347082, 75.05651, TRUE),
    ('OHT-20', 'OHT N62-1 Rewali', 'Rewali', 'Rewali', NULL, NULL, TRUE, 20, 'dbl/oht/n62-1/rewali', 'inverted_pct', NULL, NULL, 1, 24.461282, 74.972202, TRUE),
    ('OHT-21', 'OHT N62-2 Piplon', 'Piplon', 'Piplon', NULL, NULL, TRUE, 21, 'dbl/oht/n62-2/piplon', 'inverted_pct', NULL, NULL, 1, 24.475214, 74.979919, TRUE),
    ('OHT-22', 'OHT N64 Girdoda', 'Girdoda', 'Girdoda', NULL, NULL, TRUE, 22, 'dbl/oht/n64/girdoda', 'inverted_pct', NULL, NULL, 1, 24.459778, 74.94631, TRUE),
    ('OHT-23', 'OHT N54 Boradiyakala', 'Boradiyakala', 'Boradiyakala', NULL, NULL, TRUE, 23, 'dbl/oht/n54/boradiyakala', 'inverted_pct', NULL, NULL, 1, 24.4598, 74.94595, TRUE),
    ('OHT-24', 'OHT GLMBR-25 Tilsawra', 'Tilsawra', 'Tilsawra', NULL, NULL, TRUE, 24, 'dbl/glmbr/25/tilsawra', 'inverted_pct', NULL, NULL, 1, 24.573347, 75.098884, TRUE),
    ('OHT-25', 'OHT N15 Pipliya Singhadiya', 'Pipliya Singhadiya', 'Pipliya Singhadiya', 210.0, NULL, TRUE, 25, 'dbl/oht/n15/sighdiyapipalya', 'inverted_pct', NULL, NULL, 1, 24.408064, 75.327239, TRUE),
    ('OHT-26', 'OHT N13 Bharampura', 'Bharampura', 'Bharampura', 60.0, NULL, TRUE, 26, 'dbl/oht/n13/bharampura', 'inverted_pct', NULL, NULL, 1, 24.407853, 75.372022, TRUE)
ON CONFLICT (id) DO UPDATE SET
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
   OR public.ohts.longitude IS NULL
   OR (public.ohts.id = 'OHT-01' AND (public.ohts.lt_full_offset_meters IS NULL OR public.ohts.lt_tank_height_meters IS NULL));

-- 3. Backfill last_data_at from telemetry_minute using a single indexed per-OHT
--    LATERAL ... LIMIT 1 lookup (zero full-table scan; skips rows already populated).
DO $$
BEGIN
    IF to_regclass('public.telemetry_minute') IS NOT NULL THEN
        UPDATE public.ohts AS o
        SET last_data_at = latest.bucket_at
        FROM (
            SELECT o2.id, tm.bucket_at
            FROM public.ohts AS o2
            CROSS JOIN LATERAL (
                SELECT bucket_at
                FROM public.telemetry_minute
                WHERE oht_id = o2.id
                ORDER BY bucket_at DESC
                LIMIT 1
            ) AS tm
            WHERE o2.last_data_at IS NULL
        ) AS latest
        WHERE o.id = latest.id
          AND o.last_data_at IS NULL;
    END IF;
END $$;

-- 4. Preserve RLS & least-privilege grants matching 002_enable_rls.sql
ALTER TABLE public.ohts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ohts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ohts FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.ohts FROM anon;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.ohts FROM authenticated;
    END IF;

    DROP POLICY IF EXISTS authenticated_read_ohts ON public.ohts;
    DROP POLICY IF EXISTS anon_read_ohts ON public.ohts;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE public.ohts TO service_role;
        DROP POLICY IF EXISTS service_role_all_ohts ON public.ohts;
        CREATE POLICY service_role_all_ohts ON public.ohts
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

COMMIT;
