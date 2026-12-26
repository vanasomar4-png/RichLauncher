'use strict';

const os = require('node:os');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { BrowserWindow, screen } = require('electron');

let overlayWin = null;
let metricsTimer = null;
let sensorTimer = null;
let lastCpuTimes = null;
let cachedMcRamMb = 0;
let cachedTempC = null;
let cachedWatts = null;
let cachedPingMs = null;
let lastRamCleanAt = 0;
let ramCleanedUntil = 0;
let callState = null; // { peer, muted, meSpeaking, peerSpeaking }

function setOverlayCallState(nextState) {
  callState = nextState && nextState.peer ? nextState : null;
}

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) total += cpu.times[type];
    idle += cpu.times.idle;
  }
  if (!lastCpuTimes) {
    lastCpuTimes = { idle, total };
    return 0;
  }
  const idleDiff = idle - lastCpuTimes.idle;
  const totalDiff = total - lastCpuTimes.total;
  lastCpuTimes = { idle, total };
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

function queryProcessMemoryMb(pid) {
  if (!pid || process.platform !== 'win32') return;
  execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 1500 }, (err, stdout) => {
    if (err || !stdout) return;
    const match = String(stdout).match(/"([\d\s\u00A0.,]+)\s*(?:K|КБ|KB)"/i);
    if (match) {
      const kb = Number(match[1].replace(/[^\d]/g, ''));
      if (Number.isFinite(kb) && kb > 0) cachedMcRamMb = Math.round(kb / 1024);
    }
  });
}


function trySmartRamClean(usedPercent) {
  const now = Date.now();
  if (usedPercent < 82 || now - lastRamCleanAt < 180000) return;
  lastRamCleanAt = now;
  if (process.platform !== 'win32') return;
  const psClean = `
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MemTrim { [DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr hProcess); }' -ErrorAction SilentlyContinue;
    Get-Process | Where-Object { $_.ProcessName -notmatch 'javaw|java|RichLauncher|electron|System|Idle' -and $_.WorkingSet64 -gt 45MB } | ForEach-Object {
      try { [MemTrim]::EmptyWorkingSet($_.Handle) | Out-Null } catch {}
    }
  `;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psClean], { windowsHide: true, timeout: 4000 }, (err) => {
    if (!err) {
      ramCleanedUntil = Date.now() + 8000;
    }
  });
}

function pollHardwareSensors(currentCpuPercent) {
  if (process.platform === 'win32') {
    const psScript = `
      $t = $null;
      try {
        $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1;
        if ($tz -and $tz.CurrentTemperature) { $t = [math]::Round(($tz.CurrentTemperature - 2732) / 10.0); }
      } catch {}
      if ($null -eq $t) {
        try {
          $tz2 = Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction Stop | Select-Object -First 1;
          if ($tz2 -and $tz2.Temperature -gt 200) { $t = [math]::Round($tz2.Temperature - 273.15); }
        } catch {}
      }
      $w = $null;
      try {
        $pm = Get-CimInstance Win32_PerfFormattedData_PowerMeterCounter_PowerMeter -ErrorAction Stop | Select-Object -First 1;
        if ($pm -and $pm.Power -gt 0) { $w = [math]::Round($pm.Power / 1000.0); }
      } catch {}
      Write-Output "$t|$w";
    `;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { windowsHide: true, timeout: 2200 }, (err, stdout) => {
      if (!err && stdout) {
        const [tRaw, wRaw] = String(stdout).trim().split('|');
        const tNum = Number(tRaw);
        if (Number.isFinite(tNum) && tNum > 15 && tNum < 125) {
          cachedTempC = Math.round(tNum);
        }
        const wNum = Number(wRaw);
        if (Number.isFinite(wNum) && wNum > 0 && wNum < 1500) {
          cachedWatts = Math.round(wNum);
        }
      }
      // Fallback power estimation based on CPU cores + load if motherboard has no ACPI PowerMeter
      if (cachedWatts === null) {
        const cores = Math.max(2, os.cpus().length);
        const baseTdp = Math.min(95, Math.max(25, cores * 5.5));
        cachedWatts = Math.round(14 + (baseTdp * (Math.max(5, currentCpuPercent) / 100)));
      }
    });
  }

  // Measure live TCP network ping (ms)
  const t0 = performance.now();
  const sock = net.connect({ host: '1.1.1.1', port: 443, timeout: 1500 }, () => {
    cachedPingMs = Math.max(1, Math.round(performance.now() - t0));
    sock.destroy();
  });
  sock.on('timeout', () => { sock.destroy(); });
  sock.on('error', () => { sock.destroy(); });
}

function buildOverlayHtml(versionLabel, allocRamMb) {
  const safeLabel = String(versionLabel || 'Minecraft').replace(/[<>&"]/g, '');
  const allocGb = (Math.max(512, Number(allocRamMb) || 2048) / 1024).toFixed(1);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body { width: 100%; height: 100%; background: transparent; overflow: hidden; font-family: 'Consolas', 'Segoe UI', monospace; }
  .osd {
    display: inline-flex; flex-direction: column; gap: 4px; padding: 8px 12px;
    background: rgba(10, 15, 19, 0.80); border: 1px solid rgba(125, 230, 184, 0.35);
    border-left: 3px solid #7de6b8; border-radius: 8px; color: #e8f5f0; font-size: 12px; line-height: 1.25;
    min-width: 215px;
  }
  .osd-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    font-weight: 700; font-size: 11px; color: #7de6b8; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 3px;
  }
  .row { display: flex; justify-content: space-between; gap: 14px; }
  .lbl { color: #95b0a6; font-weight: 600; }
  .val { font-weight: 700; color: #ffffff; font-variant-numeric: tabular-nums; }
  .ok { color: #7de6b8; }
  .warn { color: #ffd479; }
  .hot { color: #ff7b86; }
  .call-box {
    margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.1);
    display: none; flex-direction: column; gap: 3px;
  }
  .speaker { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #5a6e66; transition: background 0.1s; }
  .dot.speaking { background: #45f59b; box-shadow: 0 0 8px #45f59b; }
  .dot.muted { background: #ff6b78; }
</style>
</head>
<body>
  <div class="osd">
    <div class="osd-head"><span>RICH OSD</span><span>${safeLabel}</span></div>
    <div class="row"><span class="lbl">CPU</span><span class="val ok" id="cpu">0%</span></div>
    <div class="row"><span class="lbl">TEMP</span><span class="val ok" id="temp">—</span></div>
    <div class="row"><span class="lbl">POWER</span><span class="val" id="power">— Вт</span></div>
    <div class="row"><span class="lbl">PING</span><span class="val ok" id="ping">— мс</span></div>
    <div class="row"><span class="lbl">MC RAM</span><span class="val" id="mcram">0.0 / ${allocGb} ГБ</span></div>
    <div class="row"><span class="lbl">SYS RAM</span><span class="val" id="sysram">0.0 / 0.0 ГБ</span></div>
    <div class="row" id="ramcleanrow" style="display:none"><span class="lbl">OPTIMIZER</span><span class="val ok">RAM CLEANED ✓</span></div>
    <div class="row"><span class="lbl">TIME</span><span class="val" id="time">00:00:00</span></div>
    <div class="call-box" id="callbox">
      <div class="speaker"><span class="dot" id="peerdot"></span><span id="peername">Друг</span></div>
      <div class="speaker"><span class="dot" id="medot"></span><span id="mename">Вы</span></div>
    </div>
  </div>
  <script>
    window.updateOsd = function(d) {
      const cpuEl = document.getElementById('cpu');
      cpuEl.textContent = d.cpu + '%';
      cpuEl.className = 'val ' + (d.cpu >= 85 ? 'hot' : d.cpu >= 60 ? 'warn' : 'ok');

      const tempEl = document.getElementById('temp');
      if (d.temp !== null && d.temp !== undefined) {
        tempEl.textContent = d.temp + ' °C';
        tempEl.className = 'val ' + (d.temp >= 85 ? 'hot' : d.temp >= 70 ? 'warn' : 'ok');
      } else {
        tempEl.textContent = 'Н/Д';
        tempEl.className = 'val';
      }

      document.getElementById('power').textContent = (d.watts !== null && d.watts !== undefined) ? (d.watts + ' Вт') : '— Вт';

      const pingEl = document.getElementById('ping');
      if (d.ping !== null && d.ping !== undefined) {
        pingEl.textContent = d.ping + ' мс';
        pingEl.className = 'val ' + (d.ping >= 120 ? 'hot' : d.ping >= 60 ? 'warn' : 'ok');
      } else {
        pingEl.textContent = '— мс';
      }

      document.getElementById('mcram').textContent = d.mcRamGb + ' / ${allocGb} ГБ';
      document.getElementById('sysram').textContent = d.sysUsedGb + ' / ' + d.sysTotalGb + ' ГБ';
      document.getElementById('ramcleanrow').style.display = d.ramCleaned ? 'flex' : 'none';
      document.getElementById('time').textContent = d.elapsed;

      const callBox = document.getElementById('callbox');
      if (d.call && d.call.peer) {
        callBox.style.display = 'flex';
        document.getElementById('peername').textContent = '📞 ' + d.call.peer;
        document.getElementById('peerdot').className = 'dot' + (d.call.peerSpeaking ? ' speaking' : '');
        document.getElementById('mename').textContent = d.call.muted ? 'Вы (микр. выкл)' : 'Вы';
        document.getElementById('medot').className = 'dot' + (d.call.muted ? ' muted' : (d.call.meSpeaking ? ' speaking' : ''));
      } else {
        callBox.style.display = 'none';
      }
    };
  </script>
</body>
</html>`;
}

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function stopGameOverlay() {
  if (metricsTimer) { clearInterval(metricsTimer); metricsTimer = null; }
  if (sensorTimer) { clearInterval(sensorTimer); sensorTimer = null; }
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
  overlayWin = null;
  lastCpuTimes = null;
  cachedMcRamMb = 0;
  cachedTempC = null;
  cachedWatts = null;
  cachedPingMs = null;
}

function startGameOverlay({ pid, versionId, ramMb }) {
  stopGameOverlay();
  const { x, y } = screen.getPrimaryDisplay().workArea;

  overlayWin = new BrowserWindow({
    x: x + 14, y: y + 14, width: 260, height: 220,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, focusable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(buildOverlayHtml(versionId, ramMb)));

  const startedAt = Date.now();
  let latestCpu = sampleCpuPercent();
  queryProcessMemoryMb(pid);
  pollHardwareSensors(latestCpu);

  sensorTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    pollHardwareSensors(latestCpu);
  }, 2500);

  metricsTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) { stopGameOverlay(); return; }
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    queryProcessMemoryMb(pid);
    latestCpu = sampleCpuPercent();
    const totalGb = (os.totalmem() / (1024 ** 3)).toFixed(1);
    const usedRatio = ((os.totalmem() - os.freemem()) / os.totalmem()) * 100;
    trySmartRamClean(usedRatio);
    const usedGb = ((os.totalmem() - os.freemem()) / (1024 ** 3)).toFixed(1);
    const ramCleaned = Date.now() < ramCleanedUntil;
    const mcRamGb = (cachedMcRamMb / 1024).toFixed(1);
    const elapsed = formatElapsed(Date.now() - startedAt);
    const payload = JSON.stringify({
      cpu: latestCpu,
      temp: cachedTempC,
      watts: cachedWatts,
      ping: cachedPingMs,
      mcRamGb,
      sysUsedGb: usedGb,
      ramCleaned,
      sysTotalGb: totalGb,
      elapsed,
      call: callState,
    });
    overlayWin.webContents.executeJavaScript(`window.updateOsd && window.updateOsd(${payload});`).catch(() => {});
  }, 600);
}

module.exports = { startGameOverlay, stopGameOverlay, setOverlayCallState };