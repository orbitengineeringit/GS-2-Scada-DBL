#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Single-KVM PostgreSQL Backup Script (pgBackRest + pg_dump -Fc fallback)
# Policy:
#   - ZERO auto-delete of live DB rows (never DELETE FROM telemetry_* / alarm / audit)
#   - zstd compression, pgBackRest retention (full=1, diff=7), WAL expiry for
#     superseded archive files ONLY
#   - 80% disk watermark circuit breaker prevents filling the local KVM disk
#   - Zero external cloud buckets (no S3/R2/B2) and zero Slack/Email alerts
# =============================================================================

SCADAS_BASE="${SCADAS_BASE_DIR:-/srv/scadas}"
BACKUP_BASE="${BACKUP_BASE_DIR:-/var/backups/scada}"
DISK_WATERMARK_PCT="${DISK_WATERMARK_PCT:-80}"
DUMP_RETENTION_DAYS="${DUMP_RETENTION_DAYS:-7}"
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

prune_old_dumps_only() {
  local dir="$1"
  [ -d "${dir}" ] || return 0
  # Keep at least the newest dump file; prune older custom dumps & schema snapshots
  local newest_dump
  newest_dump="$(ls -1t "${dir}"/scada_*.dump 2>/dev/null | head -n 1 || true)"
  find "${dir}" -maxdepth 1 -type f -name "scada_*.dump" -mtime +"${DUMP_RETENTION_DAYS}" | while read -r f; do
    if [ "${f}" != "${newest_dump}" ]; then
      rm -f "${f}"
    fi
  done
  find "${dir}" -maxdepth 1 -type f -name "schema_*.sql.zst" -mtime +"${DUMP_RETENTION_DAYS}" -delete
}

check_disk_circuit_breaker() {
  local path_to_check="$1"
  local pct
  pct="$(disk_usage_pct "${path_to_check}")"
  if [ "${pct}" -ge "${DISK_WATERMARK_PCT}" ]; then
    log "CIRCUIT BREAKER TRIGGERED: Disk usage on ${path_to_check} is ${pct}% (>= ${DISK_WATERMARK_PCT}% watermark). Aborting new backup writes."
    return 1
  fi
  return 0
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

  # Prune superseded local dump artifacts first (never touches live DB tables)
  prune_old_dumps_only "${pod_backup_dir}"

  # Expire superseded pgBackRest backups/WAL archives ONLY (retains full=1, diff=7)
  if docker exec "${db_container}" sh -c 'command -v pgbackrest >/dev/null 2>&1'; then
    docker exec -u postgres "${db_container}" pgbackrest --stanza=scada expire || \
      log "WARNING ${slug}: pgbackrest expire returned non-zero (continuing to watermark check)."
  fi

  # Enforce 80% disk watermark circuit breaker BEFORE writing any backup bytes
  if ! check_disk_circuit_breaker "${BACKUP_BASE}"; then
    return 1
  fi
  if [ -n "${pod_dir}" ] && [ -d "${pod_dir}" ]; then
    if ! check_disk_circuit_breaker "${pod_dir}"; then
      return 1
    fi
  fi

  # 1. pgBackRest backup (Full on Sunday or if no full exists yet; otherwise Differential)
  if docker exec "${db_container}" sh -c 'command -v pgbackrest >/dev/null 2>&1'; then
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
  else
    log "INFO ${slug}: pgbackrest not present in ${db_container}; relying on pg_dump -Fc fallback."
  fi

  # Re-check 80% watermark before writing custom pg_dump fallback & schema/config bundle
  if ! check_disk_circuit_breaker "${BACKUP_BASE}"; then
    return 1
  fi

  # 2. Custom-format pg_dump (-Fc) fallback
  local dump_file="${pod_backup_dir}/scada_${slug}_${TIMESTAMP}.dump"
  log "INFO ${slug}: Writing custom-format pg_dump -Fc fallback to ${dump_file}..."
  docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" -Fc -Z 6 > "${dump_file}"
  chmod 600 "${dump_file}"

  # 3. Schema + non-secret config backup (zero DB rows deleted)
  local schema_file="${pod_backup_dir}/schema_${slug}_${TIMESTAMP}.sql.zst"
  if command -v zstd >/dev/null 2>&1; then
    docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" --schema-only | zstd -q -3 -o "${schema_file}"
    chmod 600 "${schema_file}"
  else
    docker exec "${db_container}" pg_dump -U "${pg_user}" -d "${pg_db}" --schema-only | gzip -9 > "${pod_backup_dir}/schema_${slug}_${TIMESTAMP}.sql.gz"
    chmod 600 "${pod_backup_dir}/schema_${slug}_${TIMESTAMP}.sql.gz"
  fi

  if [ -n "${pod_dir}" ] && [ -d "${pod_dir}" ]; then
    mkdir -p "${pod_backup_dir}/config"
    chmod 700 "${pod_backup_dir}/config"
    [ -f "${pod_dir}/docker-compose.yml" ] && cp "${pod_dir}/docker-compose.yml" "${pod_backup_dir}/config/docker-compose.yml"
    for nconf in "${pod_dir}"/nginx-*.conf; do
      [ -e "${nconf}" ] && cp "${nconf}" "${pod_backup_dir}/config/"
    done
  fi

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
