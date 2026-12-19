#!/usr/bin/env bash
# Watchdog Scooter Network - v?rifie et red?marre les conteneurs non sains
# ? lancer toutes les minutes via cron : * * * * * /home/server/scooter-network/scripts/watchdog.sh >> /var/log/scooter-watchdog.log 2>&1

set -euo pipefail

COMPOSE_FILE="docker-compose.freedomain.yml"
COMPOSE_DIR="/home/server/scooter-network"
LOG_FILE="/var/log/scooter-watchdog.log"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

cd "$COMPOSE_DIR" || exit 1

# Charger les variables d'environnement
if [ -f deploy.env ]; then
  set -a
  . deploy.env
  set +a
fi

SERVICES="backend frontend caddy db"

for svc in $SERVICES; do
  status=$(docker compose --env-file deploy.env -f "$COMPOSE_FILE" ps --services --filter "name=$svc" --format "{{.Status}}" 2>/dev/null || true)
  
  if echo "$status" | grep -q "healthy"; then
    continue
  fi
  
  if echo "$status" | grep -q "running\|starting\|restarting"; then
    # Conteneur en cours mais pas encore healthy - attendre
    continue
  fi
  
  # Conteneur arr?t? ou en erreur - red?marrer
  log "ALERTE: Service $svc n'est pas sain (statut: $status). Red?marrage..."
  docker compose --env-file deploy.env -f "$COMPOSE_FILE" restart "$svc" >> "$LOG_FILE" 2>&1
  log "Service $svc red?marr?."
done

log "V?rification watchdog termin?e."
