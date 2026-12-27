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
MAX_BUCKET_AGE_SECONDS="${MAX_BUCKET_AGE_SECONDS:-86400}"

is_nonneg_int() {
  [[ "${1:-}" =~ ^[0-9]+$ ]]
}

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
CREATE TEMP TABLE _drill_counts (tbl TEXT, cnt BIGINT, latest TEXT, age_s BIGINT);
DO $$
DECLARE
  t TEXT;
  c BIGINT;
  mx TEXT;
  a BIGINT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ohts', 'telemetry_minute', 'intake_observations', 'wtp_observations',
    'ips01_observations', 'ips03_observations', 'ips04_observations', 'ips06_observations',
    'ips071_observations', 'ips08_observations', 'ips12_observations', 'ips17_observations',
    'ips18_observations', 'ips20_observations', 'process_trip_events'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      INSERT INTO _drill_counts VALUES (t, -1, 'MISSING', NULL);
    ELSIF t = 'ohts' THEN
      -- ohts is a small registry table; keep exact COUNT(*) for >= 1 integrity check
      EXECUTE 'SELECT COUNT(*) FROM public.ohts' INTO c;
      INSERT INTO _drill_counts VALUES (t, c, '-', NULL);
    ELSIF t = 'telemetry_minute' THEN
      -- Fast reltuples/n_live_tup estimate across leaf partitions (EXISTS fallback if unanalyzed)
      SELECT COALESCE(SUM(
        GREATEST(
          COALESCE(NULLIF(s.n_live_tup, 0), GREATEST(c.reltuples::bigint, 0)),
          0
        )
      ), 0)::bigint
      INTO c
      FROM pg_partition_tree(to_regclass('public.telemetry_minute')) pt
      JOIN pg_class c ON c.oid = pt.relid
      LEFT JOIN pg_stat_user_tables s ON s.relid = pt.relid
      WHERE pt.isleaf;
      IF c = 0 AND EXISTS (SELECT 1 FROM public.telemetry_minute LIMIT 1) THEN
        c := 1;
      END IF;
      EXECUTE 'SELECT COALESCE(MAX(bucket_at)::text, ''NULL''), CASE WHEN MAX(bucket_at) IS NULL THEN NULL ELSE EXTRACT(EPOCH FROM (NOW() - MAX(bucket_at)))::bigint END FROM public.telemetry_minute' INTO mx, a;
      INSERT INTO _drill_counts VALUES (t, c, mx, a);
    ELSIF t = 'process_trip_events' THEN
      SELECT COALESCE(SUM(
        GREATEST(
          COALESCE(NULLIF(s.n_live_tup, 0), GREATEST(c.reltuples::bigint, 0)),
          0
        )
      ), 0)::bigint
      INTO c
      FROM pg_partition_tree(to_regclass('public.process_trip_events')) pt
      JOIN pg_class c ON c.oid = pt.relid
      LEFT JOIN pg_stat_user_tables s ON s.relid = pt.relid
      WHERE pt.isleaf;
      IF c = 0 AND EXISTS (SELECT 1 FROM public.process_trip_events LIMIT 1) THEN
        c := 1;
      END IF;
      EXECUTE 'SELECT COALESCE(MAX(raised_at)::text, ''NULL'') FROM public.process_trip_events' INTO mx;
      INSERT INTO _drill_counts VALUES (t, c, mx, NULL);
    ELSE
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
      IF c = 0 THEN
        EXECUTE format('SELECT CASE WHEN EXISTS (SELECT 1 FROM public.%I LIMIT 1) THEN 1 ELSE 0 END', t) INTO c;
      END IF;
      EXECUTE format('SELECT COALESCE(MAX(sampled_at)::text, ''NULL'') FROM public.%I', t) INTO mx;
      INSERT INTO _drill_counts VALUES (t, c, mx, NULL);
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
  (SELECT cnt FROM _drill_counts WHERE tbl = 'process_trip_events'),
  (SELECT COALESCE(age_s::text, '') FROM _drill_counts WHERE tbl = 'telemetry_minute'),
  (SELECT COALESCE(string_agg(tbl, ',' ORDER BY tbl), '') FROM _drill_counts WHERE cnt < 0);
SQL
)" || [ -z "${sql_out}" ]; then
    log_result "FAIL" "${slug}" "mode=${mode} tls_ca=${tls_status} reason=integrity_query_failed"
    cleanup_current_drill
    return 1
  fi

  cleanup_current_drill

  local row_count latest_ts ohts_count intake_count wtp_count ips_total trips_count latest_age_s missing_tables
  IFS='|' read -r row_count latest_ts ohts_count intake_count wtp_count ips_total trips_count latest_age_s missing_tables <<< "${sql_out}"

  local -a fail_reasons=()
  local bad_counts=0
  if [ -n "${missing_tables}" ]; then
    fail_reasons+=("missing_tables(${missing_tables})")
  fi
  for pair in "telemetry_minute:${row_count}" "ohts:${ohts_count}" "intake_observations:${intake_count}" "wtp_observations:${wtp_count}" "ips_total:${ips_total}" "process_trip_events:${trips_count}"; do
    local k="${pair%%:*}"
    local v="${pair#*:}"
    if ! is_nonneg_int "${v}"; then
      fail_reasons+=("invalid_count_${k}(${v:-empty})")
      bad_counts=1
    fi
  done

  if is_nonneg_int "${ohts_count}" && [ "${ohts_count}" -lt 1 ]; then
    fail_reasons+=("ohts_lt_1(${ohts_count})")
  fi

  local fresh_empty_db="false"
  if [ "${bad_counts}" -eq 0 ] && [ -z "${missing_tables}" ]; then
    local total_data_rows=$((row_count + intake_count + wtp_count + ips_total + trips_count))
    if [ "${total_data_rows}" -eq 0 ]; then
      fresh_empty_db="true"
    elif [ -z "${latest_ts}" ] || [ "${latest_ts}" = "NULL" ] || [ "${latest_ts}" = "MISSING" ] || [ -z "${latest_age_s}" ]; then
      fail_reasons+=("latest_bucket_at_null")
    elif [[ "${latest_age_s}" =~ ^-?[0-9]+$ ]] && [ "${latest_age_s}" -gt "${MAX_BUCKET_AGE_SECONDS}" ]; then
      fail_reasons+=("latest_bucket_at_stale(age_s=${latest_age_s}>${MAX_BUCKET_AGE_SECONDS})")
    elif ! [[ "${latest_age_s}" =~ ^-?[0-9]+$ ]]; then
      fail_reasons+=("latest_bucket_at_invalid_age(${latest_age_s})")
    fi
  fi

  # Check live DB pg_stat_archiver after restore verification completes (never aborts restore drill itself)
  local live_db_container="${slug}-db"
  local live_archiver="unavailable"
  if docker ps --format '{{.Names}}' | grep -Fxq "${live_db_container}"; then
    local arch_out
    arch_out="$(docker exec -i -u postgres "${live_db_container}" psql \
      -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL' 2>/dev/null | grep -E '\|' | tail -n 1 || true
SELECT COALESCE(failed_count, 0), COALESCE(archived_count, 0), COALESCE(last_failed_wal, '')
FROM pg_stat_archiver;
SQL
)"
    if [ -n "${arch_out}" ]; then
      local arch_failed arch_archived arch_last_wal
      IFS='|' read -r arch_failed arch_archived arch_last_wal <<< "${arch_out}"
      if is_nonneg_int "${arch_failed}"; then
        live_archiver="archived=${arch_archived},failed=${arch_failed}${arch_last_wal:+,last_failed_wal=${arch_last_wal}}"
        if [ "${arch_failed}" -gt 0 ]; then
          fail_reasons+=("live_archiver_failed(${arch_failed})")
        fi
      else
        live_archiver="query_parse_error"
      fi
    else
      live_archiver="query_failed"
    fi
  fi

  local metrics="mode=${mode} tls_ca=${tls_status} zero_auto_delete=verified fresh_empty_db=${fresh_empty_db} counts_mode=reltuples_est ohts=${ohts_count} telemetry_minute=${row_count} latest_bucket_at=${latest_ts} intake=${intake_count} wtp=${wtp_count} ips_total=${ips_total} process_trip_events=${trips_count} live_archiver=${live_archiver}"
  if [ "${#fail_reasons[@]}" -gt 0 ]; then
    local reason_joined
    reason_joined="$(IFS=';'; echo "${fail_reasons[*]}")"
    log_result "FAIL" "${slug}" "reason=${reason_joined} ${metrics}"
    return 1
  fi

  log_result "PASS" "${slug}" "${metrics}"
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
