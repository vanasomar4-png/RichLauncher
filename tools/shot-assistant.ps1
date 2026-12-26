$env:RICHLAUNCHER_SCREENSHOT = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\assistant-test.png"
$env:RICHLAUNCHER_SCREENSHOT_SCRIPT = "document.getElementById('assistant-button').click(); await new Promise(r => setTimeout(r, 400)); const i = document.querySelector('.assistant__input'); i.value = '\u043b\u0430\u0433\u0430\u0435\u0442 \u0438\u0433\u0440\u0430, \u043a\u0430\u043a \u0443\u0441\u043a\u043e\u0440\u0438\u0442\u044c'; i.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'})); await new Promise(r => setTimeout(r, 800));"
Set-Location "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\source"
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="C:\Users\XMr_agentX\Downloads\RichLauncher-recovery\tt-data" 2>&1 | Select-Object -First 30
