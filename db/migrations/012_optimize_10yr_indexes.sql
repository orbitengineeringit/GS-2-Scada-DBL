-- DBL Gandhisagar WebSCADA - 10-Year BRIN Index Optimization
-- Migration: 012_optimize_10yr_indexes.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent migration adding lightweight BRIN indexes on time-series timestamp
-- columns for fast multi-year range scans & partition min/max pruning without
-- modifying, truncating, or deleting any historical data.

BEGIN;

DO $$
DECLARE
  v_scope TEXT;
  v_table TEXT;
  v_idx TEXT;
BEGIN
  FOREACH v_scope IN ARRAY ARRAY[
    'intake', 'wtp',
    'ips01', 'ips03', 'ips04', 'ips06', 'ips071',
    'ips08', 'ips12', 'ips17', 'ips18', 'ips20'
  ]
  LOOP
    v_table := v_scope || '_observations';
    v_idx := v_scope || '_sampled_at_brin';
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I USING brin (sampled_at)',
        v_idx,
        v_table
      );
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF to_regclass('public.telemetry_minute') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_telemetry_minute_bucket_brin
      ON public.telemetry_minute USING brin (bucket_at);
  END IF;

  IF to_regclass('public.telemetry_hour') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_telemetry_hour_bucket_brin
      ON public.telemetry_hour USING brin (bucket_at);
  END IF;
END $$;

COMMIT;
