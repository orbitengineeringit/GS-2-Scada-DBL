-- DBL Gandhisagar WebSCADA - Database Schema Migration
-- Migration: 001_initial_schema.sql
-- Compatible with Supabase PostgreSQL and standard PostgreSQL 15+

CREATE TABLE IF NOT EXISTS ohts (
    id VARCHAR(16) PRIMARY KEY,
    name VARCHAR(64) NOT NULL,
    site_label VARCHAR(128) NOT NULL,
    zone VARCHAR(64) NOT NULL DEFAULT 'Neemuch Sector',
    capacity_kl NUMERIC(10, 2) NULL,
    staged_height_meters NUMERIC(6, 2) NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telemetry_minute (
    oht_id VARCHAR(16) NOT NULL REFERENCES ohts(id) ON DELETE CASCADE,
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
);

CREATE INDEX IF NOT EXISTS idx_telemetry_minute_bucket ON telemetry_minute(bucket_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_minute_oht_bucket ON telemetry_minute(oht_id, bucket_at DESC);

CREATE TABLE IF NOT EXISTS telemetry_hour (
    oht_id VARCHAR(16) NOT NULL REFERENCES ohts(id) ON DELETE CASCADE,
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
);

CREATE INDEX IF NOT EXISTS idx_telemetry_hour_bucket ON telemetry_hour(bucket_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_hour_oht_bucket ON telemetry_hour(oht_id, bucket_at DESC);

CREATE TABLE IF NOT EXISTS alarm_rules (
    id VARCHAR(64) PRIMARY KEY,
    oht_id VARCHAR(16) NULL REFERENCES ohts(id) ON DELETE CASCADE,
    metric VARCHAR(32) NOT NULL,
    comparator VARCHAR(16) NOT NULL,
    threshold NUMERIC(10, 2) NULL,
    hysteresis NUMERIC(6, 2) NOT NULL DEFAULT 0.0,
    dwell_seconds INT NOT NULL DEFAULT 5,
    severity VARCHAR(16) NOT NULL,
    message_template VARCHAR(255) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alarm_events (
    id VARCHAR(64) PRIMARY KEY,
    oht_id VARCHAR(16) NOT NULL REFERENCES ohts(id) ON DELETE CASCADE,
    rule_id VARCHAR(64) NOT NULL,
    severity VARCHAR(16) NOT NULL,
    state VARCHAR(32) NOT NULL DEFAULT 'ACTIVE_UNACK',
    message VARCHAR(255) NOT NULL,
    metric VARCHAR(32) NOT NULL,
    measured_value NUMERIC(10, 2) NULL,
    unit VARCHAR(16) NOT NULL,
    source VARCHAR(64) NOT NULL DEFAULT 'RTU-Telemetry',
    raised_at TIMESTAMPTZ NOT NULL,
    cleared_at TIMESTAMPTZ NULL,
    acknowledged_at TIMESTAMPTZ NULL,
    acknowledged_by VARCHAR(64) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alarm_events_oht_state ON alarm_events(oht_id, state);
CREATE INDEX IF NOT EXISTS idx_alarm_events_raised_at ON alarm_events(raised_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
    id VARCHAR(64) PRIMARY KEY,
    actor VARCHAR(64) NOT NULL,
    session_id VARCHAR(64) NULL,
    action VARCHAR(64) NOT NULL,
    context_json JSONB NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS export_jobs (
    id VARCHAR(64) PRIMARY KEY,
    owner_username VARCHAR(64) NULL,
    filter_digest VARCHAR(128) NOT NULL,
    format VARCHAR(16) NOT NULL DEFAULT 'xlsx',
    status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    row_count INT NULL,
    processed_rows INT NOT NULL DEFAULT 0,
    progress_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.0,
    file_path VARCHAR(255) NULL,
    download_url VARCHAR(255) NULL,
    error_message TEXT NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ NULL,
    expires_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_export_jobs_requested ON export_jobs(requested_at DESC);

CREATE TABLE IF NOT EXISTS ingest_health (
    id VARCHAR(32) PRIMARY KEY DEFAULT 'primary',
    last_mqtt_received_at TIMESTAMPTZ NULL,
    last_db_write_at TIMESTAMPTZ NULL,
    db_status VARCHAR(32) NOT NULL DEFAULT 'HEALTHY',
    message_count BIGINT NOT NULL DEFAULT 0,
    error_count BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
