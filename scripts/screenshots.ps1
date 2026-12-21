# Renders each demo view to docs/screenshots/<view>.png with Microsoft Edge headless.
# Windows. Run from the repo root after `npm run demo:data`:
#   powershell -ExecutionPolicy Bypass -File scripts/screenshots.ps1
param(
  [string]$Edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  [string[]]$Views = @('moderation', 'nomination', 'fairness', 'teams', 'copilot')
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'docs\screenshots'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$index = (Join-Path $root 'demo\index.html') -replace '\\', '/' -replace ' ', '%20'

foreach ($v in $Views) {
  $png = Join-Path $out "$v.png"
  $argList = @('--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1440,900', "--screenshot=`"$png`"", "file:///$index#$v")
  Start-Process -FilePath $Edge -ArgumentList $argList -Wait -WindowStyle Hidden
  if (-not (Test-Path $png)) { throw "Edge did not write $png" }
  Write-Host "wrote docs/screenshots/$v.png"
}
