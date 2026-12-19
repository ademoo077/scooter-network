# 10_RESIDUAL_RISKS.md

## Risques r?siduels apr?s correctifs appliqu?s

| Risque | S?v?rit? | Commentaire |
|--------|----------|-------------|
| CSP non appliqu?e (Report-Only) | Moyenne | XSS possible si ressources inline/externes non list?es |
| ALLOWED_ORIGINS vide | ?lev?e | Origine cross-origin non explicitement ma?tris?e |
| Certificats auto-sign?s | Moyenne | Avertissements navigateur LAN |
| Conflit TLS port 443 | Faible | Caddy sur 8443, Funnel sur 443 |
| Serveur multi-tenant (Coolify, Plane, Portainer) | Moyenne | Surface d'attaque ?largie hors p?rim?tre Scooter Network |
| SSH par mot de passe (ports 22/2222) | Faible | Acc?s distant avec authentification par mot de passe |
| WebSocket r?vocation non test?e | Inconnue | ? valider en staging |
| Uploads : dimensions/EXIF non confirm?s | Inconnue | ? valider en staging |

## Limites de l'audit Phase 0
- Lecture seule : aucune exploitation active.
- Secrets non lus (contenu masqu?).
- Fichier Compose r?ellement lanc? non confirm? par `docker ps`.
- Pr?sence d'utilisateurs connect?s non v?rifi?e.
- Fen?tres de maintenance non connues.

## Recommandation
Ne pas consid?rer la mission comme termin?e tant que les correctifs P0/P1 n'ont pas ?t? d?ploy?s et test?s en staging.
