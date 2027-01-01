param([string]$Date = '')
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$node = if ($env:TVCTL_NODE) { $env:TVCTL_NODE } elseif (Test-Path "$root\runtime\node.exe") { "$root\runtime\node.exe" } else { 'node' }
$ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'

if (-not $Date) { $Date = (Get-Date).AddDays(-1).ToString('yyyy-MM-dd') }
$p = $Date.Split('-')
$pathDate = "$($p[0])/$($p[1])/$($p[2])"

$html = (& curl.exe -s -A $ua --max-time 20 'https://tv.cctv.com/lm/xwlb/') -join "`n"
$pattern = 'href="(https://tv\.cctv\.com/' + [regex]::Escape($pathDate) + '/VIDE[^"]+\.shtml)"[^>]*><i class="sql0">'
$m = [regex]::Match($html, $pattern)
if (-not $m.Success) { Write-Output "NOT_FOUND: $Date News Broadcast"; exit 1 }
$url = $m.Groups[1].Value
Write-Output "FOUND: $Date 完整版 -> $url"
& $node (Join-Path $root 'lib\tv_open.mjs') $url 2>&1
& "$PSScriptRoot\minimize_workbuddy.ps1" -WaitSeconds 2 2>&1 | Out-Null
