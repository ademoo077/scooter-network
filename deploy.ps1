# Démarre la pile de PRODUCTION (Caddy + HTTPS + DuckDNS + Postgres + backend + frontend)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Test-Path 'deploy.env')) {
  Write-Host "Fichier deploy.env introuvable." -ForegroundColor Red
  Write-Host "Copiez deploy.env.example vers deploy.env, puis renseignez vos valeurs :" -ForegroundColor Yellow
  Write-Host "  Copy-Item deploy.env.example deploy.env" -ForegroundColor Cyan
  exit 1
}

Write-Host "Construction et démarrage de la pile de production..." -ForegroundColor Cyan
docker compose --env-file deploy.env -f docker-compose.prod.yml up -d --build

Write-Host "`nEtat des services :" -ForegroundColor Cyan
docker compose --env-file deploy.env -f docker-compose.prod.yml ps

Write-Host "`nSuivi des logs (Ctrl+C pour quitter) :" -ForegroundColor Cyan
docker compose --env-file deploy.env -f docker-compose.prod.yml logs -f caddy backend
