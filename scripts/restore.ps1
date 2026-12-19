# Loads a backup made by backup.bat into the database in server\.env, replacing what is there.
# Usage: restore.bat [path\to\file.dump]   (no file = the newest one in backups\)
param([string]$File)
. (Join-Path $PSScriptRoot 'db-common.ps1')

$db = Get-Database
if (-not $File) {
  $latest = Get-ChildItem (Join-Path $Root 'backups') -Filter '*.dump' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) { throw 'No backup found. Put the .dump file in the backups folder, or drag it onto restore.bat.' }
  $File = $latest.FullName
}
if (-not (Test-Path $File)) { throw "File not found: $File" }

# Attached files saved with this backup by backup.bat (todolist-<date>-files.zip next to the .dump).
$filesZip = $File -replace '\.dump$', '-files.zip'
$hasFiles = ($filesZip -ne $File) -and (Test-Path $filesZip)
Write-Host "Backup file : $File"
if ($hasFiles) { Write-Host "Attachments : $filesZip" }
Write-Host "Database    : $($db.Name) on $($db.Host):$($db.Port)"
Write-Host 'All current data in this database will be REPLACED by the backup.' -ForegroundColor Yellow
if ((Read-Host 'Type YES to continue') -ne 'YES') { Write-Host 'Cancelled.'; exit 1 }

$psql = Find-PgTool 'psql'
$pgRestore = Find-PgTool 'pg_restore'
$hasPm2 = [bool](Get-Command pm2 -ErrorAction SilentlyContinue)
if ($hasPm2) {
  # The running app holds connections; stop it while the data is replaced.
  Step 'Stopping the app'
  cmd /c 'pm2 stop todolist >nul 2>&1'
}

Step 'Preparing an empty database'
$common = @('-h', $db.Host, '-p', $db.Port, '-U', $db.User)
$quoted = '"' + $db.Name.Replace('"', '""') + '"'
$env:PGPASSWORD = $db.Password
$exists = (& $psql @common -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$($db.Name.Replace("'", "''"))'") -eq '1'
Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
if ($exists) {
  # Empty the existing database (the owner may do this; dropping the database would need more rights).
  Invoke-Pg $psql ($common + @('-d', $db.Name, '-v', 'ON_ERROR_STOP=1', '-q', '-c', 'SET client_min_messages = warning; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')) $db
} else {
  Invoke-Pg $psql ($common + @('-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-c', "CREATE DATABASE $quoted;")) $db
}

Step 'Restoring the backup'
Invoke-Pg $pgRestore ($common + @('-d', $db.Name, '--no-owner', '--no-privileges', '--exit-on-error', $File)) $db

Step 'Applying newer database changes (if this copy of the app is newer than the backup)'
Push-Location (Join-Path $Root 'server')
try {
  cmd /c 'npx prisma migrate deploy'
  if ($LASTEXITCODE -ne 0) { throw 'prisma migrate deploy failed' }
} finally { Pop-Location }

if ($hasFiles) {
  Step 'Restoring the attached files'
  $uploads = Join-Path $Root 'server\uploads'
  if (Test-Path $uploads) { Remove-Item (Join-Path $uploads '*') -Recurse -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType Directory -Force -Path $uploads | Out-Null
  Expand-Archive -Path $filesZip -DestinationPath $uploads -Force
} else {
  Write-Host "`nThis backup has no attached-files zip: files already in server\uploads stay; ones the restored data does not use are removed when the app starts." -ForegroundColor Yellow
}

if ($hasPm2) {
  Step 'Starting the app'
  cmd /c 'pm2 restart todolist --update-env >nul 2>&1'
}
Write-Host "`nDone. All projects, tasks, users and attached files from the backup are back." -ForegroundColor Green
