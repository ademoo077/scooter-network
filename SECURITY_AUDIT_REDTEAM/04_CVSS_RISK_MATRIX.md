# 04_CVSS_RISK_MATRIX.md

| ID | Titre | CVSS 4.0 (base) | S?v?rit? | Statut | Traitement |
|----|-------|-----------------|----------|--------|------------|
| SN-RED-001 | CSP Report-Only uniquement | ~5.3 (AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N) | Moyenne | Confirm? | Passer en CSP appliqu?e |
| SN-RED-002 | ALLOWED_ORIGINS vide par d?faut | ~7.1 (AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:L/A:N) | ?lev?e | Probable | D?finir origines explicites |
| SN-RED-003 | Certificats auto-sign?s | ~4.3 (AV:A/AC:L/PR:N/UI:R/S:U/C:L/I:N/A:N) | Moyenne | Confirm? | Certificat valide (ACME/PKI) |
| SN-RED-004 | Conflit TLS port 443 | ~2.1 (AV:A/AC:H/PR:N/UI:N/S:U/C:N/I:N/A:L) | Faible | Confirm? | S?parer Caddy / Funnel |
| SN-RED-005 | Routes APK publiques (corrig?) | N/A | Informationnelle | Corrig? | N/A |
| SN-RED-006 | HTTP non chiffr? (corrig?) | N/A | N/A | Corrig? | N/A |

**?chelle CVSS 4.0** : 9.0-10.0 Critique, 7.0-8.9 ?lev?, 4.0-6.9 Moyen, 0.1-3.9 Faible, 0.0 Aucun.

Les scores CVSS sont des estimations bas?es sur l'inspection statique ; ils doivent ?tre affin?s apr?s tests de staging autoris?s.
