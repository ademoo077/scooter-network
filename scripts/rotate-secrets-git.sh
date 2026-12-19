#!/usr/bin/env bash
# SCRIPT DE PR?PARATION - SN-RED-007 - Nettoyage secrets dans l'historique Git
# NE PAS EX?CUTER sans autorisation explicite (force push r??crit l'historique public)
set -euo pipefail

REPO="ademoo077/scooter-network"
BRANCH="main"

echo "============================================================"
echo "  SN-RED-007 : Nettoyage secrets dans l'historique Git"
echo "============================================================"
echo ""
echo "COMMITS AFFECT?S (d?tection des secrets en clair) :"
echo "---------------------------------------------------"
git log --all --oneline -- deploy.env.example deploy.env .env 2>/dev/null | head -20 || true
echo ""
echo "SECRETS D?TECT?S DANS L'HISTORIQUE :"
echo "-----------------------------------"
git log --all -p -- deploy.env.example deploy.env .env 2>/dev/null | \
  grep -E "^[-+].*(POSTGRES_PASSWORD|JWT_SECRET|ADMIN_INITIAL_PASSWORD|DUCKDNS_TOKEN|GEMINI_API_KEY|ANALYTICS_SALT)=" | \
  sed 's/\(=[^=]*\)/= [REDACTED]/' || true
echo ""
echo "?TAPES ? EX?CUTER (apr?s autorisation) :"
echo "----------------------------------------"
echo "1. Installer git-filter-repo :"
echo "   pip3 install git-filter-repo"
echo ""
echo "2. Sauvegarder le d?p?t :"
echo "   git clone --mirror https://github.com/${REPO}.git backup-scooter.git"
echo ""
echo "3. R??crire l'historique pour supprimer les valeurs des secrets :"
echo "   git filter-repo --path deploy.env.example --replace-text expressions.txt"
echo ""
echo "4. Forcer le push (invalide tous les clones existants) :"
echo "   git push origin --force --all"
echo ""
echo "5. Coordonner avec les contributeurs pour re-cloner le d?p?t."
echo ""
echo "6. ROTER LES SECRETS R?ELS sur le serveur (deploy.env) :"
echo "   - POSTGRES_PASSWORD"
echo "   - JWT_SECRET"
echo "   - ADMIN_INITIAL_PASSWORD"
echo "   - DUCKDNS_TOKEN"
echo ""
echo "ATTENTION : Cette op?ration est irr?versible sur le d?p?t distant."
echo "Aucune ex?cution automatique n'a ?t? lanc?e par ce script."
