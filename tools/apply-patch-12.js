'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupAndWrite(relPath, transform) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error('Файл не найден перед изменением: ' + full);
  }
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch12', src, 'utf8');
  const next = transform(src);
  if (next === src) {
    console.warn('[WARN] Не найдено место для замены в:', relPath);
  }
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

function writeNew(relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан:', relPath);
}

// 1. CREATE RIVA-TUNER STYLE OSD OVERLAY SERVICE
writeNew('src/main/system/gameOverlay.js', `'use strict';

const os = require('node:os');
const { execFile } = require('node:child_process');
const { BrowserWindow, screen } = require('electron');

let overlayWin = null;
let metricsTimer = null;
let lastCpuTimes = null;
let cachedMcRamMb = 0;

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) {
      total += cpu.times[type];
    }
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
  execFile(
    'tasklist',
    ['/FI', \`PID eq \${pid}\`, '/FO', 'CSV', '/NH'],
    { windowsHide: true, timeout: 1500 },
    (err, stdout) => {
      if (err || !stdout) return;
      const match = String(stdout).match(/"([\\d\\s\\u00A0.,]+)\\s*(?:K|КБ|KB)"/i);
      if (match) {
        const kb = Number(match[1].replace(/[^\\d]/g, ''));
        if (Number.isFinite(kb) && kb > 0) {
          cachedMcRamMb = Math.round(kb / 1024);
        }
      }
    }
  );
}

function buildOverlayHtml(versionLabel, allocRamMb) {
  const safeLabel = String(versionLabel || 'Minecraft').replace(/[<>&"]/g, '');
  const allocGb = (Math.max(512, Number(allocRamMb) || 2048) / 1024).toFixed(1);
  return \`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body {
    width: 100%; height: 100%;
    background: transparent;
    overflow: hidden;
    font-family: 'Consolas', 'Cascadia Mono', 'Segoe UI', monospace;
  }
  .osd {
    display: inline-flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 12px;
    background: rgba(10, 15, 19, 0.76);
    border: 1px solid rgba(125, 230, 184, 0.35);
    border-left: 3px solid #7de6b8;
    border-radius: 8px;
    color: #e8f5f0;
    font-size: 12px;
    line-height: 1.25;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  }
  .osd-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-weight: 700;
    font-size: 11px;
    letter-spacing: 0.4px;
    color: #7de6b8;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    padding-bottom: 3px;
    margin-bottom: 1px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 14px;
  }
  .lbl { color: #95b0a6; font-weight: 600; }
  .val { font-weight: 700; color: #ffffff; font-variant-numeric: tabular-nums; }
  .ok { color: #7de6b8; }
  .warn { color: #ffd479; }
  .hot { color: #ff7b86; }
</style>
</head>
<body>
  <div class="osd">
    <div class="osd-head">
      <span>RICH OSD</span>
      <span>\${safeLabel}</span>
    </div>
    <div class="row"><span class="lbl">CPU</span><span class="val ok" id="cpu">0%</span></div>
    <div class="row"><span class="lbl">MC RAM</span><span class="val" id="mcram">0.0 / \${allocGb} ГБ</span></div>
    <div class="row"><span class="lbl">SYS RAM</span><span class="val" id="sysram">0.0 / 0.0 ГБ</span></div>
    <div class="row"><span class="lbl">TIME</span><span class="val" id="time">00:00:00</span></div>
  </div>
  <script>
    window.updateOsd = function(d) {
      const cpuEl = document.getElementById('cpu');
      cpuEl.textContent = d.cpu + '%';
      cpuEl.className = 'val ' + (d.cpu >= 85 ? 'hot' : d.cpu >= 60 ? 'warn' : 'ok');

      document.getElementById('mcram').textContent = d.mcRamGb + ' / \${allocGb} ГБ';
      document.getElementById('sysram').textContent = d.sysUsedGb + ' / ' + d.sysTotalGb + ' ГБ';
      document.getElementById('time').textContent = d.elapsed;
    };
  </script>
</body>
</html>\`;
}

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return \`\${h}:\${m}:\${s}\`;
}

function stopGameOverlay() {
  if (metricsTimer) {
    clearInterval(metricsTimer);
    metricsTimer = null;
  }
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.close();
  }
  overlayWin = null;
  lastCpuTimes = null;
  cachedMcRamMb = 0;
}

function startGameOverlay({ pid, versionId, ramMb }) {
  stopGameOverlay();
  const display = screen.getPrimaryDisplay();
  const { x, y } = display.workArea;

  overlayWin = new BrowserWindow({
    x: x + 14,
    y: y + 14,
    width: 240,
    height: 125,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  const html = buildOverlayHtml(versionId, ramMb);
  overlayWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  const startedAt = Date.now();
  sampleCpuPercent();
  queryProcessMemoryMb(pid);

  metricsTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) {
      stopGameOverlay();
      return;
    }
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    queryProcessMemoryMb(pid);

    const cpu = sampleCpuPercent();
    const totalGb = (os.totalmem() / (1024 ** 3)).toFixed(1);
    const usedGb = ((os.totalmem() - os.freemem()) / (1024 ** 3)).toFixed(1);
    const mcRamGb = (cachedMcRamMb / 1024).toFixed(1);
    const elapsed = formatElapsed(Date.now() - startedAt);

    const payload = JSON.stringify({ cpu, mcRamGb, sysUsedGb: usedGb, sysTotalGb: totalGb, elapsed });
    overlayWin.webContents.executeJavaScript(\`window.updateOsd && window.updateOsd(\${payload})\`).catch(() => {});
  }, 1000);
}

module.exports = { startGameOverlay, stopGameOverlay };
`);

// 2. SETTINGS SERVICE (ADD gameOverlay BOOLEAN)
backupAndWrite('src/main/settings/settingsService.js', (src) => {
  let out = src;
  if (!out.includes('gameOverlay:')) {
    out = out.replace(
      "hideLauncherOnLaunch: true,",
      "hideLauncherOnLaunch: true,\r\n    gameOverlay: false,"
    );
  }
  if (!out.includes('input.gameOverlay')) {
    out = out.replace(
      "if (typeof input.hideLauncherOnLaunch === 'boolean') {\r\n    result.hideLauncherOnLaunch = input.hideLauncherOnLaunch;\r\n  }",
      "if (typeof input.hideLauncherOnLaunch === 'boolean') {\r\n    result.hideLauncherOnLaunch = input.hideLauncherOnLaunch;\r\n  }\r\n  if (typeof input.gameOverlay === 'boolean') {\r\n    result.gameOverlay = input.gameOverlay;\r\n  }"
    );
  }
  return out;
});

// 3. SETTINGS PAGE UI (ADD TOGGLE IN GAME -> BEHAVIOR)
backupAndWrite('src/renderer/js/pages/settingsPage.js', (src) => {
  let out = src;
  if (!out.includes('overlayToggle')) {
    out = out.replace(
      "const hideToggle = createToggle({ label: 'Скрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ hideLauncherOnLaunch: value }) });",
      "const hideToggle = createToggle({ label: 'Скрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ hideLauncherOnLaunch: value }) });\r\n  const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });"
    );
    out = out.replace(
      "hideToggle.querySelector('input').checked = settings.hideLauncherOnLaunch;",
      "hideToggle.querySelector('input').checked = settings.hideLauncherOnLaunch;\r\n    overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);"
    );
    out = out.replace(
      "row('Поведение', 'Прятать лаунчер в трей, пока идёт игра, и открывать снова после выхода из неё.', hideToggle),",
      "row('Поведение', 'Прятать лаунчер в трей, пока идёт игра, и открывать снова после выхода из неё.', hideToggle),\r\n      row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),"
    );
  }
  return out;
});

// 4. GAME LAUNCHER HOOK
backupAndWrite('src/main/minecraft/gameLauncher.js', (src) => {
  let out = src;
  if (!out.includes('gameOverlay')) {
    out = out.replace(
      "const { setGameStatus, setMenuStatus } = require('../discord');",
      "const { setGameStatus, setMenuStatus } = require('../discord');\r\nconst { startGameOverlay, stopGameOverlay } = require('../system/gameOverlay');"
    );
    out = out.replace(
      "setGameStatus(versionId);\r\n  child.on('close', () => setMenuStatus());",
      "setGameStatus(versionId);\r\n  if (settings.gameOverlay) { startGameOverlay({ pid: child.pid, versionId, ramMb: settings.ramMb }); }\r\n  child.on('close', () => { setMenuStatus(); stopGameOverlay(); });"
    );
    out = out.replace(
      "setGameStatus(versionId);\n  child.on('close', () => setMenuStatus());",
      "setGameStatus(versionId);\n  if (settings.gameOverlay) { startGameOverlay({ pid: child.pid, versionId, ramMb: settings.ramMb }); }\n  child.on('close', () => { setMenuStatus(); stopGameOverlay(); });"
    );
  }
  return out;
});

console.log('\nГотово! Патч 12 (оверлей мониторинга в стиле RivaTuner) успешно применён.');