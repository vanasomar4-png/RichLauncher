$env:RICHLAUNCHER_SCREENSHOT = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\tooltip-test.png"
$env:RICHLAUNCHER_SCREENSHOT_SCRIPT = "document.querySelector('[data-route=builds]').dispatchEvent(new MouseEvent('mouseenter')); await new Promise(r => setTimeout(r, 700));"
Set-Location "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\source"
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\tt-data" 2>&1 | Select-Object -First 30
