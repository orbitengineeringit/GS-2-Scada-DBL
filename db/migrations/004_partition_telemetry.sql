-- DBL Gandhisagar WebSCADA - Monthly Partitioning Migration for Telemetry History
-- Migration: 004_partition_telemetry.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent migration that converts telemetry_minute and telemetry_hour into
-- RANGE (bucket_at) monthly partitioned tables without losing or deleting any rows.

BEGIN;

DO $$
DECLARE
    v_minute_relkind CHAR(1);
    v_hour_relkind CHAR(1);
    v_src_count BIGINT;
    v_dst_count BIGINT;
    v_m_start TIMESTAMPTZ;
    v_m_end TIMESTAMPTZ;
    v_part_name TEXT;
    v_legacy_name TEXT;
    v_has_overlap BOOLEAN;
    v_child RECORD;
    v_i INT;
BEGIN
    -- =========================================================================
    -- 1. Partition public.telemetry_minute by RANGE (bucket_at)
    -- =========================================================================
    SELECT c.relkind
    INTO v_minute_relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'telemetry_minute';

    IF v_minute_relkind = 'r' THEN
        LOCK TABLE public.telemetry_minute IN ACCESS EXCLUSIVE MODE;

        CREATE TABLE public.telemetry_minute_partitioned (
            oht_id VARCHAR(16) NOT NULL REFERENCES public.ohts(id) ON DELETE CASCADE,
            bucket_at TIMESTAMPTZ NOT NULL,
            level_pct_avg NUMERIC(6, 2) NULL,
            level_pct_min NUMERIC(6, 2) NULL,
            level_pct_max NUMERIC(6, 2) NULL,
            chlorine_mg_l_avg NUMERIC(6, 3) NULL,
            chlorine_mg_l_min NUMERIC(6, 3) NULL,
            chlorine_mg_l_max NUMERIC(6, 3) NULL,
            flow_m3h_avg NUMERIC(8, 2) NULL,
            flow_m3h_min NUMERIC(8, 2) NULL,
            flow_m3h_max NUMERIC(8, 2) NULL,
            last_totalizer_m3 NUMERIC(12, 2) NULL,
            temperature_c_avg NUMERIC(6, 2) NULL,
            sample_count INT NOT NULL DEFAULT 1,
            quality_coverage VARCHAR(32) NOT NULL DEFAULT 'good',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (oht_id, bucket_at)
        ) PARTITION BY RANGE (bucket_at);

        -- Create monthly partitions covering all existing rows + current + next 6 months
        FOR v_m_start IN
            SELECT DISTINCT month_utc
            FROM (
                SELECT (date_trunc('month', bucket_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS month_utc
                FROM public.telemetry_minute
                UNION
                SELECT ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => gs)) AT TIME ZONE 'UTC') AS month_utc
                FROM generate_series(0, 6) AS gs
            ) months
            ORDER BY month_utc
        LOOP
            v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
            v_part_name := 'telemetry_minute_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
            EXECUTE format(
                'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.telemetry_minute_partitioned FOR VALUES FROM (%L) TO (%L)',
                v_part_name,
                v_m_start,
                v_m_end
            );
        END LOOP;

        -- Safety catch-all default partition so inserts NEVER fail
        CREATE TABLE IF NOT EXISTS public.telemetry_minute_default
            PARTITION OF public.telemetry_minute_partitioned DEFAULT;

        -- Copy 100% of existing rows without deleting anything
        INSERT INTO public.telemetry_minute_partitioned (
            oht_id, bucket_at,
            level_pct_avg, level_pct_min, level_pct_max,
            chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
            flow_m3h_avg, flow_m3h_min, flow_m3h_max,
            last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
        )
        SELECT
            oht_id, bucket_at,
            level_pct_avg, level_pct_min, level_pct_max,
            chlorine_mg_l_avg, chlorine_mg_l_min, chlorine_mg_l_max,
            flow_m3h_avg, flow_m3h_min, flow_m3h_max,
            last_totalizer_m3, temperature_c_avg, sample_count, quality_coverage, created_at
        FROM public.telemetry_minute;

        SELECT COUNT(*) INTO v_src_count FROM public.telemetry_minute;
        SELECT COUNT(*) INTO v_dst_count FROM public.telemetry_minute_partitioned;
        IF v_src_count <> v_dst_count THEN
            RAISE EXCEPTION 'Row count mismatch during telemetry_minute partitioning: src=% dst=%', v_src_count, v_dst_count;
        END IF;

        v_legacy_name := 'telemetry_minute_legacy_unpartitioned';
        IF to_regclass('public.' || v_legacy_name) IS NOT NULL THEN
            v_legacy_name := 'telemetry_minute_legacy_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS');
        END IF;

        IF to_regclass('public.idx_telemetry_minute_bucket') IS NOT NULL THEN
            EXECUTE format('ALTER INDEX public.idx_telemetry_minute_bucket RENAME TO %I', v_legacy_name || '_idx_bucket');
        END IF;
        IF to_regclass('public.idx_telemetry_minute_oht_bucket') IS NOT NULL THEN
            EXECUTE format('ALTER INDEX public.idx_telemetry_minute_oht_bucket RENAME TO %I', v_legacy_name || '_idx_oht_bucket');
        END IF;
        IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'telemetry_minute_pkey'
              AND conrelid = 'public.telemetry_minute'::regclass
        ) THEN
            EXECUTE format('ALTER TABLE public.telemetry_minute RENAME CONSTRAINT telemetry_minute_pkey TO %I', v_legacy_name || '_pkey');
        END IF;

        EXECUTE format('ALTER TABLE public.telemetry_minute RENAME TO %I', v_legacy_name);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_legacy_name);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_legacy_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_legacy_name);

        ALTER TABLE public.telemetry_minute_partitioned RENAME TO telemetry_minute;
        IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'telemetry_minute_partitioned_pkey'
              AND conrelid = 'public.telemetry_minute'::regclass
        ) THEN
            ALTER TABLE public.telemetry_minute RENAME CONSTRAINT telemetry_minute_partitioned_pkey TO telemetry_minute_pkey;
        END IF;
    ELSIF v_minute_relkind = 'p' THEN
        CREATE TABLE IF NOT EXISTS public.telemetry_minute_default
            PARTITION OF public.telemetry_minute DEFAULT;

        FOR v_i IN 0..6 LOOP
            v_m_start := ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => v_i)) AT TIME ZONE 'UTC');
            v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
            v_part_name := 'telemetry_minute_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
            IF to_regclass('public.' || v_part_name) IS NULL THEN
                EXECUTE format(
                    'SELECT EXISTS (SELECT 1 FROM public.telemetry_minute_default WHERE bucket_at >= %L AND bucket_at < %L LIMIT 1)',
                    v_m_start,
                    v_m_end
                ) INTO v_has_overlap;
                IF NOT v_has_overlap THEN
                    EXECUTE format(
                        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.telemetry_minute FOR VALUES FROM (%L) TO (%L)',
                        v_part_name,
                        v_m_start,
                        v_m_end
                    );
                END IF;
            END IF;
        END LOOP;
    END IF;

    -- =========================================================================
    -- 2. Partition public.telemetry_hour by RANGE (bucket_at)
    -- =========================================================================
    SELECT c.relkind
    INTO v_hour_relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'telemetry_hour';

    IF v_hour_relkind = 'r' THEN
        LOCK TABLE public.telemetry_hour IN ACCESS EXCLUSIVE MODE;

        CREATE TABLE public.telemetry_hour_partitioned (
            oht_id VARCHAR(16) NOT NULL REFERENCES public.ohts(id) ON DELETE CASCADE,
            bucket_at TIMESTAMPTZ NOT NULL,
            level_pct_avg NUMERIC(6, 2) NULL,
            level_pct_min NUMERIC(6, 2) NULL,
            level_pct_max NUMERIC(6, 2) NULL,
            chlorine_mg_l_avg NUMERIC(6, 3) NULL,
            flow_m3h_avg NUMERIC(8, 2) NULL,
            last_totalizer_m3 NUMERIC(12, 2) NULL,
            total_flow_m3 NUMERIC(10, 2) NULL,
            sample_count INT NOT NULL DEFAULT 1,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (oht_id, bucket_at)
        ) PARTITION BY RANGE (bucket_at);

        FOR v_m_start IN
            SELECT DISTINCT month_utc
            FROM (
                SELECT (date_trunc('month', bucket_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS month_utc
                FROM public.telemetry_hour
                UNION
                SELECT ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => gs)) AT TIME ZONE 'UTC') AS month_utc
                FROM generate_series(0, 6) AS gs
            ) months
            ORDER BY month_utc
        LOOP
            v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
            v_part_name := 'telemetry_hour_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
            EXECUTE format(
                'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.telemetry_hour_partitioned FOR VALUES FROM (%L) TO (%L)',
                v_part_name,
                v_m_start,
                v_m_end
            );
        END LOOP;

        CREATE TABLE IF NOT EXISTS public.telemetry_hour_default
            PARTITION OF public.telemetry_hour_partitioned DEFAULT;

        INSERT INTO public.telemetry_hour_partitioned (
            oht_id, bucket_at,
            level_pct_avg, level_pct_min, level_pct_max,
            chlorine_mg_l_avg, flow_m3h_avg, last_totalizer_m3, total_flow_m3, sample_count, created_at
        )
        SELECT
            oht_id, bucket_at,
            level_pct_avg, level_pct_min, level_pct_max,
            chlorine_mg_l_avg, flow_m3h_avg, last_totalizer_m3, total_flow_m3, sample_count, created_at
        FROM public.telemetry_hour;

        SELECT COUNT(*) INTO v_src_count FROM public.telemetry_hour;
        SELECT COUNT(*) INTO v_dst_count FROM public.telemetry_hour_partitioned;
        IF v_src_count <> v_dst_count THEN
            RAISE EXCEPTION 'Row count mismatch during telemetry_hour partitioning: src=% dst=%', v_src_count, v_dst_count;
        END IF;

        v_legacy_name := 'telemetry_hour_legacy_unpartitioned';
        IF to_regclass('public.' || v_legacy_name) IS NOT NULL THEN
            v_legacy_name := 'telemetry_hour_legacy_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS');
        END IF;

        IF to_regclass('public.idx_telemetry_hour_bucket') IS NOT NULL THEN
            EXECUTE format('ALTER INDEX public.idx_telemetry_hour_bucket RENAME TO %I', v_legacy_name || '_idx_bucket');
        END IF;
        IF to_regclass('public.idx_telemetry_hour_oht_bucket') IS NOT NULL THEN
            EXECUTE format('ALTER INDEX public.idx_telemetry_hour_oht_bucket RENAME TO %I', v_legacy_name || '_idx_oht_bucket');
        END IF;
        IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'telemetry_hour_pkey'
              AND conrelid = 'public.telemetry_hour'::regclass
        ) THEN
            EXECUTE format('ALTER TABLE public.telemetry_hour RENAME CONSTRAINT telemetry_hour_pkey TO %I', v_legacy_name || '_pkey');
        END IF;

        EXECUTE format('ALTER TABLE public.telemetry_hour RENAME TO %I', v_legacy_name);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_legacy_name);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_legacy_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_legacy_name);

        ALTER TABLE public.telemetry_hour_partitioned RENAME TO telemetry_hour;
        IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'telemetry_hour_partitioned_pkey'
              AND conrelid = 'public.telemetry_hour'::regclass
        ) THEN
            ALTER TABLE public.telemetry_hour RENAME CONSTRAINT telemetry_hour_partitioned_pkey TO telemetry_hour_pkey;
        END IF;
    ELSIF v_hour_relkind = 'p' THEN
        CREATE TABLE IF NOT EXISTS public.telemetry_hour_default
            PARTITION OF public.telemetry_hour DEFAULT;

        FOR v_i IN 0..6 LOOP
            v_m_start := ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => v_i)) AT TIME ZONE 'UTC');
            v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
            v_part_name := 'telemetry_hour_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
            IF to_regclass('public.' || v_part_name) IS NULL THEN
                EXECUTE format(
                    'SELECT EXISTS (SELECT 1 FROM public.telemetry_hour_default WHERE bucket_at >= %L AND bucket_at < %L LIMIT 1)',
                    v_m_start,
                    v_m_end
                ) INTO v_has_overlap;
                IF NOT v_has_overlap THEN
                    EXECUTE format(
                        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.telemetry_hour FOR VALUES FROM (%L) TO (%L)',
                        v_part_name,
                        v_m_start,
                        v_m_end
                    );
                END IF;
            END IF;
        END LOOP;
    END IF;

    -- =========================================================================
    -- 3. Ensure Indexes on Partitioned Parents (propagates to all partitions)
    -- =========================================================================
    CREATE INDEX IF NOT EXISTS idx_telemetry_minute_bucket ON public.telemetry_minute(bucket_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telemetry_minute_oht_bucket ON public.telemetry_minute(oht_id, bucket_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telemetry_hour_bucket ON public.telemetry_hour(bucket_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telemetry_hour_oht_bucket ON public.telemetry_hour(oht_id, bucket_at DESC);

    -- =========================================================================
    -- 4. Re-apply RLS & Least-Privilege Grants on Partitioned Parents & Children
    -- =========================================================================
    ALTER TABLE public.telemetry_minute ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.telemetry_minute FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.telemetry_hour ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.telemetry_hour FORCE ROW LEVEL SECURITY;

    REVOKE ALL ON TABLE public.telemetry_minute FROM PUBLIC;
    REVOKE ALL ON TABLE public.telemetry_hour FROM PUBLIC;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.telemetry_minute FROM anon;
        REVOKE ALL ON TABLE public.telemetry_hour FROM anon;
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.telemetry_minute FROM authenticated;
        REVOKE ALL ON TABLE public.telemetry_hour FROM authenticated;
    END IF;

    FOR v_child IN
        SELECT c.relname AS child_name
        FROM pg_inherits i
        JOIN pg_class c ON c.oid = i.inhrelid
        JOIN pg_class p ON p.oid = i.inhparent
        JOIN pg_namespace n ON n.oid = p.relnamespace
        WHERE n.nspname = 'public'
          AND p.relname IN ('telemetry_minute', 'telemetry_hour')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_child.child_name);
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_child.child_name);
        END IF;
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_child.child_name);
        END IF;
        IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
            EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_child.child_name);
        END IF;
    END LOOP;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE public.telemetry_minute TO service_role;
        GRANT ALL ON TABLE public.telemetry_hour TO service_role;

        DROP POLICY IF EXISTS service_role_all_telemetry_minute ON public.telemetry_minute;
        DROP POLICY IF EXISTS service_role_all_telemetry_hour ON public.telemetry_hour;

        CREATE POLICY service_role_all_telemetry_minute
            ON public.telemetry_minute FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_telemetry_hour
            ON public.telemetry_hour FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;

    -- =========================================================================
    -- 5. Keep audit_log immutability rules intact
    -- =========================================================================
    IF to_regclass('public.audit_log') IS NOT NULL THEN
        ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.audit_log FORCE ROW LEVEL SECURITY;
        CREATE OR REPLACE RULE no_update_audit_log AS ON UPDATE TO public.audit_log DO INSTEAD NOTHING;
        CREATE OR REPLACE RULE no_delete_audit_log AS ON DELETE TO public.audit_log DO INSTEAD NOTHING;
        REVOKE TRUNCATE ON TABLE public.audit_log FROM PUBLIC;
    END IF;
END $$;

COMMIT;
