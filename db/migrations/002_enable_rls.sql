-- DBL Gandhisagar WebSCADA - Database Security Hardening
-- Migration: 002_enable_rls.sql
-- Enables PostgreSQL Row-Level Security (RLS) on all 8 SCADA tables
-- Blocks ALL direct PostgREST / Supabase Data API access for anon AND authenticated roles.
-- Only backend service_role / DB pool role may query or write SCADA tables.

-- 1. Enable and Force Row Level Security (RLS) on all 8 tables
ALTER TABLE ohts ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_minute ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_hour ENABLE ROW LEVEL SECURITY;
ALTER TABLE alarm_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE alarm_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingest_health ENABLE ROW LEVEL SECURITY;

ALTER TABLE ohts FORCE ROW LEVEL SECURITY;
ALTER TABLE telemetry_minute FORCE ROW LEVEL SECURITY;
ALTER TABLE telemetry_hour FORCE ROW LEVEL SECURITY;
ALTER TABLE alarm_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE alarm_events FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
ALTER TABLE export_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE ingest_health FORCE ROW LEVEL SECURITY;

-- 2. Revoke all permissions from PUBLIC and Supabase client-facing roles (anon, authenticated)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
    END IF;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated;
    END IF;
END $$;

-- 3. Remove any direct client-role read policies (browser must use authenticated backend API only)
DROP POLICY IF EXISTS authenticated_read_ohts ON ohts;
DROP POLICY IF EXISTS authenticated_read_telemetry_minute ON telemetry_minute;
DROP POLICY IF EXISTS authenticated_read_telemetry_hour ON telemetry_hour;
DROP POLICY IF EXISTS authenticated_read_alarm_rules ON alarm_rules;
DROP POLICY IF EXISTS authenticated_read_alarm_events ON alarm_events;
DROP POLICY IF EXISTS authenticated_read_audit_log ON audit_log;
DROP POLICY IF EXISTS authenticated_read_export_jobs ON export_jobs;
DROP POLICY IF EXISTS authenticated_read_ingest_health ON ingest_health;

DROP POLICY IF EXISTS anon_read_ohts ON ohts;
DROP POLICY IF EXISTS anon_read_telemetry_minute ON telemetry_minute;
DROP POLICY IF EXISTS anon_read_telemetry_hour ON telemetry_hour;
DROP POLICY IF EXISTS anon_read_alarm_rules ON alarm_rules;
DROP POLICY IF EXISTS anon_read_alarm_events ON alarm_events;
DROP POLICY IF EXISTS anon_read_audit_log ON audit_log;
DROP POLICY IF EXISTS anon_read_export_jobs ON export_jobs;
DROP POLICY IF EXISTS anon_read_ingest_health ON ingest_health;

-- 4. Grant backend service_role access and RLS policies (when running on Supabase)
-- With zero permissive policies for anon/authenticated, RLS default-denies all direct browser queries.
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
        GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

        DROP POLICY IF EXISTS service_role_all_ohts ON ohts;
        DROP POLICY IF EXISTS service_role_all_telemetry_minute ON telemetry_minute;
        DROP POLICY IF EXISTS service_role_all_telemetry_hour ON telemetry_hour;
        DROP POLICY IF EXISTS service_role_all_alarm_rules ON alarm_rules;
        DROP POLICY IF EXISTS service_role_all_alarm_events ON alarm_events;
        DROP POLICY IF EXISTS service_role_all_audit_log ON audit_log;
        DROP POLICY IF EXISTS service_role_all_export_jobs ON export_jobs;
        DROP POLICY IF EXISTS service_role_all_ingest_health ON ingest_health;

        CREATE POLICY service_role_all_ohts ON ohts FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_telemetry_minute ON telemetry_minute FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_telemetry_hour ON telemetry_hour FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_alarm_rules ON alarm_rules FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_alarm_events ON alarm_events FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_audit_log ON audit_log FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_export_jobs ON export_jobs FOR ALL TO service_role USING (true) WITH CHECK (true);
        CREATE POLICY service_role_all_ingest_health ON ingest_health FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 5. Audit Log Immutability Protection (IEC 62443 / FDA 21 CFR Part 11 Append-Only Compliance)
-- Disallow modifications and deletions to existing regulatory audit records
CREATE OR REPLACE RULE no_update_audit_log AS ON UPDATE TO audit_log DO INSTEAD NOTHING;
CREATE OR REPLACE RULE no_delete_audit_log AS ON DELETE TO audit_log DO INSTEAD NOTHING;
REVOKE TRUNCATE ON TABLE audit_log FROM PUBLIC;
