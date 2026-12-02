#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/dbl-scada"
HEALTH_URL="http://127.0.0.1:3001/health/ready"

echo "[deploy] Starting DBL Gandhisagar WebSCADA deployment..."
cd "${APP_DIR}"

# Fetch & fast-forward/reset cleanly to origin/main
git fetch origin main
git reset --hard origin/main

# Install dependencies & build all packages (contracts -> api + web)
pnpm install --frozen-lockfile
pnpm --filter @dbl-scada/contracts build
pnpm build

# Restart backend service & reload Nginx (permitted via /etc/sudoers.d/scada-deploy)
sudo /bin/systemctl restart dbl-scada-api
sudo /bin/systemctl reload nginx

# Wait up to 30 seconds for backend readiness probe
for i in $(seq 1 15); do
  if curl -fsS "${HEALTH_URL}" | grep -q '"ready":true'; then
    echo "[deploy] Health check passed on attempt ${i}."
    exit 0
  fi
  sleep 2
done

echo "[deploy] ERROR: ${HEALTH_URL} did not become ready in time!"
sudo /bin/journalctl -u dbl-scada-api -n 30 --no-pager || true
exit 1
