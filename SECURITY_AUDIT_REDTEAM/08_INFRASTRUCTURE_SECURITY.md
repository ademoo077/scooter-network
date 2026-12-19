# 08_INFRASTRUCTURE_SECURITY.md

## Docker et conteneurs
- Backend : utilisateur `1000:1000`, `cap_drop: ALL`, `no-new-privileges: true`.
- Frontend : `cap_drop: ALL`, `no-new-privileges: true`.
- Caddy : `caddy:2-alpine`, ports `80:80`, `443:443`, `443:443/udp`.
- DB : `postgres:16-alpine`, volume `./data/postgres`, non expos?e.
- Healthchecks : backend (`/api/health`), DB (`pg_isready`).

## Reverse proxy Caddy
- `trusted_proxies static private_ranges`.
- Headers : `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy-Report-Only`.
- `:443` : HSTS `max-age=31536000`, TLS auto-sign?.
- `:80` : redirection `301` vers HTTPS (? passer en `308`).

## TLS et certificats
- `:443` : `/certs/cert.pem` + `/certs/key.pem` (auto-sign?s, LAN uniquement).
- Tailscale Funnel : `https+insecure://127.0.0.1:8443` (cert auto-sign? accept?).
- Conflit de port 443 entre Caddy (8443 mapped) et Funnel (443 direct).

## Sauvegardes
- Script `server/backup.ts` pr?sent (non examin? en d?tail en Phase 0).
- Aucune sauvegarde chiffr?e confirm?e ? ce stade.

## Secrets
- `deploy.env` et `.env` pr?sents mais non lus (contenu masqu?).
- `JWT_SECRET`, `ANALYTICS_SALT`, `POSTGRES_PASSWORD`, `ADMIN_INITIAL_PASSWORD`, `GEMINI_API_KEY`, `DUCKDNS_TOKEN` inject?s via variables d'environnement.

Aucune modification de firewall, DNS, VPN ou Tailscale n'a ?t? r?alis?e pendant cette phase.
