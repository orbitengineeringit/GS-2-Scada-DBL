#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup & retention purge for DBL Gandhisagar WebSCADA
BACKUP_DIR="/var/backups/dbl-scada"
RETENTION_DAYS=14
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/scada_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

# Dump SCADA schema & data from self-hosted Supabase Postgres container
docker exec supabase-db pg_dump -U postgres -d postgres \
  --table=ohts \
  --table=telemetry_minute \
  --table=telemetry_hour \
  --table=alarm_rules \
  --table=alarm_events \
  --table=audit_log \
  --table=export_jobs \
  --table=ingest_health \
  | gzip -9 > "${OUT_FILE}"

chmod 600 "${OUT_FILE}"

# Enforce retention limits per PRD / .env policy (30d minute, 12m hour)
docker exec supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "
  DELETE FROM telemetry_minute WHERE bucket_at < NOW() - INTERVAL '30 days';
  DELETE FROM telemetry_hour WHERE bucket_at < NOW() - INTERVAL '12 months';
"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name "scada_*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "[backup-scada-db] Completed ${OUT_FILE}"
