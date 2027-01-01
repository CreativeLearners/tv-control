param([string]$Url = '')

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$profile = $ExecutionContext.InvokeCommand.ExpandString($cfg.profileDir)
$port = $cfg.cdpPort

$edge = @(
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Output 'EDGE_NOT_FOUND'; exit 1 }

if (-not $Url) { $Url = $cfg.homeUrl }
New-Item -ItemType Directory -Path $profile -Force | Out-Null
try {
  New-Item -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' -Force | Out-Null
  Set-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' -Name 'HideRestoreDialogEnabled' -Value 1 -Type DWord
} catch {}

$argList = @(
  "--user-data-dir=$profile",
  "--remote-debugging-port=$port",
  '--disable-session-crashed-bubble',
  '--autoplay-policy=no-user-gesture-required',
  '--no-first-run',
  '--no-default-browser-check',
  $Url
)
Start-Process -FilePath $edge -ArgumentList $argList
Write-Output "EDGE_LAUNCHED port=$port profile=$profile"
