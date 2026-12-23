$ErrorActionPreference = 'Stop'
$setup = Get-ChildItem dist -Filter 'Neon-1.12.9-win-x64-Setup.exe' | Select-Object -First 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$exe = Join-Path $env:LOCALAPPDATA 'Programs\neon\Neon.exe'
"Installed $((Get-Item $exe).VersionInfo.ProductVersion)"
$home2 = Join-Path $env:APPDATA 'Neon'
New-Item -ItemType Directory -Force $home2 | Out-Null
'{"onboarded":true,"autoListen":false,"seenVersion":"1.12.9"}' | Set-Content -Encoding ascii (Join-Path $home2 'preferences.json')
$start = Get-Date
Start-Process $exe
$done = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep 5
  $v = if (Test-Path $exe) { (Get-Item $exe).VersionInfo.ProductVersion } else { 'being replaced' }
  if ($i % 4 -eq 0) { "$([int]((Get-Date) - $start).TotalSeconds)s version $v, $(@(Get-Process Neon -ErrorAction SilentlyContinue).Count) processes" }
  if ($v -like '1.13.0*' -and (Get-Process Neon -ErrorAction SilentlyContinue)) { $done = $true; break }
}
Start-Sleep 8
"After $([int]((Get-Date) - $start).TotalSeconds)s: $((Get-Item $exe).VersionInfo.ProductVersion), $(@(Get-Process Neon -ErrorAction SilentlyContinue).Count) processes"
Get-Content (Join-Path $home2 'preferences.json')
Get-ChildItem $home2 -Filter *.log | ForEach-Object { Get-Content $_.FullName -Tail 20 }
if (-not $done) { throw 'Neon did not update itself' }
'Neon updated itself with nobody at the PC'
