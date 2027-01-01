param([string]$TaskName = 'TVControl-API', [switch]$KeepData)

& schtasks /Delete /TN $TaskName /F 2>$null | Out-Null
& netsh advfirewall firewall delete rule name="TVControl API" 2>$null | Out-Null

Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*tvctl_server.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if (-not $KeepData) {
  $dir = Join-Path $env:LOCALAPPDATA 'TVControl'
  if (Test-Path $dir) { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }
}
Write-Output 'UNINSTALLED'
