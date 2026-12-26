$r = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery"
Set-Location "$r\source"
$env:RICHLAUNCHER_SCREENSHOT = "$r\v-home.png"
Remove-Item Env:RICHLAUNCHER_SCREENSHOT_ROUTE -ErrorAction SilentlyContinue
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="$r\tt-data" 2>&1 | Out-Null
$env:RICHLAUNCHER_SCREENSHOT = "$r\v-builds.png"
$env:RICHLAUNCHER_SCREENSHOT_ROUTE = "builds"
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="$r\tt-data" 2>&1 | Out-Null
