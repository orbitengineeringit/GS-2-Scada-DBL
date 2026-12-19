-- DBL Gandhisagar WebSCADA - Prevent Cascading History Loss on ohts(id)
-- Migration: 013_restrict_oht_fk.sql
-- Compatible with PostgreSQL 15+ / 17+ and Supabase PostgreSQL.
-- Idempotent migration converting every top-level ON DELETE CASCADE foreign key
-- referencing public.ohts(id) (including partitioned telemetry_minute / telemetry_hour,
-- alarm_rules, alarm_events, and any legacy unpartitioned tables) to ON DELETE RESTRICT
-- so accidental deletion of an OHT row can never wipe historical telemetry or alarms.
-- Zero rows are modified or deleted.

BEGIN;

DO $$
DECLARE
    v_fk RECORD;
    v_src_cols TEXT;
    v_ref_cols TEXT;
    v_match_clause TEXT;
    v_on_update_clause TEXT;
    v_defer_clause TEXT;
    v_converted INT := 0;
BEGIN
    IF to_regclass('public.ohts') IS NULL THEN
        RAISE NOTICE '[013_restrict_oht_fk] public.ohts does not exist; skipping.';
        RETURN;
    END IF;

    -- Restrict strictly to top-level FKs (conparentid = 0) so partitioned parents
    -- propagate the DROP/ADD CONSTRAINT cleanly to all child partitions.
    FOR v_fk IN
        SELECT
            c.oid,
            c.conname,
            c.conrelid,
            c.confrelid,
            c.conkey,
            c.confkey,
            c.confupdtype,
            c.confmatchtype,
            c.condeferrable,
            c.condeferred,
            n.nspname AS schema_name,
            rel.relname AS table_name
        FROM pg_constraint c
        JOIN pg_class rel ON rel.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = rel.relnamespace
        WHERE c.contype = 'f'
          AND c.confrelid = 'public.ohts'::regclass
          AND c.confdeltype = 'c'
          AND c.conparentid = 0
          AND n.nspname = 'public'
        ORDER BY rel.relname, c.conname
    LOOP
        SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord)
        INTO v_src_cols
        FROM unnest(v_fk.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = v_fk.conrelid AND a.attnum = k.attnum;

        SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord)
        INTO v_ref_cols
        FROM unnest(v_fk.confkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = v_fk.confrelid AND a.attnum = k.attnum;

        v_match_clause := CASE v_fk.confmatchtype
            WHEN 'f' THEN ' MATCH FULL'
            ELSE ''
        END;

        v_on_update_clause := CASE v_fk.confupdtype
            WHEN 'c' THEN ' ON UPDATE CASCADE'
            WHEN 'r' THEN ' ON UPDATE RESTRICT'
            WHEN 'n' THEN ' ON UPDATE SET NULL'
            WHEN 'd' THEN ' ON UPDATE SET DEFAULT'
            ELSE ''
        END;

        v_defer_clause := CASE
            WHEN v_fk.condeferrable AND v_fk.condeferred THEN ' DEFERRABLE INITIALLY DEFERRED'
            WHEN v_fk.condeferrable THEN ' DEFERRABLE INITIALLY IMMEDIATE'
            ELSE ''
        END;

        EXECUTE format(
            'ALTER TABLE %I.%I DROP CONSTRAINT %I',
            v_fk.schema_name,
            v_fk.table_name,
            v_fk.conname
        );

        -- Note: NOT VALID is unsupported on partitioned tables in PostgreSQL 15/17.
        -- Existing rows are already guaranteed valid by the prior CASCADE FK.
        EXECUTE format(
            'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES public.ohts(%s)%s%s ON DELETE RESTRICT%s',
            v_fk.schema_name,
            v_fk.table_name,
            v_fk.conname,
            v_src_cols,
            v_ref_cols,
            v_match_clause,
            v_on_update_clause,
            v_defer_clause
        );

        v_converted := v_converted + 1;
        RAISE NOTICE '[013_restrict_oht_fk] Converted %.%.% from ON DELETE CASCADE to ON DELETE RESTRICT.',
            v_fk.schema_name, v_fk.table_name, v_fk.conname;
    END LOOP;

    IF v_converted = 0 THEN
        RAISE NOTICE '[013_restrict_oht_fk] No ON DELETE CASCADE FKs referencing public.ohts found (already RESTRICT).';
    END IF;
END $$;

COMMIT;
