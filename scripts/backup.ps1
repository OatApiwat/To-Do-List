# Saves the whole database (projects, tasks, users, settings, routines...) to backups\todolist-<date>.dump,
# and the files attached to tasks (server\uploads) to backups\todolist-<date>-files.zip.
# Copy both files to the new machine and run restore.bat there.
. (Join-Path $PSScriptRoot 'db-common.ps1')

$db = Get-Database
$pgDump = Find-PgTool 'pg_dump'
$dir = Join-Path $Root 'backups'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file = Join-Path $dir ("todolist-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmm'))

Step "Backing up database '$($db.Name)' on $($db.Host):$($db.Port)"
Invoke-Pg $pgDump @('-h', $db.Host, '-p', $db.Port, '-U', $db.User, '-F', 'c', '--no-owner', '--no-privileges', '-f', $file, $db.Name) $db

$size = [math]::Round((Get-Item $file).Length / 1KB)
Write-Host "`nDone: $file ($size KB)" -ForegroundColor Green

# Files attached to tasks live next to the database, in server\uploads.
$uploads = Join-Path $Root 'server\uploads'
$attached = @(Get-ChildItem $uploads -File -ErrorAction SilentlyContinue)
if ($attached.Count -gt 0) {
  Step "Backing up $($attached.Count) attached file(s)"
  $zip = $file -replace '\.dump$', '-files.zip'
  Compress-Archive -Path (Join-Path $uploads '*') -DestinationPath $zip -Force
  $zipSize = [math]::Round((Get-Item $zip).Length / 1KB)
  Write-Host "Done: $zip ($zipSize KB)" -ForegroundColor Green
  Write-Host 'Move BOTH files to the other machine (USB / shared folder) and run restore.bat there.'
} else {
  Write-Host 'No attached files to back up.'
  Write-Host 'Move it to the other machine (USB / shared folder) and run restore.bat there.'
}
