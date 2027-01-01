param(
  [string]$InstallDir = '',
  [string]$TaskName = 'TVControl-API',
  [int]$WebPort = 9955,
  [switch]$OpenLAN,
  [switch]$StartNow
)

$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
if (-not $InstallDir) { $InstallDir = Join-Path $env:LOCALAPPDATA 'TVControl' }
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
Write-Output "INSTALL_DIR=$InstallDir"

function Find-Node {
  $local = Join-Path $InstallDir 'runtime\node.exe'
  if (Test-Path $local) { return $local }
  $bundled = Join-Path $src 'runtime\node.exe'
  if (Test-Path $bundled) { return $bundled }
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $wb = Get-ChildItem (Join-Path $env:USERPROFILE '.workbuddy\binaries\node\versions') -Filter node.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($wb) { return $wb.FullName }
  return $null
}

$node = Find-Node
if (-not $node) {
  Write-Output 'NODE_NOT_FOUND_DOWNLOADING'
  $rt = Join-Path $InstallDir 'runtime'
  New-Item -ItemType Directory -Path $rt -Force | Out-Null
  $zip = Join-Path $rt 'node.zip'
  & curl.exe -fL --max-time 180 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip' -o $zip
  if ($LASTEXITCODE -ne 0) { throw 'Failed to download Node.js runtime' }
  Expand-Archive -Path $zip -DestinationPath $rt -Force
  $extracted = Get-ChildItem $rt -Filter node.exe -Recurse | Select-Object -First 1
  if (-not $extracted) { throw 'Node.js runtime not found in archive' }
  Move-Item $extracted.FullName (Join-Path $rt 'node.exe') -Force
  Remove-Item $zip -Force
  Remove-Item (Join-Path $rt 'node-v22.14.0-win-x64') -Recurse -Force -ErrorAction SilentlyContinue
  $node = Join-Path $rt 'node.exe'
}
Write-Output "NODE=$node"

$copyItems = @('tvctl_server.mjs', 'tvctl_cli.mjs', 'tvctl.cmd', 'config.json', 'sites.json', 'version.json', 'lib')
foreach ($item in $copyItems) {
  $from = Join-Path $src $item
  $to = Join-Path $InstallDir $item
  if (Test-Path $from) { Copy-Item $from $to -Recurse -Force }
}
$runtimeDir = Join-Path $InstallDir 'runtime'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
if (-not (Test-Path (Join-Path $runtimeDir 'node.exe'))) { Copy-Item $node (Join-Path $runtimeDir 'node.exe') -Force }

$cfgPath = Join-Path $InstallDir 'config.json'
$cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
$cfg.port = $WebPort
$cfg.webPort = $WebPort
$cfg.portFallback = 20
$cfg.tokenFile = Join-Path $InstallDir 'token.txt'
$cfg.profileDir = Join-Path $InstallDir 'EdgeProfile'
$cfg | ConvertTo-Json -Depth 5 | Set-Content $cfgPath -Encoding UTF8

$tokPath = Join-Path $InstallDir 'token.txt'
if (-not (Test-Path $tokPath)) {
  $bytes = New-Object byte[] 24
  (New-Object System.Security.Cryptography.RNGCryptoServiceProvider).GetBytes($bytes)
  [IO.File]::WriteAllText($tokPath, ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant())
}
Write-Output "TOKEN_FILE=$tokPath"

$launcher = Join-Path $InstallDir 'tvctl_launcher.vbs'
$serverPath = Join-Path $InstallDir 'tvctl_server.mjs'
$vbs = 'Option Explicit' + "`r`n" +
       'Dim sh' + "`r`n" +
       'Set sh = CreateObject("WScript.Shell")' + "`r`n" +
       'sh.Run """' + $node + '"" """' + $serverPath + '""", 0, False' + "`r`n"
[IO.File]::WriteAllText($launcher, $vbs, [Text.Encoding]::Unicode)

$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$author = "$env:COMPUTERNAME\$env:USERNAME"
$xmlPath = Join-Path $InstallDir 'tvctl_task.xml'
$xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Author>$author</Author>
    <URI>\$TaskName</URI>
  </RegistrationInfo>
  <Principals>
    <Principal id="Author">
      <UserId>$sid</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <Hidden>true</Hidden>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
  </Settings>
  <Triggers>
    <LogonTrigger>
      <Delay>PT8S</Delay>
    </LogonTrigger>
  </Triggers>
  <Actions Context="Author">
    <Exec>
      <Command>wscript.exe</Command>
      <Arguments>//B //Nologo "$launcher"</Arguments>
    </Exec>
  </Actions>
</Task>
"@
[IO.File]::WriteAllText($xmlPath, $xml, [Text.Encoding]::Unicode)
& schtasks /Create /TN $TaskName /XML $xmlPath /F | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to register scheduled task' }
Write-Output "TASK=$TaskName"

if ($OpenLAN) {
  & netsh advfirewall firewall delete rule name="TVControl API" | Out-Null
  $portRange = "$WebPort-$($WebPort + 20)"
  & netsh advfirewall firewall add rule name="TVControl API" dir=in action=allow protocol=TCP localport=$portRange | Out-Null
  Write-Output 'FIREWALL=LAN_ENABLED'
}

if ($StartNow) {
  & schtasks /Run /TN $TaskName | Out-Null
  Start-Sleep -Milliseconds 1500
  $actualPort = $WebPort
  $portFile = Join-Path $InstallDir 'port.txt'
  if (Test-Path $portFile) { $actualPort = [int](Get-Content $portFile -Raw).Trim() }
  try {
    $h = Invoke-RestMethod -Uri "http://127.0.0.1:$actualPort/health" -TimeoutSec 3
    Write-Output "HEALTH=$($h.ok)"
  } catch { Write-Output 'HEALTH=PENDING' }
  $lanIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -First 1).IPAddress
  if ($lanIp) { Write-Output "LAN_URL=http://$lanIp`:$actualPort/console" }
  Write-Output "QR_HINT=打开局域网控制台页面，系统信息中可扫码（含 token）"
}
Write-Output "CLI=$InstallDir\tvctl.cmd"
