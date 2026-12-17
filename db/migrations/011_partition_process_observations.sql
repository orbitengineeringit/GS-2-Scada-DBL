-- DBL Gandhisagar WebSCADA - Monthly Partitioning Migration for Process Observation Tables
-- Migration: 011_partition_process_observations.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent migration that converts intake_observations, wtp_observations, and all 10
-- ips*_observations tables into RANGE (sampled_at) monthly partitioned tables without
-- losing, truncating, or deleting any rows (ZERO auto-delete).
-- Also reconciles record_trip_transition() so partitioned triggers resolve the root parent table.

BEGIN;

-- Update trigger function first so partitioned leaf triggers scan across all partitions
-- via pg_partition_root(TG_RELID) rather than only the single leaf partition (TG_TABLE_NAME).
CREATE OR REPLACE FUNCTION public.record_trip_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  scope text := TG_ARGV[0];
  v_schema text;
  v_root_table text;
  newer integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(scope), hashtext(NEW.signal));

  SELECT n.nspname, c.relname
  INTO v_schema, v_root_table
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE c.oid = COALESCE(pg_catalog.pg_partition_root(TG_RELID), TG_RELID);

  -- Ignore delayed observations superseded by newer good feedback across all partitions.
  EXECUTE format(
    'SELECT 1 FROM %I.%I WHERE signal=$1 AND sampled_at>$2 AND quality=''good'' AND jsonb_typeof(value)=''boolean'' LIMIT 1',
    v_schema,
    v_root_table
  ) INTO newer USING NEW.signal, NEW.sampled_at;

  IF newer IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.value = 'true'::jsonb THEN
    INSERT INTO public.process_trip_events(plant, signal, raised_at)
      VALUES (scope, NEW.signal, NEW.sampled_at) ON CONFLICT DO NOTHING;
  ELSE
    UPDATE public.process_trip_events
    SET cleared_at = NEW.sampled_at
    WHERE plant = scope
      AND signal = NEW.signal
      AND cleared_at IS NULL
      AND raised_at <= NEW.sampled_at;
  END IF;

  RETURN NEW;
END $$;

DO $$
DECLARE
  v_scope TEXT;
  v_table TEXT;
  v_part_tmp TEXT;
  v_idx_name TEXT;
  v_policy_name TEXT;
  v_relkind CHAR(1);
  v_src_count BIGINT;
  v_dst_count BIGINT;
  v_m_start TIMESTAMPTZ;
  v_m_end TIMESTAMPTZ;
  v_part_name TEXT;
  v_default_name TEXT;
  v_legacy_name TEXT;
  v_has_overlap BOOLEAN;
  v_month_rec RECORD;
  v_child RECORD;
  v_i INT;
BEGIN
  FOREACH v_scope IN ARRAY ARRAY[
    'intake', 'wtp',
    'ips01', 'ips03', 'ips04', 'ips06', 'ips071',
    'ips08', 'ips12', 'ips17', 'ips18', 'ips20'
  ]
  LOOP
    v_table := v_scope || '_observations';
    v_part_tmp := v_table || '_partitioned';
    v_default_name := v_table || '_default';
    v_idx_name := v_scope || '_signal_time';
    v_policy_name := v_scope || '_gateway';

    SELECT c.relkind
    INTO v_relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = v_table;

    IF v_relkind IS NULL THEN
      CONTINUE;
    END IF;

    IF v_relkind = 'r' THEN
      EXECUTE format('LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE', v_table);

      EXECUTE format(
        'CREATE TABLE public.%I (
          sampled_at timestamptz NOT NULL,
          signal text NOT NULL,
          value jsonb,
          quality text NOT NULL CHECK (quality IN (''good'',''bad'',''uncertain'',''missing'')),
          PRIMARY KEY (sampled_at, signal)
        ) PARTITION BY RANGE (sampled_at)',
        v_part_tmp
      );

      -- Create monthly partitions covering all existing rows + current month through +12 months
      FOR v_month_rec IN
        EXECUTE format(
          'SELECT DISTINCT month_utc
           FROM (
             SELECT (date_trunc(''month'', sampled_at AT TIME ZONE ''UTC'') AT TIME ZONE ''UTC'') AS month_utc
             FROM public.%I
             UNION
             SELECT ((date_trunc(''month'', NOW() AT TIME ZONE ''UTC'') + make_interval(months => gs)) AT TIME ZONE ''UTC'') AS month_utc
             FROM generate_series(0, 12) AS gs
           ) months
           ORDER BY month_utc',
          v_table
        )
      LOOP
        v_m_start := v_month_rec.month_utc;
        v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
        v_part_name := v_table || '_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
        EXECUTE format(
          'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I FOR VALUES FROM (%L) TO (%L)',
          v_part_name,
          v_part_tmp,
          v_m_start,
          v_m_end
        );
      END LOOP;

      -- Safety catch-all default partition so inserts NEVER fail
      EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I DEFAULT',
        v_default_name,
        v_part_tmp
      );

      -- Copy 100% of existing rows without deleting anything (trigger is not attached yet)
      EXECUTE format(
        'INSERT INTO public.%I (sampled_at, signal, value, quality)
         SELECT sampled_at, signal, value, quality FROM public.%I',
        v_part_tmp,
        v_table
      );

      EXECUTE format('SELECT COUNT(*) FROM public.%I', v_table) INTO v_src_count;
      EXECUTE format('SELECT COUNT(*) FROM public.%I', v_part_tmp) INTO v_dst_count;
      IF v_src_count <> v_dst_count THEN
        RAISE EXCEPTION 'Row count mismatch during % partitioning: src=% dst=%', v_table, v_src_count, v_dst_count;
      END IF;

      v_legacy_name := v_table || '_legacy_unpartitioned';
      IF to_regclass('public.' || v_legacy_name) IS NOT NULL THEN
        v_legacy_name := v_table || '_legacy_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSMS');
      END IF;

      IF to_regclass('public.' || v_idx_name) IS NOT NULL THEN
        EXECUTE format('ALTER INDEX public.%I RENAME TO %I', v_idx_name, v_legacy_name || '_signal_time');
      END IF;

      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = v_table || '_pkey'
          AND conrelid = ('public.' || v_table)::regclass
      ) THEN
        EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I', v_table, v_table || '_pkey', v_legacy_name || '_pkey');
      END IF;

      EXECUTE format('DROP TRIGGER IF EXISTS record_trip ON public.%I', v_table);
      EXECUTE format('ALTER TABLE public.%I RENAME TO %I', v_table, v_legacy_name);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_legacy_name);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_legacy_name);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_legacy_name);
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_legacy_name);
      END IF;
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_legacy_name);
      END IF;

      EXECUTE format('ALTER TABLE public.%I RENAME TO %I', v_part_tmp, v_table);
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = v_part_tmp || '_pkey'
          AND conrelid = ('public.' || v_table)::regclass
      ) THEN
        EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I', v_table, v_part_tmp || '_pkey', v_table || '_pkey');
      END IF;

    ELSIF v_relkind = 'p' THEN
      EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I DEFAULT',
        v_default_name,
        v_table
      );

      FOR v_i IN 0..12 LOOP
        v_m_start := ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => v_i)) AT TIME ZONE 'UTC');
        v_m_end := ((v_m_start AT TIME ZONE 'UTC') + INTERVAL '1 month') AT TIME ZONE 'UTC';
        v_part_name := v_table || '_y' || to_char(v_m_start AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(v_m_start AT TIME ZONE 'UTC', 'MM');
        IF to_regclass('public.' || v_part_name) IS NULL THEN
          EXECUTE format(
            'SELECT EXISTS (SELECT 1 FROM public.%I WHERE sampled_at >= %L AND sampled_at < %L LIMIT 1)',
            v_default_name,
            v_m_start,
            v_m_end
          ) INTO v_has_overlap;
          IF NOT v_has_overlap THEN
            EXECUTE format(
              'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.%I FOR VALUES FROM (%L) TO (%L)',
              v_part_name,
              v_table,
              v_m_start,
              v_m_end
            );
          END IF;
        END IF;
      END LOOP;
    END IF;

    -- Ensure index on partitioned parent (propagates to all child partitions)
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I(signal, sampled_at DESC)',
      v_idx_name,
      v_table
    );

    -- Re-apply RLS & least-privilege grants on partitioned parent & all children
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_table);

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_table);
    END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_table);
    END IF;

    FOR v_child IN
      SELECT c.relname AS child_name
      FROM pg_inherits i
      JOIN pg_class c ON c.oid = i.inhrelid
      JOIN pg_class p ON p.oid = i.inhparent
      JOIN pg_namespace n ON n.oid = p.relnamespace
      WHERE n.nspname = 'public'
        AND p.relname = v_table
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_child.child_name);
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_child.child_name);
      END IF;
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_child.child_name);
      END IF;
      IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO service_role', v_child.child_name);
      END IF;
    END LOOP;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO service_role', v_table);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_policy_name, v_table);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I TO service_role USING (true) WITH CHECK (true)',
        v_policy_name,
        v_table
      );
    END IF;

    -- Re-attach trip transition trigger on partitioned parent (propagates to all partitions)
    IF to_regclass('public.process_trip_events') IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS record_trip ON public.%I', v_table);
      EXECUTE format(
        'CREATE TRIGGER record_trip AFTER INSERT ON public.%I FOR EACH ROW
          WHEN (right(NEW.signal,5)=''_trip'' AND NEW.quality=''good'' AND jsonb_typeof(NEW.value)=''boolean'')
          EXECUTE FUNCTION public.record_trip_transition(%L)',
        v_table,
        v_scope
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
