param([string]$Date = '')
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$node = if ($env:TVCTL_NODE) { $env:TVCTL_NODE } elseif (Test-Path "$root\runtime\node.exe") { "$root\runtime\node.exe" } else { 'node' }
$ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'

if (-not $Date) { $Date = (Get-Date).AddDays(-2).ToString('yyyy-MM-dd') }
$compact = $Date.Replace('-', '')
$api = 'https://api.cntv.cn/NewVideo/getVideoListByColumn?id=TOPC1451464665008914&n=60&sort=desc&p=1&mode=0&serviceId=tvcctv'
$json = (& curl.exe -s -A $ua --max-time 20 $api) -join "`n"
try { $data = $json | ConvertFrom-Json } catch { Write-Output "API_ERROR: $Date"; exit 1 }
$item = $data.data.list | Where-Object { $_.title -match $compact } | Select-Object -First 1
if (-not $item -or -not $item.url) { Write-Output "NOT_FOUND: $Date 今日说法"; exit 1 }
Write-Output "FOUND: $($item.title) -> $($item.url)"
& $node (Join-Path $root 'lib\tv_open.mjs') $item.url 2>&1
& "$PSScriptRoot\minimize_workbuddy.ps1" -WaitSeconds 2 2>&1 | Out-Null
