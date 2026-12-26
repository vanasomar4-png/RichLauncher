$env:RICHLAUNCHER_SCREENSHOT = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\robot-ui.png"
Remove-Item Env:RICHLAUNCHER_SCREENSHOT_SCRIPT -ErrorAction SilentlyContinue
Set-Location "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\source"
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\tt-data" 2>&1 | Select-Object -First 10
