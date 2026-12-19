param([switch]$RunBrowser)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
foreach($file in @('fe4e3-demo/start.ps1','observer-demo/live/start.ps1')){
    Write-Host "Testing $file"
    & (Join-Path $root $file) -VerifyOnly -RunBrowser:$RunBrowser
}
if(!$RunBrowser){Write-Host 'SKIP: Chromium. Run again with -RunBrowser.'}
Write-Host 'PASS: FE-4E.4 phase 1 demo checks. No Git commit or push.'
