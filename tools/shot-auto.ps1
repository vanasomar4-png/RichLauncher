$r = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery"
Set-Location "$r\source"
$env:RICHLAUNCHER_SCREENSHOT = "$r\auto.png"
$env:RICHLAUNCHER_SCREENSHOT_SCRIPT = "const a = await import('./js/state/actions.js'); const st = (await import('./js/state/appStore.js')).store; await new Promise(r => setTimeout(r, 2500)); const cat = st.get().catalog; const victim = cat.find(v => !v.loader && v.type === 'release' && !st.get().installedIds.has(v.id)); st.set({ catalog: cat.filter(v => v !== victim) }); console.log('removed', victim && victim.id); await a.refreshCatalogQuietly(); await new Promise(r => setTimeout(r, 600));"
& ".\node_modules\electron\dist\electron.exe" . --user-data-dir="$r\tt-data" 2>&1 | Out-Null
