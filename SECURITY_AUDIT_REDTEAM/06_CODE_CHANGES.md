# 06_CODE_CHANGES.md

## Modifications d?j? committ?es (commit 8dcc127, branche merg?e sur main)

### Fichier : `Caddyfile`
- Port `:80` : suppression du proxy HTTP en clair, remplacement par `redir https://{host}{uri} permanent`.
- Suppression des headers inutiles sur `:80`.

### Fichier : `server/app.ts`
- Retrait des routes publiques `/api/mobile/apk/info` et `/api/mobile/apk`.

### Fichier : `server/routes/adminRoutes.ts`
- Ajout des routes `/mobile/apk/info` et `/mobile/apk` prot?g?es par `requireAuth` + `requireRole('admin')`.

### Fichier : `mobile-app/src/components/LoginScreen.tsx`
- Suppression du champ ? Adresse du serveur API ?.

### Fichier : `mobile-app/src/utils/api.ts`
- Ajout de `DEFAULT_SERVER_URL = 'https://scooter-network.tail9ac582.ts.net'`.
- `hydrateAuthStorage()` supprime toute URL stock?e et force la valeur par d?faut.

### Fichier : `mobile-app/app.json`
- `extra.defaultApiUrl` = `https://scooter-network.tail9ac582.ts.net`.

### Fichier : `mobile-app/src/components/PlatformSidebar.tsx`
- Suppression de l'import et de l'affichage `MobileApkCard`.

### Fichier : `mobile-app/src/components/ScooterWorkspace.tsx`
- Suppression de l'import et de l'affichage `MobileApkCard` dans l'onglet Profil.

### Fichier : `mobile-app/src/components/AdminOptionsPanel.tsx`
- Suppression de l'import et de l'affichage `AdminMobileApkPanel`.

## Modifications ? venir (en attente d'autorisation)
- Caddyfile : CSP appliqu?e (non Report-Only).
- deploy.env : `ALLOWED_ORIGINS` explicite.
- Caddyfile : HSTS + redirection 308 sur `:80`.

Aucun secret n'a ?t? committ?.
