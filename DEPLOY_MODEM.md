# 🌍 Déploiement gratuit via votre modem (port forwarding)

Ce guide met la plateforme **en ligne, accessible depuis Internet, gratuitement**, en utilisant
votre PC + votre modem. Le HTTPS est automatique (certificat Let's Encrypt gratuit) grâce au
domaine gratuit **DuckDNS**.

```
Internet ──▶ Votre IP publique ──▶ Modem (ports 80/443 redirigés) ──▶ PC Windows
                                                                      └─ Docker
                                                                         ├─ caddy     (HTTPS + routage)
                                                                         ├─ frontend  (React/Nginx)
                                                                         ├─ backend   (Express + WebSocket)
                                                                         └─ db        (PostgreSQL, non exposée)
```

> ⚠️ **Le PC doit rester allumé et connecté** pour que le site soit accessible.
> C'est le compromis du « gratuit » (par rapport à une VM cloud louée).

---

## Prérequis

- Le projet est sur ce PC (dossier `scooter`).
- **Docker Desktop** installé et démarré.
- Accès à l'interface d'administration de votre modem (généralement `192.168.1.1`).
- Un compte gratuit **DuckDNS** (connexion via Google/GitHub/Reddit/Twitter).

---

## Étape 0 — Vérifier que le port forwarding est possible (important : CGNAT)

Certains FAI (dont parfois Algérie Télécom) placent les abonnés derrière un **CGNAT** : dans ce cas
le port forwarding **ne peut pas fonctionner**.

1. Ouvrez l'interface du modem et relevez l'**adresse IP WAN** (page « État », « Status » ou « WAN »).
2. Ouvrez <https://ifconfig.me> (ou « Quelle est mon IP ») et notez l'IP publique affichée.

Comparez :
- ✅ **Les deux IP sont identiques** → le port forwarding est possible, continuez.
- ❌ **Elles sont différentes**, ou l'IP WAN commence par `10.`, `100.64.` à `100.127.`, `172.16.` à `172.31.`, `192.168.` → vous êtes en **CGNAT**. Le port forwarding ne marchera pas.
  Dans ce cas, passez à la **solution de secours** en bas de ce guide (Cloudflare Tunnel, gratuit aussi).

---

## Étape 1 — Créer votre nom de domaine gratuit (DuckDNS)

1. Allez sur <https://www.duckdns.org> et connectez-vous.
2. Dans **Add domain**, saisissez un nom, ex. `scooter-alger`, puis **add domain**.
   → votre domaine sera `scooter-alger.duckdns.org`.
3. En haut de la page, copiez le **token** (une longue chaîne).
4. Laissez l'IP actuelle : le conteneur `duckdns` la mettra à jour automatiquement.

---

## Étape 2 — Créer le fichier de configuration `deploy.env`

Dans le dossier du projet, copiez le modèle puis éditez-le :

```powershell
Copy-Item deploy.env.example deploy.env
notepad deploy.env
```

Renseignez au minimum :

| Variable | Valeur |
|---|---|
| `DOMAIN` | `scooter-alger.duckdns.org` |
| `DUCKDNS_SUBDOMAIN` | `scooter-alger` |
| `DUCKDNS_TOKEN` | le token copié à l'étape 1 |
| `ADMIN_EMAIL` | votre e-mail (pour Let's Encrypt) |
| `POSTGRES_PASSWORD` | mot de passe fort (doit correspondre au volume existant ou être mis à jour via `ALTER USER`) |
| `JWT_SECRET` | chaîne aléatoire ≥ 64 caractères (voir commande ci-dessous) |
| `ANALYTICS_SALT` | chaîne aléatoire ≥ 64 caractères distincte de `JWT_SECRET` (obligatoire en production) |
| `ADMIN_INITIAL_PASSWORD` | mot de passe initial robuste (changement obligatoire à la première connexion) |
| `GEMINI_API_KEY` | votre clé Gemini (optionnel) |

Générer `JWT_SECRET` et `ANALYTICS_SALT` (PowerShell ou Linux `openssl rand -hex 32`) :

```powershell
[Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

> 🔒 `deploy.env` contient des secrets : il est déjà exclu de Git (`.gitignore`) et de l'image Docker (`.dockerignore`).

---

## Étape 3 — Autoriser les ports dans le pare-feu Windows

Ouvrez **PowerShell en administrateur** (clic droit → « Exécuter en tant qu'administrateur ») et lancez :

```powershell
New-NetFirewallRule -DisplayName "Scooter HTTP 80"  -Direction Inbound -Protocol TCP -LocalPort 80  -Action Allow
New-NetFirewallRule -DisplayName "Scooter HTTPS 443" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
New-NetFirewallRule -DisplayName "Scooter HTTPS 443 UDP" -Direction Inbound -Protocol UDP -LocalPort 443 -Action Allow
```

---

## Étape 4 — Configurer le port forwarding sur le modem

1. Trouvez l'**IP locale du PC** :
   ```powershell
   ipconfig
   ```
   Notez l'« Adresse IPv4 » de votre carte (ex. `192.168.1.42`).
   > 💡 Conseil : dans le modem, réservez cette IP pour ce PC (bail DHCP statique) afin qu'elle ne change pas.
2. Dans le modem, ouvrez la section **Port Forwarding / Virtual Server / NAT / Redirection de ports**.
3. Créez deux règles :

   | Service | Port externe | Port interne | IP interne | Protocole |
   |---|---|---|---|---|
   | HTTP  | 80  | 80  | `192.168.1.42` (votre PC) | TCP |
   | HTTPS | 443 | 443 | `192.168.1.42` (votre PC) | TCP |

4. Enregistrez / appliquez.

> ⚠️ Si votre FAI **bloque le port 80**, le certificat HTTPS ne pourra pas être obtenu.
> Testez après l'étape 5 avec un vérificateur de ports en ligne ; voir le dépannage plus bas.

---

## Étape 5 — Lancer la pile de production

Arrêtez d'abord la pile de développement (elle utilise le port 80) :

```powershell
docker compose down
```

Puis lancez la production :

```powershell
.\deploy.ps1
```

Ou manuellement :

```powershell
docker compose --env-file deploy.env -f docker-compose.prod.yml up -d --build
```

Le premier lancement construit les images (quelques minutes). Caddy obtient ensuite le certificat
HTTPS automatiquement (attendez 30–90 secondes).

---

## Étape 6 — Vérifier

1. Ouvrez <https://votre-nom.duckdns.org> → l'application doit s'afficher en **HTTPS** (cadenas).
2. Vérifiez l'API : <https://votre-nom.duckdns.org/api/health> → `{"ok":true,"db":"postgresql",...}`.
3. Connectez-vous avec le compte admin :
   - Identifiant : `admin`
   - Mot de passe : celui défini dans `ADMIN_INITIAL_PASSWORD` (changement exigé dès la première connexion).

Afficher l'état et les logs :

```powershell
docker compose --env-file deploy.env -f docker-compose.prod.yml ps
docker compose --env-file deploy.env -f docker-compose.prod.yml logs -f caddy backend
```

---

## Étape 7 — Garder le serveur toujours en ligne

Les conteneurs sont en `restart: unless-stopped` : ils redémarrent seuls après un plantage.
Pour survivre à un redémarrage du PC :

1. **Docker Desktop** → Settings → General → cocher **« Start Docker Desktop when you sign in »**.
2. **Alimentation Windows** → Options d'alimentation → « Jamais » pour la mise en veille (écran et PC).
3. Configurer le PC pour démarrer automatiquement après une coupure de courant (BIOS : « Restore on AC Power Loss » = Power On), si disponible.
4. Optionnel : créer un raccourci vers `deploy.ps1` dans le démarrage Windows (`shell:startup`).

---

## Dépannage

| Problème | Cause probable | Solution |
|---|---|---|
| `https://...` ne répond pas | Ports non redirigés / pare-feu | Vérifiez étapes 3 et 4 ; testez avec un vérificateur de ports en ligne |
| Page « trop de redirections » ou erreur de certificat | Caddy n'a pas pu obtenir le certificat (port 80 bloqué) | Voir « Port 80 bloqué » ci-dessous |
| `ERR_CONNECTION_REFUSED` | Conteneurs arrêtés | `docker compose --env-file deploy.env -f docker-compose.prod.yml ps` puis relancer `.\deploy.ps1` |
| Erreur `bind: address already in use` | La pile de dev tourne encore (port 80) | `docker compose down` puis relancer la prod |
| L'IP publique change souvent | IP dynamique | C'est le rôle du conteneur `duckdns` ; il met à jour DNS toutes les 5 min |
| Connexion admin impossible après changement de mot de passe | Ancienne base conservée | Voir « Réinitialiser le mot de passe admin » ci-dessous |

### Port 80 bloqué par le FAI

Let's Encrypt vérifie le domaine via le port 80. S'il est bloqué :
- Option A (recommandée) : utiliser **Cloudflare Tunnel** (voir solution de secours) — aucun port à ouvrir.
- Option B : accumulateur DNS-01 de DuckDNS (nécessite une image Caddy personnalisée).

### CGNAT (port forwarding impossible)

Utilisez **Cloudflare Tunnel** : gratuit, aucun port à ouvrir, donne une URL HTTPS publique
(`https://...trycloudflare.com` ou votre domaine). Il faut laisser le PC allumé.

### Réinitialiser le mot de passe admin

Le mot de passe `ADMIN_INITIAL_PASSWORD` ne s'applique qu'à la **création** du premier admin.
Pour le changer ensuite, connectez-vous puis utilisez le changement de mot de passe dans l'interface.
En cas de blocage total, vous pouvez réinitialiser l'accès directement via la base PostgreSQL.

### Revenir à la pile de développement

```powershell
docker compose --env-file deploy.env -f docker-compose.prod.yml down
docker compose up -d
```

---

## Sécurité et sauvegardes (lecture recommandée)

- Le site étant public, **changez le mot de passe admin** après la première connexion.
- Utilisez un `JWT_SECRET` et un `ANALYTICS_SALT` longs et aléatoires (jamais ceux du modèle).
- La base PostgreSQL n'est **pas** exposée à Internet (aucun port publié).
- Les conteneurs `backend` (UID `1000`) et `frontend` (`nginx-unprivileged`, port `8080`) tournent sans privilèges (`cap_drop: ALL`, `no-new-privileges`). Sur Linux, vérifiez avant démarrage :
  ```bash
  mkdir -p ./data/uploads && sudo chown -R 1000:1000 ./data/uploads
  ```
- **Sauvegarde quotidienne + copie hors serveur** : planifiez chaque jour (Planificateur de tâches Windows ou `cron` Linux) un `pg_dump` + archive de `./data/uploads` (ou `docker compose exec -T backend npm run backup`) et copiez l'archive **hors du serveur** (disque externe, NAS ou stockage cloud chiffré) :
  ```powershell
  # Exemple sauvegarde à chaud PostgreSQL + photos
  $date = Get-Date -Format "yyyy-MM-dd"
  docker compose --env-file deploy.env -f docker-compose.prod.yml exec -T db pg_dump -U wilaya -Fc wilaya_anomalies > ".\backups\db-$date.dump"
  Compress-Archive -Path .\data\uploads -DestinationPath ".\backups\uploads-$date.zip" -Force
  ```
- Gardez l'OS et Docker à jour.

---

## Commandes utiles

```powershell
# Démarrer / mettre à jour
docker compose --env-file deploy.env -f docker-compose.prod.yml up -d --build

# Voir l'état
docker compose --env-file deploy.env -f docker-compose.prod.yml ps

# Voir les logs
docker compose --env-file deploy.env -f docker-compose.prod.yml logs -f caddy backend

# Redémarrer
docker compose --env-file deploy.env -f docker-compose.prod.yml restart

# Arrêter (les données restent dans ./data)
docker compose --env-file deploy.env -f docker-compose.prod.yml down
```
