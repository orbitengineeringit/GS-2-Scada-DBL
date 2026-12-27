#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Idempotent Monthly Partition Manager
# Ensures partitions exist for the current month and next 24 UTC months across
# all active pods under /srv/scadas/*/ for:
#   - telemetry_minute, telemetry_hour, process_minute_snapshots (key: bucket_at)
#   - process_state_events, intake_observations, wtp_observations, and all 10
#     ips*_observations (ips01, ips03, ips04, ips06, ips071 [IPS-07.1], ips08,
#     ips12, ips17, ips18, ips20; key: sampled_at)
# Safe no-op for any table that does not exist or is unpartitioned (relkind != 'p').
# =============================================================================

SCADAS_BASE="${SCADAS_BASE_DIR:-/srv/scadas}"
MONTHS_AHEAD="${PARTITION_MONTHS_AHEAD:-24}"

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

ensure_pod_partitions() {
  local slug="$1"
  local db_container="$2"
  local pg_user="$3"
  local pg_db="$4"

  if ! docker ps --format '{{.Names}}' | grep -Fxq "${db_container}"; then
    echo "[ensure-partitions] SKIP ${slug}: container '${db_container}' not running."
    return 0
  fi

  docker exec -i -u postgres "${db_container}" psql \
    -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -v ON_ERROR_STOP=1 <<SQL
DO \$\$
DECLARE
  tbl TEXT;
  ts_col TEXT;
  rel_kind CHAR;
  m INT;
  start_ts TIMESTAMPTZ;
  end_ts TIMESTAMPTZ;
  part_name TEXT;
  default_overlap BIGINT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'telemetry_minute',
    'telemetry_hour',
    'process_minute_snapshots',
    'process_state_events',
    'intake_observations',
    'wtp_observations',
    'ips01_observations',
    'ips03_observations',
    'ips04_observations',
    'ips06_observations',
    'ips071_observations',
    'ips08_observations',
    'ips12_observations',
    'ips17_observations',
    'ips18_observations',
    'ips20_observations'
  ]
  LOOP
    SELECT c.relkind INTO rel_kind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = tbl;

    IF rel_kind IS DISTINCT FROM 'p' THEN
      RAISE NOTICE '[ensure-partitions] % is not partitioned (relkind=%); skipping.', tbl, COALESCE(rel_kind::TEXT, 'missing');
      CONTINUE;
    END IF;

    ts_col := CASE
      WHEN tbl IN ('telemetry_minute', 'telemetry_hour', 'process_minute_snapshots') THEN 'bucket_at'
      ELSE 'sampled_at'
    END;

    FOR m IN 0..${MONTHS_AHEAD} LOOP
      start_ts := ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => m)) AT TIME ZONE 'UTC');
      end_ts := ((date_trunc('month', NOW() AT TIME ZONE 'UTC') + make_interval(months => m + 1)) AT TIME ZONE 'UTC');
      part_name := tbl || '_y' || to_char(start_ts AT TIME ZONE 'UTC', 'YYYY') || 'm' || to_char(start_ts AT TIME ZONE 'UTC', 'MM');

      IF to_regclass('public.' || part_name) IS NULL THEN
        IF to_regclass('public.' || tbl || '_default') IS NOT NULL THEN
          EXECUTE format(
            'SELECT COUNT(*) FROM %I WHERE %I >= \$1 AND %I < \$2',
            tbl || '_default', ts_col, ts_col
          ) INTO default_overlap USING start_ts, end_ts;
          IF default_overlap > 0 THEN
            RAISE WARNING '[ensure-partitions] Skipping %: %_default contains % overlapping rows for [% -> %).',
              part_name, tbl, default_overlap, start_ts, end_ts;
            CONTINUE;
          END IF;
        END IF;

        EXECUTE format(
          'CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
          part_name, tbl, start_ts, end_ts
        );
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', part_name);
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', part_name);
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', part_name);
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          IF tbl IN ('telemetry_minute', 'telemetry_hour', 'process_minute_snapshots', 'process_state_events') THEN
            EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', part_name);
          ELSE
            EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO service_role', part_name);
          END IF;
        END IF;
        RAISE NOTICE '[ensure-partitions] Created partition % [% -> %)', part_name, start_ts, end_ts;
      END IF;
    END LOOP;
  END LOOP;
END \$\$;
SQL

  # Inspect all *_default partitions in a separate read-only transaction so newly created
  # monthly partitions remain committed even if a *_default partition holds > 0 rows.
  local default_hits
  if ! default_hits="$(docker exec -i -u postgres "${db_container}" psql \
    -h /var/run/postgresql -U "${pg_user}" -d "${pg_db}" -q -t -A -F '|' -v ON_ERROR_STOP=1 <<'SQL'
CREATE TEMP TABLE _def_counts (tbl TEXT, cnt BIGINT);
DO $$
DECLARE
  tbl TEXT;
  def_tbl TEXT;
  c BIGINT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'telemetry_minute',
    'telemetry_hour',
    'process_minute_snapshots',
    'process_state_events',
    'intake_observations',
    'wtp_observations',
    'ips01_observations',
    'ips03_observations',
    'ips04_observations',
    'ips06_observations',
    'ips071_observations',
    'ips08_observations',
    'ips12_observations',
    'ips17_observations',
    'ips18_observations',
    'ips20_observations'
  ]
  LOOP
    def_tbl := tbl || '_default';
    IF to_regclass('public.' || def_tbl) IS NOT NULL THEN
      EXECUTE format('SELECT COUNT(*) FROM public.%I', def_tbl) INTO c;
      IF c > 0 THEN
        INSERT INTO _def_counts VALUES (def_tbl, c);
      END IF;
    END IF;
  END LOOP;
END $$;
SELECT tbl, cnt FROM _def_counts ORDER BY tbl;
SQL
)"; then
    echo "[ensure-partitions] [ERROR] ${slug}: Failed to inspect *_default partitions." >&2
    return 1
  fi

  if [ -n "${default_hits}" ]; then
    local def_tbl def_cnt
    while IFS='|' read -r def_tbl def_cnt; do
      [ -n "${def_tbl}" ] || continue
      echo "[ensure-partitions] [ERROR] ${slug}: Default partition public.${def_tbl} contains ${def_cnt} row(s) (zero rows deleted; relocate rows into monthly partitions)." >&2
    done <<< "${default_hits}"
    return 1
  fi

  echo "[ensure-partitions] Verified partitions (+${MONTHS_AHEAD} months) and empty *_default partitions for ${slug}."
}

overall_rc=0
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
    if ! ensure_pod_partitions "${slug}" "${slug}-db" "${pg_user}" "${pg_db}"; then
      overall_rc=1
    fi
  done
fi

if [ "${found_pod}" -eq 0 ] && docker ps --format '{{.Names}}' | grep -Fxq "supabase-db"; then
  if ! ensure_pod_partitions "legacy-dbl" "supabase-db" "postgres" "postgres"; then
    overall_rc=1
  fi
elif [ "${found_pod}" -eq 0 ]; then
  echo "[ensure-partitions] No active pods found under ${SCADAS_BASE}."
fi

exit "${overall_rc}"
