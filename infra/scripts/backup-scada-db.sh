#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Single-KVM PostgreSQL Backup Script (pgBackRest + pg_dump -Fc fallback)
# Policy:
#   - ZERO auto-delete of live DB rows (never DELETE FROM telemetry_* / alarm / audit)
#   - zstd compression, pgBackRest retention (full=2, diff=7), WAL expiry for
#     superseded archive files ONLY
#   - Full pg_dump -Fc runs weekly on Sundays (or FORCE_PG_DUMP=true / no dump yet);
#     schema .sql.zst snapshot runs daily to avoid duplicate daily KVM dumps
#   - 80% disk watermark circuit breaker prevents filling the local KVM disk
#   - Zero external cloud buckets (no S3/R2/B2) and zero Slack/Email alerts
# =============================================================================

SCADAS_BASE="${SCADAS_BASE_DIR:-/srv/scadas}"
BACKUP_BASE="${BACKUP_BASE_DIR:-/var/backups/scada}"
DISK_WATERMARK_PCT="${DISK_WATERMARK_PCT:-80}"
DUMP_RETENTION_DAYS="${DUMP_RETENTION_DAYS:-7}"
FORCE_PG_DUMP="${FORCE_PG_DUMP:-false}"
LOG_FILE="${BACKUP_LOG_FILE:-/var/log/scada-backup.log}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DAY_OF_WEEK="$(date -u +%u)" # 7 = Sunday

mkdir -p "${BACKUP_BASE}" "$(dirname "${LOG_FILE}")"
chmod 700 "${BACKUP_BASE}"

log() {
  local msg="[$(date -u +%Y-%m-%dT%H:%M:%SZ)] [backup-scada-db] $*"
  echo "${msg}" | tee -a "${LOG_FILE}"
}

disk_usage_pct() {
  local target_path="$1"
  df -P "${target_path}" | awk 'NR==2 { gsub(/%/, "", $5); print $5 }'
}

# Read key=value safely from .env without executing arbitrary shell code
read_env_var() {
  local env_file="$1"
  local key="$2"
  local default_val="$3"
  if [ -f "${env_file}" ]; then
    local val
    val="$(grep -E "^${key}=" "${env_file}" | tail -n 1 | cut -d '=' -f 2- | tr -d '\r' || true)"
    if [ -n "${val}" ]; then
      echo "${val}"
      return 0
    fi
  fi
  echo "${default_val}"
}

CURRENT_DUMP_TMP=""
CURRENT_SCHEMA_TMP=""

cleanup_tmp() {
  if [ -n "${CURRENT_DUMP_TMP}" ] && [ -e "${CURRENT_DUMP_TMP}" ]; then
    rm -f "${CURRENT_DUMP_TMP}"
    CURRENT_DUMP_TMP=""
  fi
  if [ -n "${CURRENT_SCHEMA_TMP}" ] && [ -e "${CURRENT_SCHEMA_TMP}" ]; then
    rm -f "${CURRENT_SCHEMA_TMP}"
    CURRENT_SCHEMA_TMP=""
  fi
}
trap cleanup_tmp EXIT

prune_old_dumps_only() {
  local dir="$1"
  [ -d "${dir}" ] || return 0
  # Keep at least the newest dump file and newest schema snapshot; prune older artifacts
  local newest_dump
  newest_dump="$(ls -1t "${dir}"/scada_*.dump 2>/dev/null | head -n 1 || true)"
  find "${dir}" -maxdepth 1 -type f -name "scada_*.dump" -mtime +"${DUMP_RETENTION_DAYS}" | while IFS= read -r f; do
    if [ -n "${f}" ] && [ "${f}" != "${newest_dump}" ]; then
      rm -f "${f}"
    fi
  done
  local newest_schema_zst
  newest_schema_zst="$(ls -1t "${dir}"/schema_*.sql.zst 2>/dev/null | head -n 1 || true)"
  find "${dir}" -maxdepth 1 -type f -name "schema_*.sql.zst" -mtime +"${DUMP_RETENTION_DAYS}" | while IFS= read -r f; do
    if [ -n "${f}" ] && [ "${f}" != "${newest_schema_zst}" ]; then
      rm -f "${f}"
    fi
  done
  local newest_schema_gz
  newest_schema_gz="$(ls -1t "${dir}"/schema_*.sql.gz 2>/dev/null | head -n 1 || true)"
  find "${dir}" -maxdepth 1 -type f -name "schema_*.sql.gz" -mtime +"${DUMP_RETENTION_DAYS}" | while IFS= read -r f; do
    if [ -n "${f}" ] && [ "${f}" != "${newest_schema_gz}" ]; then
      rm -f "${f}"
    fi
  done
}

check_disk_circuit_breaker() {
  local path_to_check="$1"
  local pct
  pct="$(disk_usage_pct "${path_to_check}")"
  if [ "${pct}" -ge "${DISK_WATERMARK_PCT}" ]; then
    log "CRITICAL: Disk usage on ${path_to_check} is ${pct}% (>= ${DISK_WATERMARK_PCT}% watermark). Aborting new backup writes — immediate operator attention required (zero live DB rows deleted)."
    return 1
  fi
  return 0
}

check_pod_tls_config() {
  local slug="$1"
  local pod_dir="$2"
  local app_env="${pod_dir}/app.env"
  [ -f "${app_env}" ] || return 0

  local ssl_ca
  ssl_ca="$(read_env_var "${app_env}" "DATABASE_SSL_CA" "")"
  if [ -z "${ssl_ca}" ]; then
    log "WARNING ${slug}: DATABASE_SSL_CA is not set in ${app_env}."
  else
    local host_ca="${pod_dir}/certs/$(basename "${ssl_ca}")"
    if [ ! -r "${host_ca}" ]; then
      log "WARNING ${slug}: Configured DATABASE_SSL_CA (${ssl_ca}) missing at ${host_ca}."
    fi
  fi
  if grep -Eq '^DATABASE_URL=.*sslmode=' "${app_env}"; then
    log "WARNING ${slug}: DATABASE_URL in ${app_env} contains forbidden sslmode override."
  fi
}

log_table_counts() {
  local slug="$1"
  local db_container="$2"
  local pg_user="$3"
  local pg_db="$4"
  local phase="$5"
  local counts
  counts="$(docker exec -i -u postgres "${db_container}" psql \
    -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL' 2>/dev/null | grep -E 'ohts=' | tail -n 1 || echo "ERROR"
CREATE TEMP TABLE _bk_counts (tbl TEXT, cnt BIGINT);
DO $$
DECLARE
  t TEXT;
  c BIGINT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ohts', 'telemetry_minute', 'process_minute_snapshots', 'process_state_events',
    'intake_observations', 'wtp_observations',
    'ips01_observations', 'ips03_observations', 'ips04_observations', 'ips06_observations',
    'ips071_observations', 'ips08_observations', 'ips12_observations', 'ips17_observations',
    'ips18_observations', 'ips20_observations', 'process_trip_events'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      INSERT INTO _bk_counts VALUES (t, -1);
    ELSIF t = 'ohts' THEN
      -- Exact count for tiny asset registry table (reltuples can read 0 before ANALYZE)
      SELECT COUNT(*)::bigint INTO c FROM public.ohts;
      INSERT INTO _bk_counts VALUES (t, c);
    ELSE
      -- Fast pg_class.reltuples / pg_stat_user_tables.n_live_tup estimate across leaf partitions
      SELECT COALESCE(SUM(
        GREATEST(
          COALESCE(NULLIF(s.n_live_tup, 0), GREATEST(c.reltuples::bigint, 0)),
          0
        )
      ), 0)::bigint
      INTO c
      FROM pg_partition_tree(to_regclass('public.' || t)) pt
      JOIN pg_class c ON c.oid = pt.relid
      LEFT JOIN pg_stat_user_tables s ON s.relid = pt.relid
      WHERE pt.isleaf;
      INSERT INTO _bk_counts VALUES (t, c);
    END IF;
  END LOOP;
END $$;
SELECT
  'ohts=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'ohts') ||
  ' telemetry_minute=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'telemetry_minute') ||
  ' compact_snaps=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'process_minute_snapshots') ||
  ' state_events=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'process_state_events') ||
  ' intake=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'intake_observations') ||
  ' wtp=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'wtp_observations') ||
  ' ips_total=' || (SELECT COALESCE(SUM(GREATEST(cnt, 0)), 0) FROM _bk_counts WHERE tbl LIKE 'ips%_observations') ||
  ' process_trip_events=' || (SELECT cnt FROM _bk_counts WHERE tbl = 'process_trip_events');
SQL
)"
  log "INFO ${slug} (${phase}, zero-auto-delete, ohts=exact, est=reltuples/n_live_tup): ${counts}"
}

check_wal_and_archiver() {
  local slug="$1"
  local db_container="$2"
  local pg_user="$3"
  local pg_db="$4"
  local wal_warn_bytes="${WAL_WARN_BYTES:-1073741824}" # 1 GiB
  local stats
  stats="$(docker exec -i -u postgres "${db_container}" psql \
    -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL' 2>/dev/null | grep -E '\|' | tail -n 1 || true
SELECT
  COALESCE(failed_count, 0),
  COALESCE(archived_count, 0),
  COALESCE(last_failed_wal, ''),
  COALESCE(last_failed_time::text, ''),
  COALESCE((SELECT SUM(size)::bigint FROM pg_ls_waldir()), 0)
FROM pg_stat_archiver;
SQL
)"
  if [ -z "${stats}" ]; then
    log "WARNING ${slug}: Unable to inspect pg_stat_archiver / pg_ls_waldir()."
    return 0
  fi
  local failed_count archived_count last_failed_wal last_failed_time wal_bytes
  IFS='|' read -r failed_count archived_count last_failed_wal last_failed_time wal_bytes <<< "${stats}"
  if [ "${failed_count:-0}" -gt 0 ] 2>/dev/null; then
    log "WARNING ${slug}: pg_stat_archiver.failed_count=${failed_count} (archived=${archived_count}, last_failed_wal=${last_failed_wal:-none}, last_failed_time=${last_failed_time:-none})!"
  fi
  if [ "${wal_bytes:-0}" -gt "${wal_warn_bytes}" ] 2>/dev/null; then
    local wal_mb=$((wal_bytes / 1048576))
    log "WARNING ${slug}: pg_wal size is ${wal_mb} MiB (${wal_bytes} bytes > ${wal_warn_bytes} bytes threshold)!"
  fi
}

backup_pod() {
  local slug="$1"
  local db_container="$2"
  local pg_user="$3"
  local pg_db="$4"
  local pod_dir="${5:-}"
  local pod_backup_dir="${BACKUP_BASE}/${slug}"
  mkdir -p "${pod_backup_dir}"
  chmod 700 "${pod_backup_dir}"

  if ! docker ps --format '{{.Names}}' | grep -Fxq "${db_container}"; then
    log "SKIP ${slug}: container '${db_container}' is not running."
    return 0
  fi

  if [ -n "${pod_dir}" ]; then
    check_pod_tls_config "${slug}" "${pod_dir}"
  fi
  log_table_counts "${slug}" "${db_container}" "${pg_user}" "${pg_db}" "pre-backup"

  # Prune superseded local dump artifacts first (never touches live DB tables)
  prune_old_dumps_only "${pod_backup_dir}"

  # Expire superseded pgBackRest backups/WAL archives ONLY (retains full=2, diff=7)
  local has_pgbackrest="false"
  if docker exec "${db_container}" sh -c 'command -v pgbackrest >/dev/null 2>&1'; then
    has_pgbackrest="true"
    docker exec -u postgres "${db_container}" pgbackrest --stanza=scada expire || \
      log "WARNING ${slug}: pgbackrest expire returned non-zero (continuing to watermark check)."
  fi

  # Enforce 80% disk watermark circuit breaker BEFORE writing any backup bytes
  if ! check_disk_circuit_breaker "${BACKUP_BASE}"; then
    log "CRITICAL ${slug}: Skipping backup run because ${BACKUP_BASE} reached >= ${DISK_WATERMARK_PCT}% disk usage."
    return 1
  fi
  if [ -n "${pod_dir}" ] && [ -d "${pod_dir}" ]; then
    if ! check_disk_circuit_breaker "${pod_dir}"; then
      log "CRITICAL ${slug}: Skipping backup run because ${pod_dir} reached >= ${DISK_WATERMARK_PCT}% disk usage."
      return 1
    fi
  fi

  # 1. pgBackRest backup (Full on Sunday or if no full exists yet; otherwise Differential)
  if [ "${has_pgbackrest}" = "true" ]; then
    local backup_type="diff"
    if [ "${DAY_OF_WEEK}" = "7" ]; then
      backup_type="full"
    else
      if ! docker exec -u postgres "${db_container}" pgbackrest --stanza=scada info 2>/dev/null | grep -Eq 'full backup:'; then
        backup_type="full"
      fi
    fi

    log "INFO ${slug}: Running pgBackRest --type=${backup_type} (zstd) on ${db_container}..."
    docker exec -u postgres "${db_container}" pgbackrest --stanza=scada --type="${backup_type}" backup
    docker exec -u postgres "${db_container}" pgbackrest --stanza=scada expire
    if ! docker exec -u postgres "${db_container}" pgbackrest --stanza=scada info | grep -Eq 'status: ok'; then
      log "ERROR ${slug}: pgBackRest stanza verification failed after backup."
      return 1
    fi
  else
    log "INFO ${slug}: pgbackrest not present in ${db_container}; relying on pg_dump -Fc fallback."
  fi

  # Re-check 80% watermark before writing custom pg_dump fallback & schema/config bundle
  if ! check_disk_circuit_breaker "${BACKUP_BASE}"; then
    log "CRITICAL ${slug}: Aborting dump/schema backup writes because ${BACKUP_BASE} reached >= ${DISK_WATERMARK_PCT}% disk usage."
    return 1
  fi

  # 2. Atomic custom-format pg_dump (-Fc): weekly on Sundays, when FORCE_PG_DUMP=true,
  #    when no dump exists yet, or when pgBackRest is unavailable (avoids huge duplicate
  #    daily dumps alongside daily pgBackRest diffs on the same KVM disk).
  local existing_dump
  existing_dump="$(ls -1t "${pod_backup_dir}"/scada_*.dump 2>/dev/null | head -n 1 || true)"
  if [ "${DAY_OF_WEEK}" = "7" ] || [ "${FORCE_PG_DUMP}" = "true" ] || [ -z "${existing_dump}" ] || [ "${has_pgbackrest}" != "true" ]; then
    local dump_file="${pod_backup_dir}/scada_${slug}_${TIMESTAMP}.dump"
    local dump_tmp="${dump_file}.tmp"
    CURRENT_DUMP_TMP="${dump_tmp}"
    rm -f "${dump_tmp}"
    log "INFO ${slug}: Writing custom-format pg_dump -Fc to ${dump_file}..."
    if ! docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" -Fc -Z 6 > "${dump_tmp}" \
      || [ ! -s "${dump_tmp}" ] \
      || ! docker exec -i "${db_container}" pg_restore --list < "${dump_tmp}" >/dev/null; then
      rm -f "${dump_tmp}"
      CURRENT_DUMP_TMP=""
      log "ERROR ${slug}: Atomic pg_dump -Fc or pg_restore --list validation failed; removed partial dump."
      return 1
    fi
    chmod 600 "${dump_tmp}"
    mv -f "${dump_tmp}" "${dump_file}"
    CURRENT_DUMP_TMP=""
  else
    log "INFO ${slug}: Skipping daily pg_dump -Fc (runs weekly on Sundays, FORCE_PG_DUMP=true, or when missing; latest=$(basename "${existing_dump}"))."
  fi

  # 3. Atomic schema + non-secret config backup (zero DB rows deleted)
  local schema_file="${pod_backup_dir}/schema_${slug}_${TIMESTAMP}.sql.zst"
  local schema_tmp=""
  if command -v zstd >/dev/null 2>&1; then
    schema_tmp="${schema_file}.tmp"
    CURRENT_SCHEMA_TMP="${schema_tmp}"
    rm -f "${schema_tmp}"
    if ! docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" --schema-only | zstd -q -3 -o "${schema_tmp}" \
      || [ ! -s "${schema_tmp}" ]; then
      rm -f "${schema_tmp}"
      CURRENT_SCHEMA_TMP=""
      log "ERROR ${slug}: Schema backup (zstd) failed; removed partial snapshot."
      return 1
    fi
    chmod 600 "${schema_tmp}"
    mv -f "${schema_tmp}" "${schema_file}"
    CURRENT_SCHEMA_TMP=""
  else
    schema_file="${pod_backup_dir}/schema_${slug}_${TIMESTAMP}.sql.gz"
    schema_tmp="${schema_file}.tmp"
    CURRENT_SCHEMA_TMP="${schema_tmp}"
    rm -f "${schema_tmp}"
    if ! docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" --schema-only | gzip -9 > "${schema_tmp}" \
      || [ ! -s "${schema_tmp}" ]; then
      rm -f "${schema_tmp}"
      CURRENT_SCHEMA_TMP=""
      log "ERROR ${slug}: Schema backup (gzip) failed; removed partial snapshot."
      return 1
    fi
    chmod 600 "${schema_tmp}"
    mv -f "${schema_tmp}" "${schema_file}"
    CURRENT_SCHEMA_TMP=""
  fi

  if [ -n "${pod_dir}" ] && [ -d "${pod_dir}" ]; then
    mkdir -p "${pod_backup_dir}/config"
    chmod 700 "${pod_backup_dir}/config"
    [ -f "${pod_dir}/docker-compose.yml" ] && cp "${pod_dir}/docker-compose.yml" "${pod_backup_dir}/config/docker-compose.yml"
    for nconf in "${pod_dir}"/nginx-*.conf; do
      [ -e "${nconf}" ] && cp "${nconf}" "${pod_backup_dir}/config/"
    done
  fi

  check_wal_and_archiver "${slug}" "${db_container}" "${pg_user}" "${pg_db}"
  log_table_counts "${slug}" "${db_container}" "${pg_user}" "${pg_db}" "post-backup"
  log "PASS ${slug}: Backup completed cleanly (disk usage: $(disk_usage_pct "${BACKUP_BASE}")%)."
}

overall_rc=0
found_pod=0

if [ -d "${SCADAS_BASE}" ]; then
  for pod_dir in "${SCADAS_BASE}"/*; do
    [ -d "${pod_dir}" ] || continue
    slug="$(basename "${pod_dir}")"
    env_file="${pod_dir}/.env"
    [ -f "${pod_dir}/docker-compose.yml" ] || continue

    found_pod=1
    pg_user="$(read_env_var "${env_file}" "POSTGRES_USER" "scada")"
    pg_db="$(read_env_var "${env_file}" "POSTGRES_DB" "scada")"
    db_container="${slug}-db"

    if ! backup_pod "${slug}" "${db_container}" "${pg_user}" "${pg_db}" "${pod_dir}"; then
      overall_rc=1
    fi
  done
fi

# Legacy single-host fallback if no /srv/scadas/*/ pods are provisioned yet
if [ "${found_pod}" -eq 0 ] && docker ps --format '{{.Names}}' | grep -Fxq "supabase-db"; then
  log "INFO legacy: Backing up legacy supabase-db container (zero DB row deletion)."
  if ! backup_pod "legacy-dbl" "supabase-db" "postgres" "postgres" ""; then
    overall_rc=1
  fi
elif [ "${found_pod}" -eq 0 ]; then
  log "INFO: No active pods found under ${SCADAS_BASE}; nothing to back up."
fi

exit "${overall_rc}"
