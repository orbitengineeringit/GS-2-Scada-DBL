-- DBL Gandhisagar WebSCADA - Automated & Manual Report Email System
-- Migration: 014_report_email.sql
-- Stores global auto-email toggle, schedule rules, and delivery audit logs.
-- Zero telemetry history is modified or auto-deleted by this migration.
-- Blocks ALL direct PostgREST / Supabase Data API access for anon AND authenticated roles.

CREATE TABLE IF NOT EXISTS report_email_settings (
    id integer PRIMARY KEY CHECK (id = 1),
    auto_enabled boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO report_email_settings (id, auto_enabled, updated_at)
VALUES (1, false, now())
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS report_email_schedules (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    enabled boolean NOT NULL DEFAULT true,
    recipients text[] NOT NULL CHECK (cardinality(recipients) BETWEEN 1 AND 50),
    modules text[] NOT NULL CHECK (
        cardinality(modules) BETWEEN 1 AND 4
        AND modules <@ ARRAY['intake', 'wtp', 'ips', 'oht']::text[]
    ),
    oht_ids text[] NULL,
    ips_ids text[] NULL,
    window_preset text NOT NULL CHECK (window_preset IN ('24h', '7d', '30d', 'peak_hours')),
    peak_hour_start integer NULL CHECK (peak_hour_start IS NULL OR peak_hour_start BETWEEN 0 AND 23),
    peak_hour_end integer NULL CHECK (peak_hour_end IS NULL OR peak_hour_end BETWEEN 0 AND 23),
    cadence text NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
    send_time_ist text NOT NULL CHECK (send_time_ist ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
    send_day_of_week integer NOT NULL DEFAULT 1 CHECK (send_day_of_week BETWEEN 0 AND 6),
    send_day_of_month integer NOT NULL DEFAULT 1 CHECK (send_day_of_month BETWEEN 1 AND 28),
    format text NOT NULL DEFAULT 'xlsx' CHECK (format IN ('xlsx', 'csv', 'both')),
    last_sent_at timestamptz NULL,
    last_status text NULL CHECK (
        last_status IS NULL OR last_status IN (
            'sent',
            'failed',
            'queued',
            'sending',
            'skipped_empty',
            'skipped_disabled',
            'too_large'
        )
    ),
    last_error text NULL,
    next_run_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_report_email_peak_hours CHECK (
        window_preset <> 'peak_hours'
        OR (
            peak_hour_start IS NOT NULL
            AND peak_hour_end IS NOT NULL
            AND peak_hour_start <> peak_hour_end
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_report_email_schedules_due
    ON report_email_schedules (enabled, next_run_at);

CREATE TABLE IF NOT EXISTS report_email_deliveries (
    id uuid PRIMARY KEY,
    schedule_id uuid NULL REFERENCES report_email_schedules(id) ON DELETE SET NULL,
    schedule_name text NOT NULL,
    trigger_type text NOT NULL CHECK (trigger_type IN ('auto', 'manual', 'test')),
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL,
    modules text[] NOT NULL,
    window_preset text NOT NULL CHECK (window_preset IN ('24h', '7d', '30d', 'peak_hours')),
    format text NOT NULL CHECK (format IN ('xlsx', 'csv', 'both')),
    recipient_count integer NOT NULL CHECK (recipient_count >= 0),
    recipients_masked text[] NOT NULL,
    attachment_bytes integer NOT NULL DEFAULT 0 CHECK (attachment_bytes >= 0),
    status text NOT NULL CHECK (
        status IN (
            'queued',
            'sending',
            'sent',
            'failed',
            'skipped_empty',
            'skipped_disabled',
            'too_large'
        )
    ),
    error_message text NULL,
    smtp_message_id text NULL,
    sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_email_deliveries_sent_at
    ON report_email_deliveries (sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_report_email_deliveries_schedule
    ON report_email_deliveries (schedule_id, sent_at DESC);

ALTER TABLE report_email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_email_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE report_email_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_email_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE report_email_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_email_deliveries FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE report_email_settings FROM PUBLIC;
REVOKE ALL ON TABLE report_email_schedules FROM PUBLIC;
REVOKE ALL ON TABLE report_email_deliveries FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE report_email_settings FROM anon;
        REVOKE ALL ON TABLE report_email_schedules FROM anon;
        REVOKE ALL ON TABLE report_email_deliveries FROM anon;
    END IF;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE report_email_settings FROM authenticated;
        REVOKE ALL ON TABLE report_email_schedules FROM authenticated;
        REVOKE ALL ON TABLE report_email_deliveries FROM authenticated;
    END IF;

    DROP POLICY IF EXISTS authenticated_read_report_email_settings ON report_email_settings;
    DROP POLICY IF EXISTS anon_read_report_email_settings ON report_email_settings;
    DROP POLICY IF EXISTS authenticated_read_report_email_schedules ON report_email_schedules;
    DROP POLICY IF EXISTS anon_read_report_email_schedules ON report_email_schedules;
    DROP POLICY IF EXISTS authenticated_read_report_email_deliveries ON report_email_deliveries;
    DROP POLICY IF EXISTS anon_read_report_email_deliveries ON report_email_deliveries;

    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE report_email_settings TO service_role;
        GRANT ALL ON TABLE report_email_schedules TO service_role;
        GRANT ALL ON TABLE report_email_deliveries TO service_role;

        DROP POLICY IF EXISTS service_role_all_report_email_settings ON report_email_settings;
        CREATE POLICY service_role_all_report_email_settings ON report_email_settings
            FOR ALL TO service_role USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS service_role_all_report_email_schedules ON report_email_schedules;
        CREATE POLICY service_role_all_report_email_schedules ON report_email_schedules
            FOR ALL TO service_role USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS service_role_all_report_email_deliveries ON report_email_deliveries;
        CREATE POLICY service_role_all_report_email_deliveries ON report_email_deliveries
            FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
END $$;
