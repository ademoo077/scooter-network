# 07_SECURITY_TESTS.md

## Tests ? impl?menter (staging uniquement, donn?es synth?tiques)

### Authentification et sessions
- [ ] Tentative de login avec mauvais mot de passe (verrouillage apr?s N ?checs).
- [ ] Cookie Secure/HttpOnly/SameSite en production.
- [ ] Logout r?voque la session (cookie invalid?, JWT jti blacklist?).
- [ ] CSRF : requ?te cross-origin avec cookie rejet?e.

### Autorisation (RBAC / IDOR)
- [ ] Admin acc?de aux ressources de toute CA.
- [ ] Chef de section ne lit PAS une autre CA.
- [ ] Scooter ne lit PAS les donn?es d'un autre scooter.
- [ ] Remplacement d'ID d'anomalie ne permet pas le contournement.
- [ ] Commune associ?e ? une autre CA ne passe pas le contr?le territorial.

### API et upload
- [ ] Fichier non-image refus? (MIME + magic bytes).
- [ ] Image trop grande refus?e (> 12 Mo).
- [ ] Path traversal dans le nom de fichier bloqu?.
- [ ] Utilisateur non authentifi? rejet? avant traitement co?teux.

### WebSocket
- [ ] Token invalide refus? au handshake.
- [ ] Session expir?e refus?e.
- [ ] Session r?voqu?e : socket ferm?.
- [ ] ?v?nement d'une autre zone jamais envoy?.

### Infrastructure
- [ ] HTTP `:80` redirige vers HTTPS (308).
- [ ] PostgreSQL inaccessible depuis Internet.
- [ ] Backend non expos? publiquement.
- [ ] En-t?tes de s?curit? appliqu?s (CSP, HSTS, X-Content-Type-Options).

Chaque test doit pr?ciser : objectif, composant, pr?conditions, compte synth?tique, r?sultat attendu, r?sultat observ?, statut PASS/FAIL, risque associ?.

Aucun test destructif sur la production.
