param([string]$Route = 'home', [string]$Script = '', [string]$Out = 'shot.png')
$r = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery"
Set-Location "$r\source"
$env:RICHLAUNCHER_SCREENSHOT = "$r\$Out"
$env:RICHLAUNCHER_SCREENSHOT_ROUTE = $Route
if ($Script) { $env:RICHLAUNCHER_SCREENSHOT_SCRIPT = $Script } else { Remove-Item Env:RICHLAUNCHER_SCREENSHOT_SCRIPT -ErrorAction SilentlyContinue }
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="$r\tt-data" 2>&1 | Select-Object -First 40
Stop-Process -Name electron -Force -ErrorAction SilentlyContinue
