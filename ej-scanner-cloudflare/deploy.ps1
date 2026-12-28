# Deploy EJ Scanner ke Cloudflare. Selamat dijalankan berulang kali:
# langkah yang sudah siap akan dilangkau.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:Path = "$env:USERPROFILE\tools\node;$env:Path"
$env:WRANGLER_HIDE_BANNER = 'true'

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Wrangler { & npx.cmd --no-install wrangler @args; if ($LASTEXITCODE) { throw "wrangler $($args -join ' ') gagal" } }

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { throw 'Node.js tidak dijumpai di tools\node.' }
if (-not (Test-Path node_modules\wrangler)) { Step 'Memasang Wrangler'; npm install --no-fund --no-audit }

Step '1/6 Log masuk Cloudflare'
& npx --no-install wrangler whoami 2>&1 | Out-String | Set-Variable who
if ($who -notmatch 'logged in') {
  Write-Host 'Pelayar akan dibuka. Log masuk ke akaun Cloudflare anda dan tekan Allow.'
  # Dijalankan terus dalam tetingkap ini supaya Wrangler boleh membuka pelayar.
  # Halaman log masuk juga dibuka dalam Google Chrome (jika ada), kerana pelayar lalai kadang-kadang tidak terbuka.
  $since = Get-Date
  $p = Start-Process -FilePath (Get-Command npx.cmd).Source -ArgumentList '--no-install', 'wrangler', 'login' -NoNewWindow -PassThru
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  for ($i = 0; $i -lt 30 -and (Test-Path $chrome); $i++) {
    Start-Sleep 1
    $log = Get-ChildItem "$env:APPDATA\xdg.config\.wrangler\logs" -ErrorAction SilentlyContinue |
      Where-Object { $_.LastWriteTime -ge $since } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($log) {
      $url = [regex]::Match((Get-Content $log.FullName -Raw), 'https://dash\.cloudflare\.com/oauth2/auth\?\S+').Value
      if ($url) { Start-Process $chrome $url; Write-Host 'Halaman Cloudflare dibuka dalam Chrome. Tekan Allow dalam masa 2 minit.' -ForegroundColor Yellow; break }
    }
  }
  $p.WaitForExit()
  & npx --no-install wrangler whoami 2>&1 | Out-String | Set-Variable who
  if ($who -notmatch 'logged in') { throw 'Log masuk Cloudflare tidak berjaya. Cuba sekali lagi.' }
}

Step '2/6 Pangkalan data D1 (ej-scanner)'
$dbs = (& npx --no-install wrangler d1 list --json | Out-String) | ConvertFrom-Json
$db = $dbs | Where-Object { $_.name -eq 'ej-scanner' }
if (-not $db) {
  Wrangler d1 create ej-scanner --location apac
  $db = ((& npx --no-install wrangler d1 list --json | Out-String) | ConvertFrom-Json) | Where-Object { $_.name -eq 'ej-scanner' }
}
if (-not ($db.uuid -match '^[0-9a-f-]{36}$')) { throw 'ID pangkalan data D1 tidak dijumpai.' }
$config = [IO.File]::ReadAllText("$PSScriptRoot\wrangler.jsonc")
$config = [regex]::Replace($config, '"database_id": "[0-9a-f-]*"', "`"database_id`": `"$($db.uuid)`"")
[IO.File]::WriteAllText("$PSScriptRoot\wrangler.jsonc", $config, (New-Object Text.UTF8Encoding $false))
Write-Host "ID: $($db.uuid)"

Step '3/6 Storan gambar R2 (ej-scanner-photos)'
$buckets = & npx --no-install wrangler r2 bucket list 2>&1 | Out-String
if ($buckets -notmatch 'ej-scanner-photos') { Wrangler r2 bucket create ej-scanner-photos --location apac }
else { Write-Host 'Sudah ada.' }

Step '4/6 Jadual pangkalan data'
Wrangler d1 migrations apply ej-scanner --remote

Step '5/6 Projek Pages (ej-scanner) dan kod persediaan admin'
$projects = & npx --no-install wrangler pages project list 2>&1 | Out-String
if ($projects -notmatch 'ej-scanner') { Wrangler pages project create ej-scanner --production-branch main }
else { Write-Host 'Projek sudah ada.' }
$secrets = & npx --no-install wrangler pages secret list --project-name ej-scanner 2>&1 | Out-String
if ($secrets -notmatch 'SETUP_CODE') {
  $bytes = New-Object byte[] 8
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $code = (-join ($bytes | ForEach-Object { '{0:x2}' -f $_ })) -replace '(.{4})(?!$)', '$1-'
  $code | & npx --no-install wrangler pages secret put SETUP_CODE --project-name ej-scanner
  if ($LASTEXITCODE) { throw 'Gagal menyimpan kod persediaan' }
  Set-Content "$PSScriptRoot\KOD-PERSEDIAAN.txt" "Kod persediaan admin EJ Scanner: $code`r`nPadam fail ini selepas akaun admin dicipta." -Encoding utf8
  Write-Host "Kod persediaan: $code" -ForegroundColor Yellow
  Write-Host 'Kod ini juga disimpan dalam KOD-PERSEDIAAN.txt.'
} else {
  Write-Host 'Kod persediaan sudah ditetapkan sebelum ini (lihat KOD-PERSEDIAAN.txt).'
}

Step '6/6 Muat naik aplikasi'
Wrangler pages deploy --branch main

$list = & npx --no-install wrangler pages project list 2>&1 | Out-String
$url = [regex]::Match($list, 'ej-scanner[a-z0-9-]*\.pages\.dev').Value
Write-Host "`nSiap! Alamat aplikasi: https://$url" -ForegroundColor Green
