-- DBL Gandhisagar WebSCADA - Durable Session Store & RLS Hardening
-- Migration: 003_scada_sessions.sql
-- Stores only SHA-256 session hashes (never raw session tokens) so active operator
-- sessions survive API restarts without compromising bearer-token security.

CREATE TABLE IF NOT EXISTS scada_sessions (
    session_hash VARCHAR(64) PRIMARY KEY,
    username VARCHAR(128) NOT NULL,
    role VARCHAR(32) NOT NULL,
    display_name VARCHAR(128) NOT NULL,
    ip_address VARCHAR(64) NOT NULL,
    user_agent_hash VARCHAR(64) NOT NULL,
    created_at_ms BIGINT NOT NULL,
    last_accessed_at_ms BIGINT NOT NULL,
    expires_at_ms BIGINT NOT NULL,
    csrf_token VARCHAR(128) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scada_sessions_expires ON scada_sessions(expires_at_ms);

ALTER TABLE scada_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE scada_sessions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE scada_sessions FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE scada_sessions FROM anon;
    END IF;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE scada_sessions FROM authenticated;
    END IF;

    DROP POLICY IF EXISTS authenticated_read_scada_sessions ON scada_sessions;
    DROP POLICY IF EXISTS anon_read_scada_sessions ON scada_sessions;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE scada_sessions TO service_role;
        DROP POLICY IF EXISTS service_role_all_scada_sessions ON scada_sessions;
        CREATE POLICY service_role_all_scada_sessions ON scada_sessions
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;
