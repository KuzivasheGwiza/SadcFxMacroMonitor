#!/usr/bin/env bash
# Use an isolated Compose project, ephemeral host ports and no provider credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="sadc-check-$(openssl rand -hex 6)"
export SQL_SA_PASSWORD="Aa9_$(openssl rand -hex 20)"
export APP_PORT=0 SQL_PORT=0 EXCHANGE_RATE_API_KEY=YOUR_API_KEY_HERE
stack() { docker compose --env-file /dev/null -f docker-compose.yml -p "$COMPOSE_PROJECT_NAME" "$@"; }
trap 'stack down --volumes --remove-orphans' EXIT
stack config --quiet
stack up -d --build
base="http://$(stack port analytics-api 8080)"
for attempt in {1..60}; do
  if curl -fs --max-time 5 "$base/health" | jq -e '.status == "healthy"' >/dev/null &&
     curl -fs --max-time 5 "$base/api/v1/fx/latest" |
       jq -e 'map(.pairCode) | sort == ["ZAR/BWP","ZAR/EUR","ZAR/NAD","ZAR/USD","ZAR/ZMW"]' >/dev/null &&
     stack ps --status running --services | grep -qx etl-worker; then
    echo 'API healthy, ETL worker running and all five currency pairs readable from SQL Server.'
    exit 0
  fi
  sleep 3
done
stack ps
echo 'Timed out waiting for warehouse bootstrap.' >&2
exit 1
