# 02_ARCHITECTURE_AND_ATTACK_SURFACE.md

## 1. Architecture globale

```
[Utilisateur / Inspecteur]
         |
         v (Tailscale Funnel / Internet)
   [Caddy 2-alpine] :80 / :443 / :443udp
         |
   reverse_proxy
         |
   +------+------+
   |      |      |
 Backend  Frontend  Caddy Admin
 :3000    :8080     :2019
   |      |
   v      v
PostgreSQL:5432 (interne, non expos?e)
```

## 2. Composants et versions

| Composant | Technologie | Version | Exposition |
|-----------|-------------|---------|------------|
| Backend | Express + TypeScript | 4.21.2 | Interne (:3000) |
| Frontend | React + Vite | 19 / 8.3.0 | Interne (:8080) |
| Mobile | Expo / React Native | 52 / 0.76.7 | Tailscale Funnel |
| DB | PostgreSQL | 16-alpine | Interne (:5432) |
| Proxy | Caddy | 2-alpine | 80/443 publi?s |
| Auth | JWT + cookie | bcryptjs + jsonwebtoken | `/api/auth/*` |
| Temps r?el | ws | 8.23.1 | `/api/telemetry/ws` |

## 3. Endpoints identifi?s (lecture seule)

### Authentification
- `POST /api/auth/login` ? rate-limit 300/15min par IP
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/change-password`
- `POST /api/auth/bootstrap`

### Anomalies
- `GET /api/anomalies` ? filtr? par scope (CA + commune)
- `GET /api/anomalies/:id`
- `POST /api/anomalies` ? cr?ation
- `PATCH /api/anomalies/:id` ? modification
- `POST /api/anomalies/:id/photos` ? upload (multer, 12 Mo)
- `GET /api/photos/:id` ? lecture photo

### Administration
- `GET /api/admin/*` ? routes admin (r?les, utilisateurs, sections, etc.)
- `GET /api/admin/mobile-apk/info` ? info APK (admin uniquement)
- `POST /api/admin/mobile-apk` ? upload APK (admin uniquement)

### T?l?m?trie / WebSocket
- `WS /api/telemetry/ws` ? handshake authentifi?, origin v?rifi?

### R?f?rentiel / Geo / Notifications
- `GET /api/geo/search` ? recherche adresse
- `GET /api/referentiel/*` ? domaines, sous-types, EPIC
- `GET /api/notifications/*` ? notifications utilisateur

## 4. R?les et p?rim?tres

| R?le | P?rim?tre | Source |
|------|-----------|--------|
| `admin` | Toutes les CA et communes | `scope.all = true` |
| `chef_section` | CA + communes assign?es + scooters de la section | `assignments` table |
| `scooter` | CA + communes assign?es personnelles | `assignments` table |

Le contr?le territorial utilise le **couple (circonscription, commune)** ensemble via `isLocationInScope()`.

## 5. Surface d'attaque

1. **CORS** : `ALLOWED_ORIGINS` vide par d?faut, fallback sur `APP_URL` + host courant.
2. **CSP** : `Report-Only` uniquement, non appliqu?e.
3. **TLS** : Certificats auto-sign?s sur `:443` ; conflit de port 443 avec Tailscale Funnel.
4. **Mobile** : URL serveur forc?e (positif), stockage SecureStore, permissions GPS background.
5. **Upload** : Multer memory storage, 12 Mo, validation magic bytes + Sharp.
6. **WebSocket** : Handshake authentifi?, origin v?rifi?, r?vocation ? confirmer.
7. **Infrastructure** : Serveur multi-tenant (Coolify, Plane, Portainer, etc. sur le m?me h?te).

Aucun secret n'a ?t? affich?.
