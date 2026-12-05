# DBL Gandhisagar WebSCADA — Operations & Deployment Runbook

## 1. Production Architecture Summary

- **Frontend SPA (`apps/web/dist`)**: Served statically via **Nginx** over HTTPS (`443`) with Let's Encrypt TLS.
- **Backend API & WS (`apps/api/dist/index.js`)**: Managed by **systemd** (`dbl-scada-api.service`) on `127.0.0.1:3001`, reading secrets from `/etc/dbl-scada/api.env`.
- **Database (Self-Hosted Supabase)**: Docker Compose stack under `/opt/supabase`, bound strictly to `127.0.0.1` (`5432` Postgres, `8000` Kong/Studio). RLS (`002_enable_rls.sql`) blocks all `anon` and `authenticated` PostgREST access.
- **MQTT Gateway**: Local authenticated TLS Mosquitto (`mqtts://127.0.0.1:8883`, `allow_anonymous false`) with read-only upstream bridge from `mqtt.orbitengineerings.com:1883` (`dbl/oht/n25/hanspur`, `dbl/oht/n03-01/khimla`, `dbl/oht/OHMBR-01`, `dbl/oht/n07/khetpaliya`, `dbl/oht/n08-02/jodmi`, `dbl/oht/n14-1/kundaliya`, `dbl/oht/n18/amarpura`, `dbl/oht/n19/kadikhurd`).
- **Auto-Deploy CI/CD**: Pushing to `main` on `orbitengineeringit/GS-2-Scada-DBL` runs `.github/workflows/ci-cd.yml` (`ci` -> `deploy`), executing `/usr/local/bin/deploy-dbl-scada.sh`.

---

## 2. Common Operations

### Check Live Services & Logs
```bash
sudo systemctl status dbl-scada-api nginx mosquitto
sudo journalctl -u dbl-scada-api -f
sudo nginx -t
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

### Verify Health & Telemetry Ingestion
```bash
curl -sS https://srv2229994.hstgr.cloud/health/ready
docker exec supabase-db psql -U postgres -d postgres -c \
  "SELECT oht_id, bucket_at, level_pct_avg, chlorine_mg_l_avg, flow_m3h_avg, sample_count FROM telemetry_minute ORDER BY bucket_at DESC LIMIT 10;"
```

### Access Supabase Studio Securely (SSH Tunnel Only)
Never expose Supabase Studio (`8000`) or Postgres (`5432`) publicly. Tunnel locally from your workstation:
```bash
ssh -L 8000:127.0.0.1:8000 root@189.72.190.138
```
Then open `http://localhost:8000` in your browser and sign in with the dashboard credentials stored in `/opt/supabase/docker/.env`.

### Manual Backup & Restore Drill
Run an on-demand backup:
```bash
sudo /usr/local/bin/backup-scada-db.sh
ls -lh /var/backups/dbl-scada/
```
Restore from a `.sql.gz` archive into a test/recovery database:
```bash
gunzip -c /var/backups/dbl-scada/scada_YYYYMMDDTHHMMSSZ.sql.gz | docker exec -i supabase-db psql -U postgres -d postgres
```

### Rotate SCADA Operator Password or Session Secret
```bash
cd /opt/dbl-scada
PW='NEW_STRONG_PASSWORD' pnpm --filter @dbl-scada/api exec tsx -e "import { hashPassword } from './src/auth/password.js'; console.log(await hashPassword(process.env.PW!));"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Update `SCADA_PASSWORD_HASH` or `SESSION_SECRET` in `/etc/dbl-scada/api.env`, then:
```bash
sudo systemctl restart dbl-scada-api
```

### Telemetry Freshness Thresholds (`LIVE` / `STALE` / `OFFLINE`)
Field RTUs (Hanspur, Khimla, Besala, Khetpaliya, Jodmi, Kundaliya, Amarpura, Kadikhurd) publish telemetry roughly every **30–60 seconds**. To prevent false `STALE` flickering between normal packets, the backend defaults to:
- `FRESHNESS_STALE_SECONDS=180` (3 minutes)
- `FRESHNESS_OFFLINE_SECONDS=600` (10 minutes)

To adjust these thresholds in production, set `FRESHNESS_STALE_SECONDS` and `FRESHNESS_OFFLINE_SECONDS` in `/etc/dbl-scada/api.env` and restart `dbl-scada-api`.

---

## 3. Linking a Custom Domain Later

1. Point your domain's `A` record to `189.72.190.138` (and `AAAA` to `2a02:4780:63:246::1` if applicable).
2. Update `/etc/nginx/sites-available/dbl-scada.conf` `server_name` and issue a Let's Encrypt certificate:
   ```bash
   sudo certbot --nginx -d scada.yourdomain.com
   ```
3. Update `CORS_ORIGIN=https://scada.yourdomain.com` in `/etc/dbl-scada/api.env` and restart:
   ```bash
   sudo systemctl restart dbl-scada-api
   ```
