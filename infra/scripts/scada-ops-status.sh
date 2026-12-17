#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Zero-RAM WebSCADA Operations CLI Status Summary
# Reports CPU/RAM/Swap/Disk%, container status/mem, spool pending files,
# DB size & latest telemetry timestamp, latest backup & Sunday drill status.
# =============================================================================

SCADAS_BASE="${SCADAS_BASE_DIR:-/srv/scadas}"
BACKUP_BASE="${BACKUP_BASE_DIR:-/var/backups/scada}"
BACKUP_LOG="${BACKUP_LOG_FILE:-/var/log/scada-backup.log}"
DRILL_LOG="${RESTORE_DRILL_LOG:-/var/log/scada-restore-drill.log}"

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

echo "============================================================================="
echo " DBL WebSCADA Single-KVM Operations Status ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
echo "============================================================================="

# 1. Host CPU / RAM / Swap / Disk
echo ""
echo "[Host Resources]"
if command -v nproc >/dev/null 2>&1; then
  echo "  CPU Cores : $(nproc)"
fi
echo "  Load Avg  : $(uptime | sed 's/.*load average: //')"
if command -v free >/dev/null 2>&1; then
  free -h | awk 'NR==2 { printf "  Memory    : %s used / %s total (avail %s)\n", $3, $2, $7 } NR==3 { printf "  Swap      : %s used / %s total\n", $3, $2 }'
fi
df -hP / | awk 'NR==2 {
  pct=$5; gsub(/%/, "", pct); pctNum=pct + 0;
  warn=(pctNum >= 80) ? " [WARNING >=80% CIRCUIT BREAKER]" : "";
  printf "  Root Disk : %s used / %s total (%s)%s\n", $3, $2, $5, warn
}'

# 2. Container Status & Memory
echo ""
echo "[Containers]"
if command -v docker >/dev/null 2>&1; then
  docker ps -a --format "  {{.Names}}\t{{.Status}}\t{{.Ports}}" || true
  echo ""
  echo "[Container CPU / Memory]"
  docker stats --no-stream --format "  {{.Name}}\tCPU={{.CPUPerc}}\tMEM={{.MemUsage}} ({{.MemPerc}})\tPIDS={{.PIDs}}" 2>/dev/null || true
else
  echo "  docker CLI unavailable."
fi

# 3. Per-Pod Spool, DB Size, Telemetry Freshness & Latest Backup
echo ""
echo "[Provisioned SCADA Pods (${SCADAS_BASE})]"
found_pod=0
if [ -d "${SCADAS_BASE}" ]; then
  for pod_dir in "${SCADAS_BASE}"/*; do
    [ -d "${pod_dir}" ] || continue
    [ -f "${pod_dir}/docker-compose.yml" ] || continue
    found_pod=1
    slug="$(basename "${pod_dir}")"
    env_file="${pod_dir}/.env"
    pg_user="$(read_env_var "${env_file}" "POSTGRES_USER" "scada")"
    pg_db="$(read_env_var "${env_file}" "POSTGRES_DB" "scada")"
    db_container="${slug}-db"

    pending_count=0
    quarantine_count=0
    spool_dir="${pod_dir}/data/spool"
    if [ -d "${spool_dir}" ]; then
      pending_count="$(find "${spool_dir}" -maxdepth 1 -type f -name 'pending.*.ndjson' 2>/dev/null | wc -l | tr -d ' ')"
      if [ -f "${spool_dir}/quarantine.ndjson" ]; then
        quarantine_count="$(wc -l < "${spool_dir}/quarantine.ndjson" | tr -d ' ')"
      fi
    fi

    echo "  Pod: ${slug}"
    echo "    Spool        : pending_chunks=${pending_count}, quarantine_lines=${quarantine_count}"

    # Verify PostgreSQL TLS CA configuration in app.env (without printing secrets)
    app_env_file="${pod_dir}/app.env"
    if [ -f "${app_env_file}" ]; then
      ssl_ca_path="$(read_env_var "${app_env_file}" "DATABASE_SSL_CA" "")"
      has_sslmode="$(grep -E '^DATABASE_URL=.*sslmode=' "${app_env_file}" || true)"
      if [ -n "${ssl_ca_path}" ]; then
        ca_filename="$(basename "${ssl_ca_path}")"
        host_ca_file="${pod_dir}/certs/${ca_filename}"
        if [ -r "${host_ca_file}" ]; then
          ca_exp=""
          if command -v openssl >/dev/null 2>&1; then
            ca_exp="$(openssl x509 -in "${host_ca_file}" -noout -enddate 2>/dev/null | cut -d '=' -f 2- || true)"
          fi
          echo "    PG TLS CA    : ${ssl_ca_path} (host=${host_ca_file}, readable=yes${ca_exp:+, expires=${ca_exp}})"
        else
          echo "    PG TLS CA    : WARNING ${ssl_ca_path} (host=${host_ca_file} MISSING/UNREADABLE)"
        fi
      else
        echo "    PG TLS CA    : WARNING DATABASE_SSL_CA not configured in app.env"
      fi
      if [ -n "${has_sslmode}" ]; then
        echo "    PG URL Check : WARNING DATABASE_URL contains sslmode override (forbidden in production)"
      fi
    fi

    if docker ps --format '{{.Names}}' | grep -Fxq "${db_container}"; then
      db_stats="$(docker exec -i -u postgres "${db_container}" psql \
        -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL' 2>/dev/null | grep -E '\|' | tail -n 1 || echo "ERROR|ERROR|ERROR|0|0|0|0|0|NONE"
CREATE TEMP TABLE _ops_counts (tbl TEXT, cnt BIGINT, latest TEXT);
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
      INSERT INTO _ops_counts VALUES (t, -1, 'MISSING');
    ELSIF t = 'ohts' THEN
      EXECUTE 'SELECT COUNT(*) FROM public.ohts' INTO c;
      INSERT INTO _ops_counts VALUES (t, c, '-');
    ELSIF t = 'telemetry_minute' THEN
      EXECUTE 'SELECT COUNT(*), COALESCE(MAX(bucket_at)::text, ''NONE'') FROM public.telemetry_minute' INTO c, mx;
      INSERT INTO _ops_counts VALUES (t, c, mx);
    ELSIF t = 'process_trip_events' THEN
      EXECUTE 'SELECT COUNT(*), COALESCE(MAX(raised_at)::text, ''NONE'') FROM public.process_trip_events' INTO c, mx;
      INSERT INTO _ops_counts VALUES (t, c, mx);
    ELSE
      EXECUTE format('SELECT COUNT(*), COALESCE(MAX(sampled_at)::text, ''NONE'') FROM public.%I', t) INTO c, mx;
      INSERT INTO _ops_counts VALUES (t, c, mx);
    END IF;
  END LOOP;
END $$;
SELECT
  pg_size_pretty(pg_database_size(current_database())),
  (SELECT latest FROM _ops_counts WHERE tbl = 'telemetry_minute'),
  (SELECT cnt FROM _ops_counts WHERE tbl = 'telemetry_minute'),
  (SELECT cnt FROM _ops_counts WHERE tbl = 'ohts'),
  (SELECT cnt FROM _ops_counts WHERE tbl = 'intake_observations'),
  (SELECT cnt FROM _ops_counts WHERE tbl = 'wtp_observations'),
  (SELECT COALESCE(SUM(GREATEST(cnt, 0)), 0) FROM _ops_counts WHERE tbl LIKE 'ips%_observations'),
  (SELECT cnt FROM _ops_counts WHERE tbl = 'process_trip_events'),
  (SELECT string_agg(replace(tbl, '_observations', '') || '=' || CASE WHEN cnt < 0 THEN 'missing' ELSE cnt::text END, ', ' ORDER BY tbl) FROM _ops_counts WHERE tbl LIKE 'ips%_observations');
SQL
)"
      db_size="$(echo "${db_stats}" | cut -d '|' -f 1)"
      latest_ts="$(echo "${db_stats}" | cut -d '|' -f 2)"
      row_count="$(echo "${db_stats}" | cut -d '|' -f 3)"
      ohts_count="$(echo "${db_stats}" | cut -d '|' -f 4)"
      intake_count="$(echo "${db_stats}" | cut -d '|' -f 5)"
      wtp_count="$(echo "${db_stats}" | cut -d '|' -f 6)"
      ips_total="$(echo "${db_stats}" | cut -d '|' -f 7)"
      trips_count="$(echo "${db_stats}" | cut -d '|' -f 8)"
      ips_breakdown="$(echo "${db_stats}" | cut -d '|' -f 9)"
      echo "    Database     : size=${db_size}, ohts=${ohts_count}, telemetry_minute=${row_count}, latest_bucket_at=${latest_ts}"
      echo "    Process Rows : intake=${intake_count}, wtp=${wtp_count}, ips_total=${ips_total}, process_trip_events=${trips_count}"
      echo "    IPS Detail   : ${ips_breakdown}"

      if docker exec "${db_container}" sh -c 'command -v pgbackrest >/dev/null 2>&1'; then
        latest_pgb="$(docker exec -u postgres "${db_container}" pgbackrest --stanza=scada info 2>/dev/null | grep -E 'full backup:|diff backup:|wal archive min/max' | tail -n 3 | tr '\n' '; ' || true)"
        echo "    pgBackRest   : ${latest_pgb:-no backups recorded} (zero auto-delete policy active)"
      fi
    else
      echo "    Database     : container '${db_container}' not running"
    fi

    latest_dump="$(ls -1t "${BACKUP_BASE}/${slug}"/scada_*.dump 2>/dev/null | head -n 1 || true)"
    if [ -n "${latest_dump}" ]; then
      echo "    Latest Dump  : $(basename "${latest_dump}") ($(du -h "${latest_dump}" | cut -f 1))"
    else
      echo "    Latest Dump  : none"
    fi
  done
fi

if [ "${found_pod}" -eq 0 ]; then
  echo "  No pods found under ${SCADAS_BASE}."
fi

# 4. Latest Backup & Sunday Restore Drill Logs
echo ""
echo "[Recent Backup Log]"
if [ -f "${BACKUP_LOG}" ]; then
  tail -n 3 "${BACKUP_LOG}" | sed 's/^/  /'
else
  echo "  No backup log at ${BACKUP_LOG}"
fi

echo ""
echo "[Latest Sunday Restore Drill]"
if [ -f "${DRILL_LOG}" ]; then
  tail -n 5 "${DRILL_LOG}" | sed 's/^/  /'
else
  echo "  No restore drill log at ${DRILL_LOG}"
fi
echo ""
