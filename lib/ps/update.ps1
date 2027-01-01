param(
  [Parameter(Mandatory=$true)][string]$ZipPath,
  [string]$InstallDir = '',
  [string]$TaskName = 'TVControl-API'
)
$ErrorActionPreference = 'Stop'
if (-not $InstallDir) { $InstallDir = $PSScriptRoot }
$backupDir = Join-Path $InstallDir 'updates\backup'
$staging = Join-Path $InstallDir 'updates\staging'
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
New-Item -ItemType Directory -Path $staging -Force | Out-Null

$keep = @('token.txt', 'config.json', 'sites.json')
foreach ($f in $keep) {
  $src = Join-Path $InstallDir $f
  if (Test-Path $src) { Copy-Item $src (Join-Path $backupDir $f) -Force }
}
Expand-Archive -Path $ZipPath -DestinationPath $staging -Force
$root = $staging
if (-not (Test-Path (Join-Path $staging 'tvctl_server.mjs'))) {
  $nested = Get-ChildItem $staging -Directory | Select-Object -First 1
  if ($nested -and (Test-Path (Join-Path $nested.FullName 'tvctl_server.mjs'))) { $root = $nested.FullName }
}
Get-ChildItem $root -Force | ForEach-Object {
  $target = Join-Path $InstallDir $_.Name
  if ($_.Name -eq 'runtime' -and (Test-Path (Join-Path $target 'node.exe'))) { return }
  Copy-Item $_.FullName $target -Recurse -Force
}
foreach ($f in $keep) {
  $bak = Join-Path $backupDir $f
  if (Test-Path $bak) { Copy-Item $bak (Join-Path $InstallDir $f) -Force }
}
Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
try { & schtasks /End /TN $TaskName | Out-Null } catch {}
Start-Sleep -Milliseconds 400
try { & schtasks /Run /TN $TaskName | Out-Null } catch {}
Write-Output 'UPDATE_APPLIED'
