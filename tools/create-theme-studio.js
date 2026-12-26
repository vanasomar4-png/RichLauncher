'use strict';
const fs = require('fs');
const path = require('path');

const studioDir = 'D:\\RichLauncher_Theme_Studio';
const baseIcon = 'D:\\RichLauncher_Base_130\\build\\icon.ico';

function writeFile(relPath, content) {
  const full = path.join(studioDir, relPath);
  if (fs.existsSync(full)) {
    fs.writeFileSync(full + '.bak_studio', fs.readFileSync(full, 'utf8'), 'utf8');
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан:', relPath);
}

// 1. package.json
writeFile('package.json', JSON.stringify({
  name: 'richlauncher-theme-studio',
  productName: 'RichLauncher Theme Studio',
  version: '1.0.0',
  description: 'Конструктор кастомных тем (.richtheme) для RichLauncher',
  main: 'main.js',
  scripts: {
    start: 'electron .',
    dist: 'electron-builder --win nsis'
  },
  devDependencies: {
    electron: '^35.0.0',
    'electron-builder': '^25.1.8'
  },
  build: {
    appId: 'dev.richlauncher.themestudio',
    productName: 'RichLauncher Theme Studio',
    asar: true,
    directories: { output: 'dist', buildResources: 'build' },
    files: ['main.js', 'preload.js', 'index.html', 'package.json'],
    win: {
      target: [{ target: 'nsis', arch: ['x64'] }],
      icon: 'build/icon.ico',
      artifactName: 'RichLauncher-Theme-Studio-Setup-${version}.${ext}'
    },
    nsis: {
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      shortcutName: 'RichLauncher Theme Studio'
    }
  }
}, null, 2) + '\n');

if (fs.existsSync(baseIcon)) {
  fs.mkdirSync(path.join(studioDir, 'build'), { recursive: true });
  fs.copyFileSync(baseIcon, path.join(studioDir, 'build/icon.ico'));
  console.log('[OK] Скопирована иконка build/icon.ico');
}

// 2. main.js
writeFile('main.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, nativeImage } = require('electron');

let mainWin = null;

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#090e12',
    title: 'RichLauncher Theme Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.loadFile(path.join(__dirname, 'index.html'));
}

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
  if (size.width > 1920) {
    img = img.resize({ width: 1920 });
  }
  return \`data:image/jpeg;base64,\${img.toJPEG(85).toString('base64')}\`;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
`);

// 3. preload.js
writeFile('preload.js', `'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('themeStudio', {
  saveTheme: (data) => ipcRenderer.invoke('theme:save', data),
  openTheme: () => ipcRenderer.invoke('theme:open'),
  pickBackground: () => ipcRenderer.invoke('theme:pickBackground'),
});
`);

// 4. index.html (RichLauncher Theme Studio UI + Live Interactive Preview)
writeFile('index.html', `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>RichLauncher Theme Studio</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', system-ui, sans-serif; }
  body {
    background: #090e12;
    color: #eef6f2;
    height: 100vh;
    display: grid;
    grid-template-columns: 360px 1fr;
    overflow: hidden;
  }

  /* Левая панель конструктора */
  .editor {
    background: #0e151b;
    border-right: 1px solid rgba(255,255,255,0.08);
    display: flex;
    flex-direction: column;
    height: 100vh;
  }
  .editor-head {
    padding: 16px 18px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .editor-head h1 { font-size: 16px; font-weight: 800; color: #7de6b8; }
  .editor-head span { font-size: 11px; opacity: 0.65; }

  .editor-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .group {
    background: rgba(255,255,255,0.03);
    border: 1px solid rgba(255,255,255,0.07);
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .group-title {
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #8ea89e;
  }

  .field { display: flex; flex-direction: column; gap: 5px; }
  .field label { font-size: 12px; color: #c7d9d1; display: flex; justify-content: space-between; }
  .field input[type="text"] {
    background: rgba(0,0,0,0.35);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 8px;
    padding: 8px 10px;
    color: #fff;
    font-size: 13px;
    outline: none;
  }
  .field input[type="text"]:focus { border-color: #7de6b8; }

  .color-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 12.5px;
  }
  .color-row input[type="color"] {
    width: 38px;
    height: 28px;
    border: none;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }

  input[type="range"] {
    width: 100%;
    accent-color: #7de6b8;
    cursor: pointer;
  }

  .presets {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 6px;
  }
  .preset-btn {
    padding: 7px 8px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,0.1);
    background: rgba(255,255,255,0.04);
    color: #eef6f2;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .preset-btn:hover { border-color: #7de6b8; background: rgba(125,230,184,0.1); }
  .swatch { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }

  .editor-footer {
    padding: 14px 18px;
    border-top: 1px solid rgba(255,255,255,0.08);
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: #0b1116;
  }
  .btn {
    padding: 10px 14px;
    border-radius: 10px;
    border: 1px solid transparent;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: transform 0.12s, filter 0.15s;
  }
  .btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
  .btn-primary { background: linear-gradient(135deg, #7de6b8, #45bfa3); color: #071410; }
  .btn-secondary { background: rgba(255,255,255,0.07); color: #fff; border-color: rgba(255,255,255,0.12); }
  .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

  /* Правая зона: живой макет RichLauncher */
  .preview-stage {
    padding: 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 50% 30%, #152028, #070b0e);
    position: relative;
  }
  .stage-hint {
    position: absolute;
    top: 14px;
    right: 20px;
    font-size: 12px;
    opacity: 0.65;
  }

  .mock-launcher {
    --t-bg: #070d0b;
    --t-panel: #0f1a16;
    --t-surface: rgba(14, 24, 21, 0.78);
    --t-text: #eef6f2;
    --t-accent: #7de6b8;
    --t-accent-ink: #081510;
    --t-radius: 16px;
    --t-blur: 10px;
    --t-dim: 0.35;

    width: 100%;
    max-width: 740px;
    height: 460px;
    background-color: var(--t-bg);
    background-size: cover;
    background-position: center;
    border-radius: calc(var(--t-radius) + 4px);
    border: 1px solid rgba(255,255,255,0.14);
    box-shadow: 0 28px 70px rgba(0,0,0,0.65);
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
    border-right: 1px solid rgba(255,255,255,0.08);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 16px 0;
    gap: 14px;
  }
  .mock-nav-dot {
    width: 40px;
    height: 40px;
    border-radius: calc(var(--t-radius) * 0.7);
    background: rgba(255,255,255,0.06);
    display: grid;
    place-items: center;
    font-size: 16px;
  }
  .mock-nav-dot.active {
    background: var(--t-accent);
    color: var(--t-accent-ink);
    font-weight: 800;
  }
  .mock-main {
    position: relative;
    z-index: 2;
    padding: 20px 24px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .mock-topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .mock-title { font-size: 18px; font-weight: 800; }
  .mock-chip {
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--t-surface);
    border: 1px solid rgba(255,255,255,0.1);
    font-size: 12px;
    font-weight: 600;
  }
  .mock-cards {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 14px;
  }
  .mock-card {
    background: var(--t-surface);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: var(--t-radius);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mock-card h3 { font-size: 14px; color: var(--t-accent); }
  .mock-card p { font-size: 12px; opacity: 0.78; line-height: 1.45; }
  .mock-play-bar {
    background: var(--t-surface);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: var(--t-radius);
    padding: 14px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mock-play-btn {
    padding: 10px 26px;
    border-radius: calc(var(--t-radius) * 0.75);
    background: var(--t-accent);
    color: var(--t-accent-ink);
    font-weight: 800;
    font-size: 14px;
  }
  .status-toast {
    position: fixed;
    bottom: 18px;
    right: 22px;
    background: #13221d;
    border: 1px solid #7de6b8;
    color: #eef6f2;
    padding: 10px 16px;
    border-radius: 10px;
    font-size: 13px;
    display: none;
    z-index: 99;
  }
</style>
</head>
<body>
  <aside class="editor">
    <div class="editor-head">
      <h1>Theme Studio</h1>
      <span>формат .richtheme</span>
    </div>
    <div class="editor-scroll">
      <div class="group">
        <div class="group-title">Паспорт темы</div>
        <div class="field">
          <label for="themeName">Название темы</label>
          <input id="themeName" type="text" value="Моя крутая тема">
        </div>
        <div class="field">
          <label for="themeAuthor">Автор</label>
          <input id="themeAuthor" type="text" value="RichPlayer">
        </div>
      </div>

      <div class="group">
        <div class="group-title">Быстрые шаблоны</div>
        <div class="presets">
          <button type="button" class="preset-btn" onclick="applyPreset('mint')"><span class="swatch" style="background:#7de6b8"></span>Мятный</button>
          <button type="button" class="preset-btn" onclick="applyPreset('cyber')"><span class="swatch" style="background:#38bdf8"></span>Киберпанк</button>
          <button type="button" class="preset-btn" onclick="applyPreset('nether')"><span class="swatch" style="background:#ff6b6b"></span>Незер</button>
          <button type="button" class="preset-btn" onclick="applyPreset('amethyst')"><span class="swatch" style="background:#c084fc"></span>Аметист</button>
        </div>
      </div>

      <div class="group">
        <div class="group-title">Цвета интерфейса</div>
        <div class="color-row"><label for="cAccent">Главный акцент и кнопки</label><input id="cAccent" type="color" value="#7de6b8"></div>
        <div class="color-row"><label for="cBg">Фон окна</label><input id="cBg" type="color" value="#070d0b"></div>
        <div class="color-row"><label for="cPanel">Боковая панель</label><input id="cPanel" type="color" value="#0f1a16"></div>
        <div class="color-row"><label for="cSurface">Цвет карточек</label><input id="cSurface" type="color" value="#12201b"></div>
        <div class="color-row"><label for="cText">Основной текст</label><input id="cText" type="color" value="#eef6f2"></div>
      </div>

      <div class="group">
        <div class="group-title">Форма и эффекты</div>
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
      </div>

      <div class="group">
        <div class="group-title">Фоновые обои в файле .richtheme</div>
        <div class="btn-row">
          <button type="button" class="btn btn-secondary" id="btnPickBg">🖼 Выбрать фото</button>
          <button type="button" class="btn btn-secondary" id="btnClearBg">Убрать фото</button>
        </div>
      </div>
    </div>

    <div class="editor-footer">
      <button type="button" class="btn btn-primary" id="btnSave">💾 Сохранить в .richtheme</button>
      <button type="button" class="btn btn-secondary" id="btnOpen">📂 Открыть .richtheme</button>
    </div>
  </aside>

  <main class="preview-stage">
    <div class="stage-hint">Предпросмотр в реальном времени · двойной клик по .richtheme сразу ставит тему в RichLauncher</div>
    <div class="mock-launcher" id="preview">
      <div class="mock-overlay"></div>
      <div class="mock-sidebar">
        <div class="mock-nav-dot active">🟩</div>
        <div class="mock-nav-dot">🔨</div>
        <div class="mock-nav-dot">🧰</div>
        <div class="mock-nav-dot">👥</div>
        <div class="mock-nav-dot">🧑</div>
        <div class="mock-nav-dot">⚙️</div>
      </div>
      <div class="mock-main">
        <div class="mock-topbar">
          <div class="mock-title" id="prevTitle">RichLauncher · Моя крутая тема</div>
          <div class="mock-chip" id="prevAuthor">Автор: RichPlayer</div>
        </div>
        <div class="mock-cards">
          <div class="mock-card">
            <h3>Сборка: Fabric 1.20.1</h3>
            <p>Активно модов: 42 · Шейдеры: Complementary · Эталон управления применён.</p>
          </div>
          <div class="mock-card">
            <h3>Друзья в сети</h3>
            <p>Steve_Pro (1.20.1) — доступен голосовой звонок и синхронизация модов.</p>
          </div>
        </div>
        <div class="mock-play-bar">
          <div>
            <div style="font-weight:700;font-size:14px;">Minecraft 1.20.1 Fabric</div>
            <div style="font-size:12px;opacity:0.75;">Выделено 4.0 ГБ RAM · Готово к запуску</div>
          </div>
          <div class="mock-play-btn">▶ Играть</div>
        </div>
      </div>
    </div>
  </main>

  <div class="status-toast" id="toast"></div>

  <script>
    let backgroundDataUrl = null;
    const PRESETS = {
      mint: { accent: '#7de6b8', bg: '#070d0b', panel: '#0f1a16', surface: '#12201b', text: '#eef6f2', radius: 16 },
      cyber: { accent: '#38bdf8', bg: '#070b14', panel: '#0d1526', surface: '#111d33', text: '#eef4ff', radius: 12 },
      nether: { accent: '#ff6b6b', bg: '#140808', panel: '#210e0e', surface: '#2b1313', text: '#fff1f1', radius: 14 },
      amethyst: { accent: '#c084fc', bg: '#0e0814', panel: '#180f24', surface: '#211530', text: '#f7f0ff', radius: 20 },
    };

    function hexToRgb(hex) {
      const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      if (!m) return [18, 32, 27];
      return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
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
      document.getElementById('prevTitle').textContent = 'RichLauncher · ' + name;
      document.getElementById('prevAuthor').textContent = 'Автор: ' + author;
    }

    function applyPreset(key) {
      const p = PRESETS[key];
      if (!p) return;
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

    document.getElementById('btnPickBg').addEventListener('click', async () => {
      try {
        const url = await window.themeStudio.pickBackground();
        if (url) { backgroundDataUrl = url; updatePreview(); showToast('Фон загружен в тему!'); }
      } catch (e) { showToast('Ошибка: ' + e.message); }
    });

    document.getElementById('btnClearBg').addEventListener('click', () => {
      backgroundDataUrl = null;
      updatePreview();
      showToast('Фоновая картинка убрана');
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
        if (savedPath) showToast('Тема сохранена: ' + savedPath);
      } catch (e) { showToast('Ошибка сохранения: ' + e.message); }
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
        showToast('Тема «' + data.name + '» загружена в редактор!');
      } catch (e) { showToast('Ошибка открытия: ' + e.message); }
    });

    updatePreview();
  </script>
</body>
</html>
`);

console.log('\nГотово! Приложение RichLauncher Theme Studio создано в D:\\RichLauncher_Theme_Studio');