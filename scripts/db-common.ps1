# Shared helpers for backup.ps1 and restore.ps1: read DATABASE_URL from server\.env and find the PostgreSQL tools.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }

function Get-Database {
  $envFile = Join-Path $Root 'server\.env'
  if (-not (Test-Path $envFile)) { throw "server\.env not found. Copy server\.env.example to server\.env and set DATABASE_URL first." }
  $m = [regex]::Match((Get-Content $envFile -Raw), '(?m)^DATABASE_URL="?([^"\r\n]+)"?')
  if (-not $m.Success) { throw 'DATABASE_URL is missing in server\.env' }
  $u = [regex]::Match($m.Groups[1].Value, '^postgres(?:ql)?://([^:@/]+)(?::([^@/]*))?@([^:/?]+)(?::(\d+))?/([^?]+)')
  if (-not $u.Success) { throw "Cannot read DATABASE_URL: $($m.Groups[1].Value)" }
  [pscustomobject]@{
    User     = [uri]::UnescapeDataString($u.Groups[1].Value)
    Password = [uri]::UnescapeDataString($u.Groups[2].Value)
    Host     = $u.Groups[3].Value
    Port     = $(if ($u.Groups[4].Value) { $u.Groups[4].Value } else { '5432' })
    Name     = [uri]::UnescapeDataString($u.Groups[5].Value)
  }
}

# pg_dump / pg_restore / psql: from PATH, else the newest "C:\Program Files\PostgreSQL\<version>\bin".
function Find-PgTool($name) {
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $dirs = Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Name -replace '\D', '') } -Descending
  foreach ($dir in $dirs) {
    $exe = Join-Path $dir.FullName "bin\$name.exe"
    if (Test-Path $exe) { return $exe }
  }
  throw "$name was not found. Install PostgreSQL or add its bin folder to PATH."
}

function Invoke-Pg($exe, [string[]]$arguments, $db) {
  $env:PGPASSWORD = $db.Password
  try {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path -Leaf $exe) failed (exit code $LASTEXITCODE)" }
  } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
}
