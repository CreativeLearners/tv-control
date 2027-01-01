param([string]$RepoUrl = 'https://github.com/CreativeLearners/tv-control')
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$out = Join-Path $src 'output'
$staging = Join-Path $out 'staging'
New-Item -ItemType Directory -Path $out -Force | Out-Null
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
New-Item -ItemType Directory -Path $staging -Force | Out-Null

$meta = [IO.File]::ReadAllText((Join-Path $src 'version.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
$exclude = @('.git', 'runtime', 'updates', 'output', 'staging', 'EdgeProfile', 'token.txt', 'port.txt', 'cast_history.json', 'cctv_fullscreen.ready')
Get-ChildItem $src -Force | ForEach-Object {
  if ($exclude -contains $_.Name) { return }
  Copy-Item $_.FullName (Join-Path $staging $_.Name) -Recurse -Force
}
$zip = Join-Path $out 'tv-control.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zip -CompressionLevel Optimal
$hash = (Get-FileHash -Path $zip -Algorithm SHA256).Hash.ToLowerInvariant()
$meta.sha256 = $hash
$meta.downloadUrl = "$RepoUrl/releases/latest/download/tv-control.zip"
$meta.updatedAt = (Get-Date).ToString('yyyy-MM-dd')
[IO.File]::WriteAllText((Join-Path $out 'version.json'), ($meta | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))
Remove-Item $staging -Recurse -Force
Write-Output "ZIP=$zip"
Write-Output "SHA256=$hash"
Write-Output "VERSION=$($meta.versionName)"
Write-Output "VERSION_FILE=$out\version.json"
