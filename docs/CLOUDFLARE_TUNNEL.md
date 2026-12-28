# Domaine env-réseaux.app via Cloudflare Tunnel

L'application est publiée sur `https://env-réseaux.app` (forme DNS : `xn--env-rseaux-f7a.app`) et `www.env-réseaux.app` par un tunnel Cloudflare. L'adresse Tailscale Funnel reste disponible en parallèle.

## Fonctionnement

`docker-compose.cloudflared.yml` lance `cloudflared` sur le réseau `scooter_default` et transmet les requêtes à `http://caddy:443`.

Les fichiers sensibles restent hors du dépôt, dans `/home/server/.cloudflared/runtime/` :

- `credentials.json` : identifiants du tunnel ;
- `config.yml` : règles d'acheminement.

```yaml
tunnel: <identifiant-du-tunnel>
credentials-file: /etc/cloudflared/credentials.json
ingress:
  - hostname: xn--env-rseaux-f7a.app
    service: http://caddy:443
  - hostname: www.xn--env-rseaux-f7a.app
    service: http://caddy:443
  - service: http_status:404
```

Dans Cloudflare, les enregistrements DNS de la racine et de `www` sont des CNAME proxifiés vers `<identifiant-du-tunnel>.cfargotunnel.com`. Pour un domaine accentué, `cloudflared tunnel route dns` peut doubler le suffixe : vérifiez les enregistrements créés.

## Configuration de l'application

Dans `deploy.env` :

```
APP_URL=https://xn--env-rseaux-f7a.app
ALLOWED_ORIGINS=https://www.xn--env-rseaux-f7a.app,https://scooter-network.tail9ac582.ts.net
```

## Exploitation

```bash
docker compose -f docker-compose.cloudflared.yml up -d
docker logs --tail 50 scooter-tunnel-cloudflared-1
```

L'offre gratuite de Cloudflare limite chaque envoi à 100 Mo. Pour un fichier plus volumineux, utilisez l'adresse Tailscale.
