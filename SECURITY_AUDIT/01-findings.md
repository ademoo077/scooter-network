# SECURITY_AUDIT/01-findings.md ? Constats (lecture seule, preuves minimales)

## SN-SEC-001 ? CSP en mode Report-Only uniquement
- S?v?rit? : Moyenne
- Statut : Confirm?
- Fichier : Caddyfile (tous les blocs http/:80/:443) et Caddyfile.https
- Preuve : header `Content-Security-Policy-Report-Only` au lieu de `Content-Security-Policy`. Les politiques ne sont pas appliqu?es, seulement rapport?es.
- Impact : XSS / injection de scripts non bloqu?s c?t? navigateur.
- Donn?es : interface web, sessions, cookies.
- Correction : remplacer `Content-Security-Policy-Report-Only` par `Content-Security-Policy` (apr?s validation en pr?prod).
- Test : curl -I sur https et v?rifier l'en-t?te CSP appliqu?.
- Retour arri?re : repasser en Report-Only.

## SN-SEC-002 ? HTTP public sans redirection forc?e vers HTTPS
- S?v?rit? : ?lev?e
- Statut : Confirm?
- Fichier : Caddyfile (bloc :80 et http://{$DOMAIN})
- Preuve : le bloc :80 fait `reverse_proxy` vers frontend/backend sans `redir https` ; le bloc http://{$DOMAIN} n'impose pas HTTPS.
- Impact : authentification et donn?es m?tier transitoires en clair sur le canal public.
- Correction : ajouter `redir https://{host}{uri} permanent` sur :80 et http://{$DOMAIN}, ou n'exposer que :443.
- Test : curl http://... doit r?pondre 308/301 vers https.
- Retour arri?re : supprimer la r?gle de redirection.

## SN-SEC-003 ? ALLOWED_ORIGINS vide par d?faut (probable)
- S?v?rit? : ?lev?e
- Statut : Probable (? confirmer dans server/auth.ts et server/app.ts)
- Fichier : docker-compose.prod.yml (variable `ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-}`)
- Preuve : valeur par d?faut vide ; absence de liste d'origines autoris?es explicite.
- Impact : origine cross-origin non ma?tris?e pour l'authentification par cookie.
- Correction : d?finir ALLOWED_ORIGINS avec les domaines de production.
- Test : requ?te cross-origin depuis origine non autoris?e doit ?tre rejet?e.

## SN-SEC-004 ? Lien APK public pr?c?demment accessible (rem?di?)
- S?v?rit? : ?lev?e (pass?) / Informationnelle (?tat actuel)
- Statut : Confirm? (?tat actuel corrig?)
- Fichier : server/app.ts (routes publiques retir?es), server/routes/adminRoutes.ts (routes /mobile/apk prot?g?es requireAuth + requireRole('admin'))
- Preuve : v?rification live ? acc?s non authentifi? retourne 401 `UNAUTHENTICATED` ; admin authentifi? retourne 200.
- Impact : nul apr?s correction ; zuvor tout le monde pouvait t?l?charger l'APK.
- Correction appliqu?e : routes d?plac?es sous /api/mobile/apk prot?g?es par authentification admin.
- Test : curl sans session ? 401 ; avec cookie admin ? 200.
- Retour arri?re : restaurer les routes publiques dans server/app.ts.

## SN-SEC-005 ? Fichier ops.sh non suivi (hors p?rim?tre Git)
- S?v?rit? : Faible
- Statut : Informationnel
- Fichier : ops.sh (untracked)
- Preuve : `git status -sb` affiche `?? ops.sh`.
- Impact : script d'exploitation hors versionning, risque de divergence.
- Correction : int?grer dans Git ou supprimer si inutile.
- Test : git status propre.

## SN-SEC-006 ? bn.lock pr?sent mais lock actif non confirm?
- S?v?rit? : Faible
- Statut : ? v?rifier
- Fichier : bun.lock ? la racine ; package-lock.json pr?sent
- Preuve : coexistence de deux lockfiles ; package.json ? inspecter.
- Impact : incertitude sur l'arbre de d?pendances r?ellement install? et audit?.
- Correction : confirmer le gestionnaire de d?pendances et le lockfile de r?f?rence.
- Test : `npm ls` / `bun --version` selon le gestionnaire.

## ?l?ments n?cessitant une v?rification humaine
- Quel fichier Compose est r?ellement lanc? en production (ps ne le dit pas).
- Valeurs et rotation des secrets dans deploy.env/.env (non lus).
- Pr?sence d'utilisateurs connect?s et fen?tres de maintenance.
- Cible de d?ploiement des fichiers Caddyfile mont?s.
