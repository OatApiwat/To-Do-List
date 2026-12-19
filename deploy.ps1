# Builds the app and starts (or reloads) it under PM2. Safe to run again for every update.
# Usage: double-click deploy.bat, or run: powershell -ExecutionPolicy Bypass -File deploy.ps1
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Run($command) {
  Write-Host "  $command" -ForegroundColor DarkGray
  cmd /c $command
  if ($LASTEXITCODE -ne 0) { throw "Failed: $command (exit code $LASTEXITCODE)" }
}

Step 'Checking Node.js'
$nodeVersion = (node -v) 2>$null
if (-not $nodeVersion) { throw 'Node.js is not installed (need version 20 or newer).' }
if ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 20) { throw "Node.js $nodeVersion is too old (need 20 or newer)." }
Write-Host "  Node.js $nodeVersion"

Step 'Checking server\.env'
$envFile = Join-Path $PSScriptRoot 'server\.env'
if (-not (Test-Path $envFile)) {
  Copy-Item (Join-Path $PSScriptRoot 'server\.env.example') $envFile
  throw "Created server\.env from the example. Set DATABASE_URL in it, then run this script again."
}
$envText = Get-Content $envFile -Raw
$match = [regex]::Match($envText, '(?m)^JWT_SECRET="?([^"\r\n]*)"?')
if (-not $match.Success -or $match.Groups[1].Value -eq 'change-me-to-a-long-random-string' -or $match.Groups[1].Value.Length -lt 32) {
  # Production refuses a weak secret, so generate a strong one (this signs everyone out once).
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  if ($match.Success) { $envText = $envText.Replace($match.Value, "JWT_SECRET=""$secret""") }
  else { $envText = $envText.TrimEnd() + "`r`nJWT_SECRET=""$secret""`r`n" }
  # UTF-8 without BOM: a BOM would break the first variable name for dotenv.
  [System.IO.File]::WriteAllText($envFile, $envText, (New-Object System.Text.UTF8Encoding $false))
  Write-Host '  Generated a new random JWT_SECRET in server\.env' -ForegroundColor Yellow
} else {
  Write-Host '  JWT_SECRET looks fine'
}

$hasPm2 = [bool](Get-Command pm2 -ErrorAction SilentlyContinue)
if ($hasPm2) {
  # Windows locks the Prisma engine while the app runs, so stop it before reinstalling packages.
  Step 'Stopping the running app (if any)'
  cmd /c 'pm2 stop todolist >nul 2>&1'
}

Step 'Installing packages'
Run 'npm ci'

Step 'Updating the database (migrations never delete data)'
Push-Location server
try {
  Run 'npx prisma migrate deploy'
  Run 'npx prisma db seed'
} finally { Pop-Location }

Step 'Building'
Run 'npm run build'

Step 'Starting with PM2'
if (-not $hasPm2) { Run 'npm install -g pm2' }
Run 'pm2 startOrReload ecosystem.config.cjs --update-env'
Run 'pm2 save'

$port = ([regex]::Match($envText, '(?m)^PORT=(\d+)')).Groups[1].Value
if (-not $port) { $port = '4000' }
Step 'Checking the app responds'
Start-Sleep -Seconds 3
try {
  $health = Invoke-RestMethod -Uri "http://localhost:$port/api/health" -TimeoutSec 10
  Write-Host "  OK: database $($health.database)" -ForegroundColor Green
} catch {
  Write-Host '  The app did not answer yet. Check: pm2 logs todolist' -ForegroundColor Yellow
}

Write-Host "`nDone. Open http://localhost:$port" -ForegroundColor Green
Write-Host 'Start on boot (once): npm install -g pm2-windows-startup ; pm2-startup install'
