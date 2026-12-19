#!/usr/bin/env bash
# Scooter Network - watchdog de la pile active (freedomain / Tailscale Funnel)
# Cron (toutes les minutes) :
#   * * * * * /home/server/scooter-network/scripts/watchdog.sh >> /home/server/scooter-network/logs/watchdog.log 2>&1
set -uo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-/home/server/scooter-network}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.freedomain.yml}"
ENV_FILE="${ENV_FILE:-deploy.env}"
LOG_FILE="${LOG_FILE:-$COMPOSE_DIR/logs/watchdog.log}"
LOCK_FILE="${WATCHDOG_LOCK_FILE:-/tmp/scooter-watchdog.lock}"

mkdir -p "$(dirname "$LOG_FILE")"
log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG_FILE"; }

# Empeche deux executions simultanees (cron chaque minute + manuel).
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  exit 0
fi

cd "$COMPOSE_DIR" || { log "ERREUR: repertoire introuvable: $COMPOSE_DIR"; exit 1; }
if [ ! -f "$ENV_FILE" ]; then
  log "ERREUR: fichier d'environnement introuvable: $ENV_FILE"
  exit 1
fi

compose=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")
SERVICES=$("${compose[@]}" config --services 2>/dev/null)
if [ -z "$SERVICES" ]; then
  log "ERREUR: impossible de lire la configuration compose ($COMPOSE_FILE)"
  exit 1
fi

inspect_field() {
  docker inspect --format "$1" "$2" 2>/dev/null || echo unknown
}

for svc in $SERVICES; do
  cid=$("${compose[@]}" ps -q "$svc" 2>/dev/null | head -n1)
  if [ -z "$cid" ]; then
    log "ALERTE: $svc sans conteneur. Recreation..."
    if "${compose[@]}" up -d "$svc" >> "$LOG_FILE" 2>&1; then
      log "INFO: $svc recree."
    else
      log "ECHEC: recreation de $svc impossible."
    fi
    continue
  fi

  state=$(inspect_field '{{.State.Status}}' "$cid")
  health=$(inspect_field '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid")

  case "$state:$health" in
    running:healthy|running:starting|running:none)
      # Service sain (ou sans healthcheck et en cours d'execution).
      ;;
    running:unhealthy|exited:*|dead:*|created:*|restarting:*)
      log "ALERTE: $svc etat=$state sante=$health. Redemarrage..."
      if "${compose[@]}" restart "$svc" >> "$LOG_FILE" 2>&1; then
        log "INFO: $svc redemarre."
      else
        log "ECHEC: redemarrage de $svc impossible."
      fi
      ;;
    *)
      log "ALERTE: $svc etat inattendu ($state/$health), intervention manuelle requise."
      ;;
  esac
done
