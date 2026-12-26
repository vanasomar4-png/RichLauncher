Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$r = "C:\Users\XMr_agentX\Downloads\RichLauncher-recovery"
# Start the launcher in the background with the sakura theme, then photograph the taskbar while it is open.
$js = "document.querySelectorAll('.page--active .page-header .segmented button')[1].click(); await new Promise(r => setTimeout(r, 400)); document.querySelectorAll('.swatch-cell .swatch')[3].click(); await new Promise(r => setTimeout(r, 600)); document.querySelector('[data-route=home]').click(); await new Promise(r => setTimeout(r, 14000));"
$p = Start-Process powershell -ArgumentList '-ExecutionPolicy','Bypass','-File',"$r\source\tools\shot.ps1",'-Route','settings','-Out','t-icon.png','-Script',"`"$js`"" -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 9
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$strip = $bmp.Clone((New-Object System.Drawing.Rectangle 0, ($b.Height - 90), [Math]::Min($b.Width, 1400), 90), $bmp.PixelFormat)
$strip.Save("$r\t-taskbar.png")
"screen: $($b.Width)x$($b.Height)"
$p.WaitForExit(40000) | Out-Null
