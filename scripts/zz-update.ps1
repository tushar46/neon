$setup = Get-ChildItem dist -Filter 'Neon-1.12.9-win-x64-Setup.exe' | Select-Object -First 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$exe = Join-Path $env:LOCALAPPDATA 'Programs\neon\Neon.exe'
"Installed $((Get-Item $exe).VersionInfo.ProductVersion)"
$folder = Join-Path $env:APPDATA 'Neon'
New-Item -ItemType Directory -Force $folder | Out-Null
'{"onboarded":true,"autoListen":false,"seenVersion":"1.12.9"}' | Set-Content -Encoding ascii (Join-Path $folder 'preferences.json')
Start-Process $exe -ArgumentList '--remote-debugging-port=9222'
node scripts/zz-update.js
if ($LASTEXITCODE -ne 0) { throw 'The update did not start' }
$start = Get-Date
$done = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep 3
  if ((Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like '1.13.0*' -and (Get-Process Neon -ErrorAction SilentlyContinue)) { $done = $true; break }
}
Start-Sleep 5
"After $([int]((Get-Date) - $start).TotalSeconds)s: Neon $((Get-Item $exe).VersionInfo.ProductVersion) is running in $(@(Get-Process Neon -ErrorAction SilentlyContinue).Count) processes"
Get-Content (Join-Path $folder 'preferences.json')
if (-not $done) { throw 'Neon was not updated' }
'Update now works on Windows'
