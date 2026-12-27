-- DBL Gandhisagar WebSCADA - Compact Wide-Row Process Snapshots & State Events
-- Migration: 016_compact_process_minutes.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent, strictly additive migration creating monthly range-partitioned
-- compact tables for Intake/WTP/IPS 1-minute snapshots and discrete state transitions.
-- Does NOT drop, alter, or delete any existing *_observations table or row.

BEGIN;

-- 1. Monthly range-partitioned wide-row process minute snapshots
CREATE TABLE IF NOT EXISTS public.process_minute_snapshots (
    station_id text NOT NULL,
    bucket_at timestamptz NOT NULL,
    payload jsonb NOT NULL,
    quality_map jsonb,
    sample_count integer NOT NULL DEFAULT 1,
    PRIMARY KEY (station_id, bucket_at)
) PARTITION BY RANGE (bucket_at);

-- Prefer LZ4 TOAST compression when PostgreSQL is compiled with liblz4;
-- fall back silently to default pglz if unavailable.
DO $$
BEGIN
    ALTER TABLE public.process_minute_snapshots ALTER COLUMN payload SET COMPRESSION lz4;
    ALTER TABLE public.process_minute_snapshots ALTER COLUMN quality_map SET COMPRESSION lz4;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_process_minute_snapshots_bucket_brin
    ON public.process_minute_snapshots USING brin (bucket_at);

-- 2. Monthly range-partitioned discrete process state transition events
CREATE TABLE IF NOT EXISTS public.process_state_events (
    station_id text NOT NULL,
    sampled_at timestamptz NOT NULL,
    signal text NOT NULL,
    value jsonb NOT NULL,
    quality text NOT NULL DEFAULT 'good',
    PRIMARY KEY (station_id, sampled_at, signal)
) PARTITION BY RANGE (sampled_at);

CREATE INDEX IF NOT EXISTS idx_process_state_events_station_signal_time
    ON public.process_state_events (station_id, signal, sampled_at DESC);

-- 3. Default catch-all + monthly UTC partitions from 2026-12 through 2028-12
--    (25 months covering 24+ months ahead) with overlap guards for idempotency.
DO $$
DECLARE
    v_tbl text;
    v_ts_col text;
    v_def_name text;
    v_m_start timestamptz;
    v_m_end timestamptz;
    v_part_name text;
    v_has_overlap boolean;
    v_i int;
    v_child record;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY['process_minute_snapshots', 'process_state_events']
    LOOP
        v_ts_col := CASE
            WHEN v_tbl = 'process_minute_snapshots' THEN 'bucket_at'
            ELSE 'sampled_at'
        END;
        v_def_name := v_tbl || '_default';

        EXECUTE format(
            'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I DEFAULT',
            v_def_name,
            v_tbl
        );

        FOR v_i IN 0..24 LOOP
            v_m_start := ((TIMESTAMP '2026-12-01 00:00:00' + make_interval(months => v_i)) AT TIME ZONE 'UTC');
            v_m_end := ((TIMESTAMP '2026-12-01 00:00:00' + make_interval(months => v_i + 1)) AT TIME ZONE 'UTC');
            v_part_name := v_tbl || '_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');

            IF to_regclass('public.' || v_part_name) IS NULL THEN
                EXECUTE format(
                    'SELECT EXISTS (SELECT 1 FROM public.%I WHERE %I >= %L AND %I < %L LIMIT 1)',
                    v_def_name,
                    v_ts_col,
                    v_m_start,
                    v_ts_col,
                    v_m_end
                ) INTO v_has_overlap;

                IF NOT v_has_overlap THEN
                    EXECUTE format(
                        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I FOR VALUES FROM (%L) TO (%L)',
                        v_part_name,
                        v_tbl,
                        v_m_start,
                        v_m_end
                    );
                END IF;
            END IF;
        END LOOP;

        -- 4. Enable & force RLS and revoke direct client access on parents & children
        --    matching migrations 011_partition_process_observations.sql and 014_report_email.sql.
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_tbl);

        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_tbl);
        END IF;

        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'authenticated_read_' || v_tbl, v_tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'anon_read_' || v_tbl, v_tbl);

        FOR v_child IN
            SELECT c.relname AS child_name
            FROM pg_inherits i
            JOIN pg_class c ON c.oid = i.inhrelid
            JOIN pg_class p ON p.oid = i.inhparent
            JOIN pg_namespace n ON n.oid = p.relnamespace
            WHERE n.nspname = 'public'
              AND p.relname = v_tbl
        LOOP
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_child.child_name);
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_child.child_name);
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_child.child_name);
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
                EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_child.child_name);
            END IF;
        END LOOP;

        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
            EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_tbl);
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'service_role_all_' || v_tbl, v_tbl);
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
                'service_role_all_' || v_tbl,
                v_tbl
            );
        END IF;
    END LOOP;
END $$;

COMMIT;
