# SECURITY_AUDIT/02-remediation-plan.md

## Priorit?s
P0 : SN-SEC-002 HTTP non chiffr? (redir :80 et http://{$DOMAIN} vers HTTPS)
P1 : SN-SEC-001 CSP Report-Only -> CSP appliqu?e
P1 : SN-SEC-003 ALLOWED_ORIGINS par d?faut vide
P2 : audit RBAC/IDOL toutes routes sensibles
P2 : uploads (MIME, taille, nom al?atoire, hors racine web)
P2 : WebSocket auth + r?vocation
P3 : lockfile unique, d?pendances, sauvegardes chiffr?es

## Corrections propos?es (branche d?di?e, pas encore en prod)
1. Caddyfile : blocs :80 et http://{$DOMAIN} ajoutent `redir https://{host}{uri} permanent`
2. Caddyfile : remplacer `Content-Security-Policy-Report-Only` par `Content-Security-Policy`
3. docker-compose.prod.yml : `ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-https://{$DOMAIN}}` (? valider)
4. Code : inventaire RBAC/IDOL sur routes anomalies, utilisateurs, photos, notifications, exports
5. Code : uploads authentifi?s avant traitement, limites, magic bytes
6. Code : WebSocket auth handshake + r?vocation

## D?ploiement
- Pas de red?marrage ni de `docker compose up` sans validation explicite de l'utilisateur.
- Pr?sentation du `git diff` avant tout commit sur main.
