# Muat naik EJ Shop (kedai online) ke Cloudflare Pages. Selamat dijalankan berulang kali.
# Pangkalan data dan gambar dikongsi dengan EJ Scanner: jalankan deploy EJ Scanner dahulu jika ada migrasi baharu.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:Path = "$env:USERPROFILE\tools\node;$env:Path"
$env:WRANGLER_HIDE_BANNER = 'true'
function Wrangler { & npx.cmd --no-install wrangler @args; if ($LASTEXITCODE) { throw "wrangler $($args -join ' ') gagal" } }

if (-not (Test-Path node_modules\wrangler)) { Write-Host 'Memasang Wrangler...'; npm install --no-fund --no-audit }
$who = & npx.cmd --no-install wrangler whoami 2>&1 | Out-String
if ($who -notmatch 'logged in') { throw 'Belum log masuk Cloudflare. Jalankan deploy.cmd dalam folder ej-scanner-cloudflare dahulu.' }

$projects = & npx.cmd --no-install wrangler pages project list 2>&1 | Out-String
if ($projects -notmatch 'ej-shop') { Wrangler pages project create ej-shop --production-branch main }
Wrangler pages deploy --branch main

$list = & npx.cmd --no-install wrangler pages project list 2>&1 | Out-String
$url = [regex]::Match($list, 'ej-shop[a-z0-9-]*\.pages\.dev').Value
Write-Host "`nSiap! Kedai online: https://$url" -ForegroundColor Green
