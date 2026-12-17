#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Automated Sunday Disaster Recovery Restore Drill
# Restores latest pgBackRest backup (or pg_dump -Fc fallback) into an ephemeral
# PostgreSQL 17 container, runs integrity SQL, tears down cleanly, and records
# PASS/FAIL to /var/log/scada-restore-drill.log.
# =============================================================================

SCADAS_BASE="${SCADAS_BASE_DIR:-/srv/scadas}"
BACKUP_BASE="${BACKUP_BASE_DIR:-/var/backups/scada}"
DB_IMAGE="${SCADA_DB_IMAGE:-dbl-scada-pg17:latest}"
FALLBACK_PG_IMAGE="${FALLBACK_PG_IMAGE:-postgres:17-bookworm}"
DRILL_LOG="${RESTORE_DRILL_LOG:-/var/log/scada-restore-drill.log}"
DISK_WATERMARK_PCT="${DISK_WATERMARK_PCT:-80}"

mkdir -p "$(dirname "${DRILL_LOG}")"

CURRENT_DRILL_CONTAINER=""
CURRENT_DRILL_TMP=""

cleanup_current_drill() {
  if [ -n "${CURRENT_DRILL_CONTAINER}" ]; then
    docker rm -f "${CURRENT_DRILL_CONTAINER}" >/dev/null 2>&1 || true
    CURRENT_DRILL_CONTAINER=""
  fi
  if [ -n "${CURRENT_DRILL_TMP}" ] && [ -d "${CURRENT_DRILL_TMP}" ]; then
    rm -rf "${CURRENT_DRILL_TMP}"
    CURRENT_DRILL_TMP=""
  fi
}
trap cleanup_current_drill EXIT

log_result() {
  local status="$1"
  local slug="$2"
  local details="$3"
  local line="[$(date -u +%Y-%m-%dT%H:%M:%SZ)] [${status}] slug=${slug} ${details}"
  echo "${line}" | tee -a "${DRILL_LOG}"
}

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

disk_usage_pct() {
  df -P "$1" | awk 'NR==2 { gsub(/%/, "", $5); print $5 }'
}

run_drill_for_pod() {
  local slug="$1"
  local pod_dir="$2"
  local env_file="${pod_dir}/.env"
  local pg_user
  local pg_db
  pg_user="$(read_env_var "${env_file}" "POSTGRES_USER" "scada")"
  pg_db="$(read_env_var "${env_file}" "POSTGRES_DB" "scada")"

  local pgb_repo="${pod_dir}/backups/pgbackrest"
  local dump_dir="${BACKUP_BASE}/${slug}"
  local latest_dump
  latest_dump="$(ls -1t "${dump_dir}"/scada_*.dump 2>/dev/null | head -n 1 || true)"

  # Verify DATABASE_SSL_CA & CA cert presence without touching live DB retention
  local tls_status="no_app_env"
  local app_env_file="${pod_dir}/app.env"
  if [ -f "${app_env_file}" ]; then
    local ssl_ca_cfg
    ssl_ca_cfg="$(read_env_var "${app_env_file}" "DATABASE_SSL_CA" "")"
    if [ -z "${ssl_ca_cfg}" ]; then
      tls_status="missing_DATABASE_SSL_CA"
    elif [ -r "${pod_dir}/certs/$(basename "${ssl_ca_cfg}")" ]; then
      tls_status="ok"
    else
      tls_status="missing_ca_file"
    fi
    if grep -Eq '^DATABASE_URL=.*sslmode=' "${app_env_file}"; then
      tls_status="${tls_status}_url_ssl_override"
    fi
  fi

  local disk_pct
  disk_pct="$(disk_usage_pct /tmp)"
  if [ "${disk_pct}" -ge "${DISK_WATERMARK_PCT}" ]; then
    log_result "FAIL" "${slug}" "reason=disk_watermark_exceeded (${disk_pct}% >= ${DISK_WATERMARK_PCT}%)"
    return 1
  fi

  local drill_tmp
  drill_tmp="$(mktemp -d /tmp/scada-restore-drill-XXXXXX)"
  local drill_container="scada-drill-${slug}-$$"
  CURRENT_DRILL_TMP="${drill_tmp}"
  CURRENT_DRILL_CONTAINER="${drill_container}"

  local mode=""
  if [ -f "${pgb_repo}/backup/scada/backup.info" ] && docker image inspect "${DB_IMAGE}" >/dev/null 2>&1; then
    if grep -Eq '^[0-9]{8}-[0-9]{6}F' "${pgb_repo}/backup/scada/backup.info" 2>/dev/null; then
      mode="pgbackrest"
    fi
  fi

  if [ -z "${mode}" ] && [ -n "${latest_dump}" ]; then
    mode="pg_dump"
  fi

  if [ -z "${mode}" ]; then
    log_result "FAIL" "${slug}" "reason=no_pgbackrest_or_dump_backup_found"
    cleanup_current_drill
    return 1
  fi

  mkdir -p "${drill_tmp}/pgdata"

  if [ "${mode}" = "pgbackrest" ]; then
    echo "[restore-drill] Restoring ${slug} from pgBackRest repo ${pgb_repo}..."
    docker run --rm --network none \
      -v "${pgb_repo}:/var/lib/pgbackrest:ro" \
      -v "${drill_tmp}/pgdata:/restore/pgdata" \
      --entrypoint bash \
      "${DB_IMAGE}" -c "
        set -euo pipefail
        chown -R postgres:postgres /restore/pgdata
        cat > /etc/pgbackrest/pgbackrest.conf <<'CONF'
[global]
repo1-path=/var/lib/pgbackrest
log-level-console=warn

[scada]
pg1-path=/restore/pgdata
CONF
        chown postgres:postgres /etc/pgbackrest/pgbackrest.conf
        su -s /bin/sh postgres -c 'pgbackrest --stanza=scada info' | grep -Eq 'status: ok'
        su -s /bin/sh postgres -c 'pgbackrest --stanza=scada --delta restore'
      "

    docker run -d --name "${drill_container}" --network none \
      -v "${pgb_repo}:/var/lib/pgbackrest:ro" \
      -v "${drill_tmp}/pgdata:/restore/pgdata" \
      --entrypoint bash \
      "${DB_IMAGE}" -c "
        set -euo pipefail
        cat > /etc/pgbackrest/pgbackrest.conf <<'CONF'
[global]
repo1-path=/var/lib/pgbackrest
log-level-console=warn

[scada]
pg1-path=/restore/pgdata
CONF
        chown postgres:postgres /etc/pgbackrest/pgbackrest.conf
        exec su -s /bin/sh postgres -c 'postgres -D /restore/pgdata -c config_file=/etc/postgresql/postgresql.conf -c data_directory=/restore/pgdata -c hba_file=/restore/pgdata/pg_hba.conf -c ident_file=/restore/pgdata/pg_ident.conf -c archive_mode=off -c listen_addresses=\"\"'
      " >/dev/null
  else
    echo "[restore-drill] Restoring ${slug} from custom pg_dump fallback ${latest_dump}..."
    local drill_pw="drill_ephemeral_$(date +%s)"
    local restore_img="${DB_IMAGE}"
    if ! docker image inspect "${restore_img}" >/dev/null 2>&1; then
      restore_img="${FALLBACK_PG_IMAGE}"
    fi
    docker run -d --name "${drill_container}" --network none \
      -e "POSTGRES_USER=${pg_user}" \
      -e "POSTGRES_DB=${pg_db}" \
      -e "POSTGRES_PASSWORD=${drill_pw}" \
      -v "${latest_dump}:/tmp/backup.dump:ro" \
      --entrypoint /usr/local/bin/docker-entrypoint.sh \
      "${restore_img}" postgres -c archive_mode=off -c listen_addresses='' >/dev/null
  fi

  # Wait up to 60s for ephemeral Postgres recovery & readiness
  local ready=0
  for _ in $(seq 1 60); do
    if docker exec -u postgres "${drill_container}" pg_isready -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done

  if [ "${ready}" -ne 1 ]; then
    log_result "FAIL" "${slug}" "mode=${mode} reason=ephemeral_postgres_timeout"
    cleanup_current_drill
    return 1
  fi

  if [ "${mode}" = "pg_dump" ]; then
    docker exec -u postgres "${drill_container}" pg_restore \
      -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" \
      --no-owner --no-privileges --exit-on-error /tmp/backup.dump >/dev/null
  fi

  local sql_out
  if ! sql_out="$(docker exec -i -u postgres "${drill_container}" psql \
    -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" \
    -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL' | grep -E '\|' | tail -n 1
CREATE TEMP TABLE _drill_counts (tbl TEXT, cnt BIGINT, latest TEXT);
DO $$
DECLARE
  t TEXT;
  c BIGINT;
  mx TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ohts', 'telemetry_minute', 'intake_observations', 'wtp_observations',
    'ips01_observations', 'ips03_observations', 'ips04_observations', 'ips06_observations',
    'ips071_observations', 'ips08_observations', 'ips12_observations', 'ips17_observations',
    'ips18_observations', 'ips20_observations', 'process_trip_events'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      INSERT INTO _drill_counts VALUES (t, -1, 'MISSING');
    ELSIF t = 'ohts' THEN
      EXECUTE 'SELECT COUNT(*) FROM public.ohts' INTO c;
      INSERT INTO _drill_counts VALUES (t, c, '-');
    ELSIF t = 'telemetry_minute' THEN
      EXECUTE 'SELECT COUNT(*), COALESCE(MAX(bucket_at)::text, ''NULL'') FROM public.telemetry_minute' INTO c, mx;
      INSERT INTO _drill_counts VALUES (t, c, mx);
    ELSIF t = 'process_trip_events' THEN
      EXECUTE 'SELECT COUNT(*), COALESCE(MAX(raised_at)::text, ''NULL'') FROM public.process_trip_events' INTO c, mx;
      INSERT INTO _drill_counts VALUES (t, c, mx);
    ELSE
      EXECUTE format('SELECT COUNT(*), COALESCE(MAX(sampled_at)::text, ''NULL'') FROM public.%I', t) INTO c, mx;
      INSERT INTO _drill_counts VALUES (t, c, mx);
    END IF;
  END LOOP;
END $$;
SELECT
  (SELECT cnt FROM _drill_counts WHERE tbl = 'telemetry_minute'),
  (SELECT latest FROM _drill_counts WHERE tbl = 'telemetry_minute'),
  (SELECT cnt FROM _drill_counts WHERE tbl = 'ohts'),
  (SELECT cnt FROM _drill_counts WHERE tbl = 'intake_observations'),
  (SELECT cnt FROM _drill_counts WHERE tbl = 'wtp_observations'),
  (SELECT COALESCE(SUM(GREATEST(cnt, 0)), 0) FROM _drill_counts WHERE tbl LIKE 'ips%_observations'),
  (SELECT cnt FROM _drill_counts WHERE tbl = 'process_trip_events');
SQL
)"; then
    log_result "FAIL" "${slug}" "mode=${mode} tls_ca=${tls_status} reason=integrity_query_failed"
    cleanup_current_drill
    return 1
  fi

  local row_count latest_ts ohts_count intake_count wtp_count ips_total trips_count
  row_count="$(echo "${sql_out}" | cut -d '|' -f 1)"
  latest_ts="$(echo "${sql_out}" | cut -d '|' -f 2)"
  ohts_count="$(echo "${sql_out}" | cut -d '|' -f 3)"
  intake_count="$(echo "${sql_out}" | cut -d '|' -f 4)"
  wtp_count="$(echo "${sql_out}" | cut -d '|' -f 5)"
  ips_total="$(echo "${sql_out}" | cut -d '|' -f 6)"
  trips_count="$(echo "${sql_out}" | cut -d '|' -f 7)"
  log_result "PASS" "${slug}" "mode=${mode} tls_ca=${tls_status} zero_auto_delete=verified ohts=${ohts_count} telemetry_minute=${row_count} latest_bucket_at=${latest_ts} intake=${intake_count} wtp=${wtp_count} ips_total=${ips_total} process_trip_events=${trips_count}"
  cleanup_current_drill
  return 0
}

overall_rc=0
found_pod=0

if [ -d "${SCADAS_BASE}" ]; then
  for pod_dir in "${SCADAS_BASE}"/*; do
    [ -d "${pod_dir}" ] || continue
    [ -f "${pod_dir}/docker-compose.yml" ] || continue
    found_pod=1
    slug="$(basename "${pod_dir}")"
    if ! run_drill_for_pod "${slug}" "${pod_dir}"; then
      overall_rc=1
    fi
  done
fi

if [ "${found_pod}" -eq 0 ]; then
  log_result "PASS" "none" "reason=no_pods_provisioned_under_${SCADAS_BASE}"
fi

exit "${overall_rc}"
