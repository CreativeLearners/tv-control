param([string]$Channel = '')
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$node = if ($env:TVCTL_NODE) { $env:TVCTL_NODE } elseif (Test-Path "$root\runtime\node.exe") { "$root\runtime\node.exe" } else { 'node' }
$cfg = Get-Content (Join-Path $root 'config.json') -Raw | ConvertFrom-Json
$port = $cfg.cdpPort

try { $null = Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/version" -TimeoutSec 2 }
catch { & "$PSScriptRoot\edge_launch.ps1" $cfg.homeUrl | Out-Null; Start-Sleep -Seconds 3 }

& $node (Join-Path $root 'lib\cctv_switch.mjs') $Channel 2>&1
& "$PSScriptRoot\minimize_workbuddy.ps1" -WaitSeconds 2 2>&1 | Out-Null
