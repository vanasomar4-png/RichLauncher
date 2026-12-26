'use strict';
const fs = require('fs');
const path = require('path');

const studioDir = 'D:\\RichLauncher_Theme_Studio';
const logoSrc = 'D:\\RichLauncher_Base_130\\src\\renderer\\assets\\branding\\richlauncher-mark.png';

function backupIfExists(fullPath) {
  if (fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath + '.bak_ui', fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }
}

function writeFile(relPath, content) {
  const full = path.join(studioDir, relPath);
  backupIfExists(full);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

if (fs.existsSync(logoSrc)) {
  const logoDest = path.join(studioDir, 'logo.png');
  fs.copyFileSync(logoSrc, logoDest);
  console.log('[OK] Скопирован логотип: logo.png');
} else {
  console.warn('[WARN] Исходный логотип не найден:', logoSrc);
}

writeFile('main.js', `'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, nativeImage } = require('electron');

let mainWin = null;

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1160,
    height: 740,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#070d0b',
    title: 'RichLauncher Theme Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.loadFile(path.join(__dirname, 'index.html'));
}

ipcMain.handle('win:minimize', () => mainWin?.minimize());
ipcMain.handle('win:close', () => mainWin?.close());

ipcMain.handle('theme:save', async (_event, themeObj) => {
  const safeName = String(themeObj?.name || 'CustomTheme').replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_');
  const res = await dialog.showSaveDialog(mainWin, {
    title: 'Сохранить тему RichLauncher (.richtheme)',
    defaultPath: \`\${safeName}.richtheme\`,
    filters: [{ name: 'Тема RichLauncher (*.richtheme)', extensions: ['richtheme'] }],
  });
  if (res.canceled || !res.filePath) return null;

  const payload = {
    format: 'richlauncher-theme-v1',
    createdWith: 'RichLauncher Theme Studio 1.0.0',
    exportedAt: new Date().toISOString(),
    ...themeObj,
  };
  await fsp.writeFile(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
  return res.filePath;
});

ipcMain.handle('theme:open', async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: 'Открыть тему (.richtheme)',
    properties: ['openFile'],
    filters: [{ name: 'Тема RichLauncher (*.richtheme)', extensions: ['richtheme'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const raw = await fsp.readFile(res.filePaths[0], 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed?.format !== 'richlauncher-theme-v1') {
    throw new Error('Этот файл не является темой RichLauncher (.richtheme).');
  }
  return parsed;
});

ipcMain.handle('theme:pickBackground', async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: 'Выберите фоновые обои для темы',
    properties: ['openFile'],
    filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  let img = nativeImage.createFromPath(res.filePaths[0]);
  if (img.isEmpty()) throw new Error('Не удалось прочитать картинку.');
  const size = img.getSize();
  if (size.width > 1920) img = img.resize({ width: 1920 });
  return \`data:image/jpeg;base64,\${img.toJPEG(85).toString('base64')}\`;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
`);

writeFile('preload.js', `'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('themeStudio', {
  minimize: () => ipcRenderer.invoke('win:minimize'),
  close: () => ipcRenderer.invoke('win:close'),
  saveTheme: (data) => ipcRenderer.invoke('theme:save', data),
  openTheme: () => ipcRenderer.invoke('theme:open'),
  pickBackground: () => ipcRenderer.invoke('theme:pickBackground'),
});
`);

writeFile('index.html', `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>RichLauncher Theme Studio</title>
<style>
  :root {
    --bg: #070d0b;
    --panel: #0f1a16;
    --surface: rgba(14, 24, 21, 0.78);
    --border: rgba(168, 240, 208, 0.14);
    --border-strong: rgba(168, 240, 208, 0.3);
    --text: #eef6f2;
    --text-soft: #9bb3a8;
    --accent: #a8f0d0;
    --accent-strong: #7de6b8;
    --accent-ink: #081510;
  }

  * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', system-ui, sans-serif; user-select: none; }

  body {
    background:
      radial-gradient(800px 420px at 20% 0%, rgba(125, 230, 184, 0.1), transparent 65%),
      var(--bg);
    color: var(--text);
    height: 100vh;
    display: grid;
    grid-template-columns: 88px 1fr;
    grid-template-rows: 62px 1fr;
    overflow: hidden;
    border: 1px solid rgba(168, 240, 208, 0.18);
  }

  /* Левая узкая панель навигации как в RichLauncher */
  .sidebar {
    grid-row: 1 / 3;
    background: var(--panel);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 14px 0 18px;
    gap: 14px;
    -webkit-app-region: drag;
  }

  .brand-mark {
    width: 44px;
    height: 44px;
    border-radius: 13px;
    object-fit: cover;
    border: 1px solid var(--border-strong);
    margin-bottom: 10px;
  }

  .nav-btn {
    -webkit-app-region: no-drag;
    width: 52px;
    height: 52px;
    border-radius: 15px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-soft);
    font-size: 20px;
    display: grid;
    place-items: center;
    cursor: pointer;
    position: relative;
    transition: background 0.18s, color 0.18s, transform 0.15s;
  }
  .nav-btn:hover { background: rgba(168, 240, 208, 0.08); color: var(--text); }
  .nav-btn.active {
    background: rgba(168, 240, 208, 0.16);
    color: var(--accent);
    border-color: var(--border-strong);
    box-shadow: 0 0 22px rgba(125, 230, 184, 0.18);
  }

  /* Верхний тайтлбар как в RichLauncher */
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 22px;
    border-bottom: 1px solid var(--border);
    -webkit-app-region: drag;
  }
  .topbar-left { display: flex; align-items: center; gap: 12px; }
  .topbar-title { font-size: 16px; font-weight: 800; letter-spacing: 0.2px; }
  .topbar-title span { color: var(--accent-strong); }
  .pill {
    padding: 4px 11px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 700;
    background: rgba(125, 230, 184, 0.13);
    color: var(--accent);
    border: 1px solid var(--border-strong);
  }

  .topbar-actions {
    -webkit-app-region: no-drag;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .win-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.04);
    color: var(--text-soft);
    font-size: 14px;
    cursor: pointer;
    display: grid;
    place-items: center;
    transition: background 0.15s, color 0.15s;
  }
  .win-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
  .win-btn--close:hover { background: rgba(255, 95, 109, 0.25); color: #ff8a93; border-color: rgba(255, 95, 109, 0.4); }

  /* Рабочая область */
  .workspace {
    padding: 22px 26px;
    display: grid;
    grid-template-columns: 340px 1fr;
    gap: 22px;
    overflow: hidden;
  }

  .surface {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 18px;
    backdrop-filter: blur(14px);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 14px;
  }

  .tab-pane { display: none; flex-direction: column; gap: 13px; }
  .tab-pane.active { display: flex; }

  .pane-title { font-size: 15px; font-weight: 800; color: var(--accent); margin-bottom: 2px; }
  .pane-sub { font-size: 12px; color: var(--text-soft); margin-bottom: 4px; }

  .field { display: flex; flex-direction: column; gap: 5px; }
  .field label { font-size: 12px; color: var(--text-soft); display: flex; justify-content: space-between; }
  .input {
    background: rgba(0, 0, 0, 0.34);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 9px 12px;
    color: #fff;
    font-size: 13px;
    outline: none;
    user-select: text;
  }
  .input:focus { border-color: var(--accent-strong); }

  .color-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-radius: 11px;
    background: rgba(0, 0, 0, 0.24);
    border: 1px solid var(--border);
    font-size: 13px;
  }
  .color-item input[type="color"] {
    width: 34px;
    height: 26px;
    border: none;
    border-radius: 7px;
    background: transparent;
    cursor: pointer;
  }

  input[type="range"] { width: 100%; accent-color: var(--accent-strong); cursor: pointer; }

  .presets-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .preset-card {
    padding: 10px 12px;
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--border);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    transition: border-color 0.15s, transform 0.15s;
  }
  .preset-card:hover { border-color: var(--accent-strong); transform: translateY(-1px); }
  .dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }

  .btn {
    padding: 11px 16px;
    border-radius: 12px;
    border: 1px solid transparent;
    font-size: 13.5px;
    font-weight: 800;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: transform 0.15s, filter 0.15s;
  }
  .btn:hover { transform: translateY(-1px); filter: brightness(1.06); }
  .btn-primary {
    background: linear-gradient(135deg, #a8f0d0, #7de6b8);
    color: var(--accent-ink);
    box-shadow: 0 8px 24px rgba(125, 230, 184, 0.24);
  }
  .btn-secondary {
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    border-color: var(--border);
  }
  .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

  /* Живое окно предпросмотра самого RichLauncher */
  .preview-wrapper {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
  }
  .preview-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12.5px;
    color: var(--text-soft);
  }
  .mock-launcher {
    --t-bg: #070d0b;
    --t-panel: #0f1a16;
    --t-surface: rgba(14, 24, 21, 0.78);
    --t-text: #eef6f2;
    --t-accent: #7de6b8;
    --t-accent-ink: #081510;
    --t-radius: 16px;
    --t-blur: 8px;
    --t-dim: 0.25;

    flex: 1;
    background-color: var(--t-bg);
    background-size: cover;
    background-position: center;
    border-radius: calc(var(--t-radius) + 4px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
    display: grid;
    grid-template-columns: 74px 1fr;
    overflow: hidden;
    position: relative;
    color: var(--t-text);
  }
  .mock-overlay {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, var(--t-dim));
    backdrop-filter: blur(var(--t-blur));
    pointer-events: none;
  }
  .mock-sidebar {
    position: relative;
    z-index: 2;
    background: var(--t-panel);
    border-right: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 16px 0;
    gap: 12px;
  }
  .mock-ico {
    width: 42px;
    height: 42px;
    border-radius: calc(var(--t-radius) * 0.72);
    background: rgba(255, 255, 255, 0.05);
    display: grid;
    place-items: center;
    font-size: 16px;
  }
  .mock-ico.active {
    background: var(--t-accent);
    color: var(--t-accent-ink);
    font-weight: 800;
  }
  .mock-content {
    position: relative;
    z-index: 2;
    padding: 20px 24px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .mock-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mock-head-title { font-size: 18px; font-weight: 800; }
  .mock-account {
    padding: 6px 14px;
    border-radius: 999px;
    background: var(--t-surface);
    border: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 12px;
    font-weight: 700;
  }
  .mock-grid {
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    gap: 14px;
  }
  .mock-box {
    background: var(--t-surface);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: var(--t-radius);
    padding: 16px;
  }
  .mock-box h3 { font-size: 14px; color: var(--t-accent); margin-bottom: 6px; }
  .mock-box p { font-size: 12px; opacity: 0.78; line-height: 1.45; }
  .mock-footer {
    background: var(--t-surface);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: var(--t-radius);
    padding: 14px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mock-play {
    padding: 10px 26px;
    border-radius: calc(var(--t-radius) * 0.75);
    background: var(--t-accent);
    color: var(--t-accent-ink);
    font-weight: 800;
    font-size: 14px;
  }
  .toast {
    position: fixed;
    bottom: 18px;
    right: 22px;
    background: #10201a;
    border: 1px solid var(--accent-strong);
    color: var(--text);
    padding: 10px 16px;
    border-radius: 12px;
    font-size: 13px;
    display: none;
    z-index: 100;
  }
</style>
</head>
<body>
  <aside class="sidebar">
    <img src="logo.png" alt="RichLauncher" class="brand-mark" onerror="this.style.display='none'">
    <button type="button" class="nav-btn active" data-tab="palette" title="Палитра и паспорт">🎨</button>
    <button type="button" class="nav-btn" data-tab="media" title="Обои и геометрия">🖼️</button>
    <button type="button" class="nav-btn" data-tab="presets" title="Готовые пресеты">✨</button>
  </aside>

  <header class="topbar">
    <div class="topbar-left">
      <div class="topbar-title">RichLauncher · <span>Theme Studio</span></div>
      <span class="pill">Формат .richtheme</span>
    </div>
    <div class="topbar-actions">
      <button type="button" class="btn btn-secondary" id="btnOpen" style="padding:7px 12px;font-size:12px;">📂 Открыть .richtheme</button>
      <button type="button" class="btn btn-primary" id="btnSave" style="padding:7px 12px;font-size:12px;">💾 Сохранить .richtheme</button>
      <button type="button" class="win-btn" id="btnMin" title="Свернуть">—</button>
      <button type="button" class="win-btn win-btn--close" id="btnClose" title="Закрыть">✕</button>
    </div>
  </header>

  <div class="workspace">
    <section class="surface">
      <div class="tab-pane active" id="pane-palette">
        <div>
          <div class="pane-title">Палитра и название</div>
          <div class="pane-sub">Настройте фирменные цвета интерфейса</div>
        </div>
        <div class="field">
          <label for="themeName">Название темы</label>
          <input id="themeName" class="input" type="text" value="Мятный неон">
        </div>
        <div class="field">
          <label for="themeAuthor">Автор темы</label>
          <input id="themeAuthor" class="input" type="text" value="RichPlayer">
        </div>
        <div class="color-item"><span>Главный акцент и кнопки</span><input id="cAccent" type="color" value="#7de6b8"></div>
        <div class="color-item"><span>Фон главного окна</span><input id="cBg" type="color" value="#070d0b"></div>
        <div class="color-item"><span>Боковая панель</span><input id="cPanel" type="color" value="#0f1a16"></div>
        <div class="color-item"><span>Карточки и блоки</span><input id="cSurface" type="color" value="#12201b"></div>
        <div class="color-item"><span>Цвет текста</span><input id="cText" type="color" value="#eef6f2"></div>
      </div>

      <div class="tab-pane" id="pane-media">
        <div>
          <div class="pane-title">Обои и геометрия</div>
          <div class="pane-sub">Картинка вшивается прямо внутрь файла .richtheme</div>
        </div>
        <div class="field">
          <label for="rRadius"><span>Скругление углов</span><span id="lblRadius">16 px</span></label>
          <input id="rRadius" type="range" min="4" max="28" value="16">
        </div>
        <div class="field">
          <label for="rOpacity"><span>Прозрачность карточек</span><span id="lblOpacity">80%</span></label>
          <input id="rOpacity" type="range" min="25" max="100" value="80">
        </div>
        <div class="field">
          <label for="rBlur"><span>Размытие обоев (Blur)</span><span id="lblBlur">6 px</span></label>
          <input id="rBlur" type="range" min="0" max="24" value="6">
        </div>
        <div class="field">
          <label for="rDim"><span>Затемнение обоев</span><span id="lblDim">25%</span></label>
          <input id="rDim" type="range" min="0" max="80" value="25">
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-secondary" id="btnPickBg">🖼 Выбрать фото</button>
          <button type="button" class="btn btn-secondary" id="btnClearBg">Убрать фото</button>
        </div>
      </div>

      <div class="tab-pane" id="pane-presets">
        <div>
          <div class="pane-title">Стартовые пресеты</div>
          <div class="pane-sub">Выберите основу и доработайте под себя</div>
        </div>
        <div class="presets-grid">
          <button type="button" class="preset-card" onclick="applyPreset('mint')"><span class="dot" style="background:#7de6b8"></span>Мятный</button>
          <button type="button" class="preset-card" onclick="applyPreset('cyber')"><span class="dot" style="background:#38bdf8"></span>Киберпанк</button>
          <button type="button" class="preset-card" onclick="applyPreset('nether')"><span class="dot" style="background:#ff6b6b"></span>Незер</button>
          <button type="button" class="preset-card" onclick="applyPreset('amethyst')"><span class="dot" style="background:#c084fc"></span>Аметист</button>
          <button type="button" class="preset-card" onclick="applyPreset('gold')"><span class="dot" style="background:#fbbf24"></span>Золото</button>
          <button type="button" class="preset-card" onclick="applyPreset('emerald')"><span class="dot" style="background:#34d399"></span>Изумруд</button>
        </div>
      </div>

      <div style="font-size:11.5px;color:var(--text-soft);line-height:1.45;">
        Двойной клик по файлу <strong>.richtheme</strong> в Windows автоматически установит тему в RichLauncher.
      </div>
    </section>

    <main class="preview-wrapper">
      <div class="preview-bar">
        <span>Живой предпросмотр окна RichLauncher</span>
        <span id="prevBadge">Мятный неон · RichPlayer</span>
      </div>
      <div class="mock-launcher" id="preview">
        <div class="mock-overlay"></div>
        <div class="mock-sidebar">
          <div class="mock-ico active">🟩</div>
          <div class="mock-ico">🔨</div>
          <div class="mock-ico">🧰</div>
          <div class="mock-ico">👥</div>
          <div class="mock-ico">🧑</div>
          <div class="mock-ico">⚙️</div>
        </div>
        <div class="mock-content">
          <div class="mock-head">
            <div class="mock-head-title">Главная</div>
            <div class="mock-account" id="prevAuthor">🧑 RichPlayer</div>
          </div>
          <div class="mock-grid">
            <div class="mock-box">
              <h3>Сборка: Fabric 1.20.1</h3>
              <p>Модов: 42 · Шейдеры: Complementary · Эталон управления применён.</p>
            </div>
            <div class="mock-box">
              <h3>Друзья в сети</h3>
              <p>Steve_Pro (1.20.1) — доступен голосовой звонок и автосинхронизация модов.</p>
            </div>
          </div>
          <div class="mock-footer">
            <div>
              <div style="font-weight:800;font-size:14px;">Minecraft 1.20.1 Fabric</div>
              <div style="font-size:12px;opacity:0.75;">Выделено 4.0 ГБ RAM · Готово к запуску</div>
            </div>
            <div class="mock-play">▶ Играть</div>
          </div>
        </div>
      </div>
    </main>
  </div>

  <div class="toast" id="toast"></div>

  <script>
    let backgroundDataUrl = null;
    const PRESETS = {
      mint: { name: 'Мятный неон', accent: '#7de6b8', bg: '#070d0b', panel: '#0f1a16', surface: '#12201b', text: '#eef6f2', radius: 16 },
      cyber: { name: 'Киберпанк', accent: '#38bdf8', bg: '#070b14', panel: '#0d1526', surface: '#111d33', text: '#eef4ff', radius: 12 },
      nether: { name: 'Кровавый Незер', accent: '#ff6b6b', bg: '#140808', panel: '#210e0e', surface: '#2b1313', text: '#fff1f1', radius: 14 },
      amethyst: { name: 'Аметист', accent: '#c084fc', bg: '#0e0814', panel: '#180f24', surface: '#211530', text: '#f7f0ff', radius: 20 },
      gold: { name: 'Золотой слиток', accent: '#fbbf24', bg: '#120f07', panel: '#1f1a0d', surface: '#292211', text: '#fffbeb', radius: 14 },
      emerald: { name: 'Изумруд', accent: '#34d399', bg: '#06120d', panel: '#0c2118', surface: '#112e22', text: '#ecfdf5', radius: 16 },
    };

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('pane-' + btn.dataset.tab).classList.add('active');
      });
    });

    function hexToRgb(hex) {
      const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [18, 32, 27];
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      clearTimeout(el._t);
      el._t = setTimeout(() => { el.style.display = 'none'; }, 3500);
    }

    function updatePreview() {
      const prev = document.getElementById('preview');
      const name = document.getElementById('themeName').value || 'Моя тема';
      const author = document.getElementById('themeAuthor').value || 'Игрок';
      const accent = document.getElementById('cAccent').value;
      const bg = document.getElementById('cBg').value;
      const panel = document.getElementById('cPanel').value;
      const surfaceHex = document.getElementById('cSurface').value;
      const text = document.getElementById('cText').value;
      const radius = Number(document.getElementById('rRadius').value);
      const opacity = Number(document.getElementById('rOpacity').value) / 100;
      const blur = Number(document.getElementById('rBlur').value);
      const dim = Number(document.getElementById('rDim').value) / 100;

      const [sr, sg, sb] = hexToRgb(surfaceHex);
      const [ar, ag, ab] = hexToRgb(accent);
      const luminance = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255;

      prev.style.setProperty('--t-accent', accent);
      prev.style.setProperty('--t-accent-ink', luminance > 0.6 ? '#081410' : '#ffffff');
      prev.style.setProperty('--t-bg', bg);
      prev.style.setProperty('--t-panel', panel);
      prev.style.setProperty('--t-surface', \`rgba(\${sr}, \${sg}, \${sb}, \${opacity})\`);
      prev.style.setProperty('--t-text', text);
      prev.style.setProperty('--t-radius', radius + 'px');
      prev.style.setProperty('--t-blur', blur + 'px');
      prev.style.setProperty('--t-dim', String(dim));
      prev.style.backgroundImage = backgroundDataUrl ? \`url("\${backgroundDataUrl}")\` : 'none';

      document.getElementById('lblRadius').textContent = radius + ' px';
      document.getElementById('lblOpacity').textContent = Math.round(opacity * 100) + '%';
      document.getElementById('lblBlur').textContent = blur + ' px';
      document.getElementById('lblDim').textContent = Math.round(dim * 100) + '%';
      document.getElementById('prevBadge').textContent = name + ' · ' + author;
      document.getElementById('prevAuthor').textContent = '🧑 ' + author;
    }

    function applyPreset(key) {
      const p = PRESETS[key];
      if (!p) return;
      document.getElementById('themeName').value = p.name;
      document.getElementById('cAccent').value = p.accent;
      document.getElementById('cBg').value = p.bg;
      document.getElementById('cPanel').value = p.panel;
      document.getElementById('cSurface').value = p.surface;
      document.getElementById('cText').value = p.text;
      document.getElementById('rRadius').value = p.radius;
      updatePreview();
    }

    for (const id of ['themeName', 'themeAuthor', 'cAccent', 'cBg', 'cPanel', 'cSurface', 'cText', 'rRadius', 'rOpacity', 'rBlur', 'rDim']) {
      document.getElementById(id).addEventListener('input', updatePreview);
    }

    document.getElementById('btnMin')?.addEventListener('click', () => window.themeStudio?.minimize?.());
    document.getElementById('btnClose')?.addEventListener('click', () => window.themeStudio?.close?.());

    document.getElementById('btnPickBg').addEventListener('click', async () => {
      try {
        const url = await window.themeStudio.pickBackground();
        if (url) { backgroundDataUrl = url; updatePreview(); showToast('Обои добавлены в тему!'); }
      } catch (e) { showToast('Ошибка: ' + e.message); }
    });

    document.getElementById('btnClearBg').addEventListener('click', () => {
      backgroundDataUrl = null;
      updatePreview();
      showToast('Обои убраны');
    });

    document.getElementById('btnSave').addEventListener('click', async () => {
      const themeObj = {
        name: document.getElementById('themeName').value.trim() || 'CustomTheme',
        author: document.getElementById('themeAuthor').value.trim() || 'RichPlayer',
        colors: {
          accent: document.getElementById('cAccent').value,
          bg: document.getElementById('cBg').value,
          panel: document.getElementById('cPanel').value,
          surface: document.getElementById('cSurface').value,
          text: document.getElementById('cText').value,
        },
        layout: {
          radius: Number(document.getElementById('rRadius').value),
          surfaceOpacity: Number(document.getElementById('rOpacity').value) / 100,
          bgBlur: Number(document.getElementById('rBlur').value),
          bgDim: Number(document.getElementById('rDim').value) / 100,
        },
        backgroundDataUrl,
      };
      try {
        const savedPath = await window.themeStudio.saveTheme(themeObj);
        if (savedPath) showToast('Сохранено: ' + savedPath);
      } catch (e) { showToast('Ошибка: ' + e.message); }
    });

    document.getElementById('btnOpen').addEventListener('click', async () => {
      try {
        const data = await window.themeStudio.openTheme();
        if (!data) return;
        document.getElementById('themeName').value = data.name || 'Тема';
        document.getElementById('themeAuthor').value = data.author || 'Автор';
        if (data.colors) {
          if (data.colors.accent) document.getElementById('cAccent').value = data.colors.accent;
          if (data.colors.bg) document.getElementById('cBg').value = data.colors.bg;
          if (data.colors.panel) document.getElementById('cPanel').value = data.colors.panel;
          if (data.colors.surface) document.getElementById('cSurface').value = data.colors.surface;
          if (data.colors.text) document.getElementById('cText').value = data.colors.text;
        }
        if (data.layout) {
          if (data.layout.radius != null) document.getElementById('rRadius').value = data.layout.radius;
          if (data.layout.surfaceOpacity != null) document.getElementById('rOpacity').value = Math.round(data.layout.surfaceOpacity * 100);
          if (data.layout.bgBlur != null) document.getElementById('rBlur').value = data.layout.bgBlur;
          if (data.layout.bgDim != null) document.getElementById('rDim').value = Math.round(data.layout.bgDim * 100);
        }
        backgroundDataUrl = data.backgroundDataUrl || null;
        updatePreview();
        showToast('Тема «' + data.name + '» загружена!');
      } catch (e) { showToast('Ошибка: ' + e.message); }
    });

    updatePreview();
  </script>
</body>
</html>
`);

console.log('\n[OK] RichLauncher Theme Studio обновлён в точном стиле самого RichLauncher!');