# Démarre la plateforme en mode LAN (réseau 192.168.100.0/24)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "Arret de la pile de developpement (port 80)..." -ForegroundColor Cyan
docker compose down

Write-Host "Construction et demarrage de la pile LAN..." -ForegroundColor Cyan
docker compose -f docker-compose.lan.yml up -d --build

Start-Sleep -Seconds 6
docker compose -f docker-compose.lan.yml ps

$ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Wi-Fi' -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress
if (-not $ip) { $ip = '<IP_DU_PC>' }
Write-Host "`nApplication accessible sur le reseau local :" -ForegroundColor Green
Write-Host ("  http://{0}" -f $ip) -ForegroundColor Green
Write-Host ("  API : http://{0}/api/health" -f $ip)
