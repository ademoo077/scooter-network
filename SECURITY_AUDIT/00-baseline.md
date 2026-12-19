# SECURITY_AUDIT/00-baseline.md ? ?tat initial (lecture seule)

## 1. D?p?t et version
- D?p?t : /home/server/scooter-network
- Branche active : main (suivi origin/main)
- Commit d?ploy?/inspect? : 9938ab0 fix: keep mobile APK private during development
- Untracked : ops.sh

## 2. Syst?me h?te
- OS : Ubuntu 26.04.1 LTS (Resolute Raccoon)
- Docker : 29.10.0 ; Docker Compose : v5.7.2
- Disque / : 915G, 8% utilis? ; RAM 29 Gi (6,8 Gi utilis?e)

## 3. Conteneurs pertinents Scooter Network
- scooter-backend-1 (scooter-backend, Up 30h, healthy, port 3000 interne)
- scooter-frontend-1 (scooter-frontend, Up 30h, port 8080 interne)
- scooter-caddy-1 (caddy:2-alpine, Up 42h, ports 80/443/443udp publi?s)
- scooter-db-1 (postgres:16-alpine, Up 2j, healthy, port 5432 interne)

## 4. Fichiers de configuration actifs
- docker-compose.freedomain.yml (montage ./Caddyfile, ports 80/443 caddy)
- docker-compose.prod.yml (backend DB, uploads, apk, caddy)
- Caddyfile (actif : blocs http://{$DOMAIN}, :443 auto-sign?, :80 sans redirection forc?e)
- Caddyfile.https (existe, pas forc?ment mont?)
- deploy.env, .env, deploy.env.example (contenu non affich?)

## 5. D?pendances d?tect?es
- package.json, package-lock.json, bun.lock (bun.lock pr?sent mais non confirm? comme lock actif)

## 6. ?l?ments non v?rifiables ? ce stade
- Valeurs des secrets deploy.env/.env (non lus)
- Quelle variante Compose est r?ellement lanc?e (ps montre les conteneurs mais pas le fichier utilis?)
- Pr?sence effective d'utilisateurs connect?s
- Fen?tres de maintenance autoris?es
