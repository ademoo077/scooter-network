# 🏢 Déploiement sur le réseau local (LAN) — 192.168.100.0/24

Objectif : rendre la plateforme accessible **depuis tous les appareils de votre réseau**
(téléphones, tablettes, autres PC) à l'adresse :

```
http://192.168.100.12
```

> Le PC serveur possède actuellement l'adresse **192.168.100.12** sur le Wi‑Fi.
> Aucune ouverture vers Internet n'est nécessaire : tout reste interne.

```
Réseau 192.168.100.0/24
   │
   ├─ Téléphone / autre PC ──▶ http://192.168.100.12
   │
   └─ PC serveur (192.168.100.12)
        └─ Docker
           ├─ frontend (Nginx, port 80)  ◀── point d'entrée LAN
           ├─ backend  (API, interne)
           └─ db       (PostgreSQL, interne, non exposée)
```

---

## 1. Configuration et démarrage

Copiez d'abord `deploy.env.example` en `deploy.env` et renseignez `POSTGRES_PASSWORD`, `JWT_SECRET`, `ANALYTICS_SALT` (`openssl rand -hex 32`) et `ADMIN_INITIAL_PASSWORD` (mot de passe provisoire robuste).

```powershell
.\deploy-lan.ps1
```

Ou manuellement :

```powershell
docker compose down
docker compose --env-file deploy.env -f docker-compose.lan.yml up -d --build
```

Les services sont en `restart: unless-stopped` : ils redémarrent seuls après un plantage.

Vérifier l'état :

```powershell
docker compose -f docker-compose.lan.yml ps
```

---

## 2. Autoriser l'accès depuis les autres appareils (pare-feu Windows)

Le Wi‑Fi est actuellement classé **« Public »** par Windows, ce qui peut bloquer les connexions
entrantes. Dans **PowerShell en administrateur** (clic droit → « Exécuter en tant qu'administrateur ») :

```powershell
New-NetFirewallRule -DisplayName "Scooter LAN HTTP 80" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Any
```

> 💡 Pour plus de sécurité, vous pouvez passer le réseau Wi‑Fi en « Privé »
> (Paramètres → Réseau et Internet → Wi‑Fi → Propriétés → Profil réseau : Privé),
> puis limiter la règle au profil `Private`.

---

## 3. Tester

Depuis un autre appareil connecté au même Wi‑Fi :

1. Ouvrez <http://192.168.100.12>
2. Vérifiez l'API : <http://192.168.100.12/api/health> → `{"ok":true,"db":"postgresql",...}`
3. Connectez-vous : identifiant `admin`, avec le mot de passe défini dans `ADMIN_INITIAL_PASSWORD` (un changement immédiat est exigé à la première connexion).

Depuis le PC serveur, vous pouvez aussi tester en local : <http://localhost>.

---

## 4. Garder une adresse IP stable (recommandé)

Si le PC redémarre, le modem peut lui attribuer une autre adresse (ex. `192.168.100.23`).
Pour que l'URL `http://192.168.100.12` reste valable :

- Dans l'interface du modem, réservez l'adresse `192.168.100.12` pour la carte Wi‑Fi du PC
  (**DHCP Reservation / Bail statique**), **ou**
- Configurez une IP statique sur la carte Wi‑Fi du PC.

Pour connaître l'IP actuelle :

```powershell
ipconfig
```

---

## 5. Limites du mode LAN (HTTP)

- **Géolocalisation automatique du navigateur** : les navigateurs n'autorisent la géolocalisation
  qu'en **HTTPS** (ou sur `localhost`). En HTTP sur le LAN, la position GPS du navigateur ne sera
  pas disponible. Vous pouvez toujours **saisir/localiser manuellement** l'adresse : le géocodage
  est fait côté serveur et fonctionne.
- **Pas d'accès depuis Internet** : c'est voulu. Pour un accès public, utilisez
  `docker-compose.prod.yml` + Caddy + DuckDNS (voir `DEPLOY_MODEM.md`).
- Le PC doit rester allumé pour que le service soit disponible sur le réseau.

---

## 6. Commandes utiles

```powershell
# État
docker compose -f docker-compose.lan.yml ps

# Logs
docker compose -f docker-compose.lan.yml logs -f backend frontend

# Redémarrer
docker compose -f docker-compose.lan.yml restart

# Arrêter (les données restent dans ./data)
docker compose -f docker-compose.lan.yml down

# Reconstruire après une mise à jour du code
docker compose -f docker-compose.lan.yml up -d --build
```

---

## 7. Sauvegarde des données et permissions

Tout est stocké dans le dossier `data/` :

- `data/postgres` : base de données
- `data/uploads` : photos avant/après (propriétaire UID `1000:1000` sur Linux : `sudo chown -R 1000:1000 ./data/uploads`)

Planifiez une sauvegarde quotidienne à chaud (`pg_dump` + `./data/uploads`) et copiez-la **hors du PC serveur** :

```powershell
$date = Get-Date -Format "yyyy-MM-dd"
docker compose --env-file deploy.env -f docker-compose.lan.yml exec -T db pg_dump -U wilaya -Fc wilaya_anomalies > ".\backups\db-$date.dump"
Compress-Archive -Path .\data\uploads -DestinationPath ".\backups\uploads-$date.zip" -Force
```

---

## 8. Passer plus tard en accès Internet (optionnel)

```powershell
docker compose -f docker-compose.lan.yml down
# puis suivre DEPLOY_MODEM.md
```
