'use strict';
const fs = require('fs');
const path = require('path');

const baseSrc = 'D:\\RichLauncher_Base_130\\src';
const studioDir = 'D:\\RichLauncher_Theme_Studio';

function backupIfExists(fullPath) {
  if (fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath + '.bak_native', fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }
}

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// Copy native CSS, fonts and Minecraft block icons from RichLauncher
copyDirRecursive(path.join(baseSrc, 'renderer', 'css'), path.join(studioDir, 'css'));
copyDirRecursive(path.join(baseSrc, 'renderer', 'fonts'), path.join(studioDir, 'fonts'));
copyDirRecursive(path.join(baseSrc, 'assets'), path.join(studioDir, 'assets'));
console.log('[OK] Скопированы стили, шрифты и ассеты из RichLauncher');

// Adjust asset paths in copied CSS if they point to ../../assets/
for (const cssFile of ['base.css', 'components.css', 'layout.css', 'pages.css']) {
  const p = path.join(studioDir, 'css', cssFile);
  if (fs.existsSync(p)) {
    backupIfExists(p);
    let c = fs.readFileSync(p, 'utf8');
    c = c.replace(/url\(["']?\.\.\/\.\.\/assets\//g, 'url("../assets/');
    fs.writeFileSync(p, c, 'utf8');
  }
}

// Update package.json files list so electron-builder packs css/, fonts/ and assets/
const pkgPath = path.join(studioDir, 'package.json');
if (fs.existsSync(pkgPath)) {
  backupIfExists(pkgPath);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.build = pkg.build || {};
  pkg.build.files = ['main.js', 'preload.js', 'index.html', 'css/**/*', 'fonts/**/*', 'assets/**/*', 'package.json'];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('[OK] Обновлён package.json для сборки ассетов');
}

// Write index.html using the exact DOM structure & CSS classes of RichLauncher
const indexPath = path.join(studioDir, 'index.html');
backupIfExists(indexPath);
fs.writeFileSync(indexPath, `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="color-scheme" content="dark" />
    <title>RichLauncher Theme Studio</title>
    <link rel="stylesheet" href="css/fonts.css" />
    <link rel="stylesheet" href="css/tokens.css" />
    <link rel="stylesheet" href="css/base.css" />
    <link rel="stylesheet" href="css/layout.css" />
    <link rel="stylesheet" href="css/components.css" />
    <link rel="stylesheet" href="css/pages.css" />
    <style>
      .studio-grid {
        display: grid;
        grid-template-columns: 370px 1fr;
        gap: 20px;
        align-items: start;
      }
      @media (max-width: 980px) {
        .studio-grid { grid-template-columns: 1fr; }
      }
      .studio-card {
        padding: 20px;
        border-radius: var(--radius-lg);
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .studio-section { display: none; flex-direction: column; gap: 12px; }
      .studio-section.active { display: flex; }
      .color-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 9px 12px;
        border-radius: var(--radius-sm);
        background: rgba(0, 0, 0, 0.25);
        border: 1px solid var(--color-border);
        font-size: 13px;
      }
      .color-row input[type="color"] {
        width: 36px;
        height: 26px;
        border: none;
        border-radius: 6px;
        background: transparent;
        cursor: pointer;
      }
      .range-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid var(--color-border);
      }
      .range-head {
        display: flex;
        justify-content: space-between;
        font-size: 12.5px;
        color: var(--color-text-soft);
      }
      .range-group input[type="range"] {
        width: 100%;
        accent-color: var(--color-accent-strong);
        cursor: pointer;
      }
      .preset-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
      }
      .preset-chip {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background: rgba(0, 0, 0, 0.26);
        border: 1px solid var(--color-border);
        color: var(--color-text);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 0.16s, transform 0.16s;
      }
      .preset-chip:hover {
        border-color: var(--color-accent-strong);
        transform: translateY(-1px);
      }
      .preset-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }

      /* Живой макет лаунчера справа */
      .live-preview {
        --p-bg: #070d0b;
        --p-panel: #0f1a16;
        --p-surface: rgba(14, 24, 21, 0.76);
        --p-text: #eef6f2;
        --p-accent: #a8f0d0;
        --p-accent-strong: #7de6b8;
        --p-accent-ink: #0b1412;
        --p-radius: 16px;
        --p-blur: 6px;
        --p-dim: 0.25;

        border-radius: calc(var(--p-radius) + 4px);
        border: 1px solid var(--color-border-strong);
        background-color: var(--p-bg);
        background-size: cover;
        background-position: center;
        overflow: hidden;
        position: relative;
        min-height: 490px;
        display: grid;
        grid-template-columns: 76px 1fr;
        color: var(--p-text);
        box-shadow: var(--shadow-card);
      }
      .live-preview__backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, var(--p-dim));
        backdrop-filter: blur(var(--p-blur));
        pointer-events: none;
      }
      .live-preview__sidebar {
        position: relative;
        z-index: 2;
        background: var(--p-panel);
        border-right: 1px solid rgba(255,255,255,0.08);
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 16px 0;
        gap: 14px;
      }
      .live-preview__nav {
        width: 44px;
        height: 44px;
        border-radius: calc(var(--p-radius) * 0.72);
        display: grid;
        place-items: center;
        background: rgba(255,255,255,0.04);
      }
      .live-preview__nav.active {
        background: rgba(255,255,255,0.12);
        box-shadow: inset 3px 0 0 var(--p-accent-strong);
      }
      .live-preview__nav img { width: 24px; height: 24px; image-rendering: pixelated; }
      .live-preview__main {
        position: relative;
        z-index: 2;
        padding: 20px 24px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 16px;
      }
      .live-preview__topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .live-preview__chip {
        padding: 6px 14px;
        border-radius: 999px;
        background: var(--p-surface);
        border: 1px solid rgba(255,255,255,0.1);
        font-size: 12.5px;
        font-weight: 600;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .live-preview__cards {
        display: grid;
        grid-template-columns: 1.15fr 0.85fr;
        gap: 14px;
      }
      .live-preview__card {
        background: var(--p-surface);
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: var(--p-radius);
        padding: 16px;
      }
      .live-preview__card h3 { font-size: 14px; color: var(--p-accent); margin-bottom: 6px; }
      .live-preview__card p { font-size: 12.5px; opacity: 0.8; line-height: 1.45; }
      .live-preview__playbar {
        background: var(--p-surface);
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: var(--p-radius);
        padding: 14px 18px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .live-preview__playbtn {
        padding: 10px 26px;
        border-radius: calc(var(--p-radius) * 0.72);
        background: linear-gradient(135deg, var(--p-accent), var(--p-accent-strong));
        color: var(--p-accent-ink);
        font-weight: 800;
        font-size: 14px;
      }
    </style>
  </head>
  <body>
    <div class="app-background" aria-hidden="true"></div>

    <div class="app-shell" id="app-shell">
      <aside class="sidebar">
        <img class="sidebar__logo" src="assets/branding/richlauncher-mark.png" alt="RichLauncher" />
        <nav class="sidebar__nav" id="sidebar-nav" aria-label="Разделы студии">
          <span class="sidebar__indicator" id="nav-indicator" aria-hidden="true"></span>
          <button class="nav-button" type="button" aria-current="page" data-tab="palette" title="Палитра и название">
            <img src="assets/ui/items/grass-block.png" alt="" style="width:28px;height:28px;image-rendering:pixelated;" />
          </button>
          <button class="nav-button" type="button" aria-current="false" data-tab="geometry" title="Обои и геометрия">
            <img src="assets/ui/items/crafting-table.png" alt="" style="width:28px;height:28px;image-rendering:pixelated;" />
          </button>
          <button class="nav-button" type="button" aria-current="false" data-tab="presets" title="Готовые шаблоны">
            <img src="assets/ui/items/chest.png" alt="" style="width:28px;height:28px;image-rendering:pixelated;" />
          </button>
        </nav>
      </aside>

      <header class="topbar">
        <img class="topbar__brand" src="assets/branding/wordmark-transparent.png" alt="RichLauncher" />
        <span class="topbar__title" id="topbar-title">Theme Studio · Палитра</span>
        <div class="topbar__actions">
          <button class="btn btn--secondary btn--compact" id="btn-open" type="button">Открыть .richtheme</button>
          <button class="btn btn--primary btn--compact" id="btn-save" type="button">Сохранить .richtheme</button>
          <div class="window-controls">
            <button class="icon-button" id="window-minimize" type="button" title="Свернуть">—</button>
            <button class="icon-button" id="window-close" type="button" title="Закрыть">✕</button>
          </div>
        </div>
      </header>

      <main class="content">
        <div class="studio-grid">
          <section class="surface studio-card">
            <div class="studio-section active" id="sec-palette">
              <div>
                <h2 style="font-size:16px;">Палитра и паспорт темы</h2>
                <p style="font-size:12.5px;color:var(--color-text-muted);margin-top:3px;">Настройте цвета интерфейса и имя файла .richtheme</p>
              </div>
              <label class="field" style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;color:var(--color-text-soft);">
                <span>Название темы</span>
                <input id="themeName" class="input" type="text" value="Мятный неон" />
              </label>
              <label class="field" style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;color:var(--color-text-soft);">
                <span>Автор темы</span>
                <input id="themeAuthor" class="input" type="text" value="RichPlayer" />
              </label>
              <div class="color-row"><span>Главный акцент и кнопки</span><input id="cAccent" type="color" value="#7de6b8" /></div>
              <div class="color-row"><span>Фон главного окна</span><input id="cBg" type="color" value="#070d0b" /></div>
              <div class="color-row"><span>Боковая панель</span><input id="cPanel" type="color" value="#0f1a16" /></div>
              <div class="color-row"><span>Карточки и блоки</span><input id="cSurface" type="color" value="#0e1815" /></div>
              <div class="color-row"><span>Основной текст</span><input id="cText" type="color" value="#eef6f2" /></div>
            </div>

            <div class="studio-section" id="sec-geometry">
              <div>
                <h2 style="font-size:16px;">Обои и скругления</h2>
                <p style="font-size:12.5px;color:var(--color-text-muted);margin-top:3px;">Выбранная картинка вшивается прямо в файл .richtheme</p>
              </div>
              <div class="range-group">
                <div class="range-head"><span>Скругление углов</span><span id="lblRadius">16 px</span></div>
                <input id="rRadius" type="range" min="4" max="28" value="16" />
              </div>
              <div class="range-group">
                <div class="range-head"><span>Прозрачность карточек</span><span id="lblOpacity">78%</span></div>
                <input id="rOpacity" type="range" min="25" max="100" value="78" />
              </div>
              <div class="range-group">
                <div class="range-head"><span>Размытие обоев (Blur)</span><span id="lblBlur">6 px</span></div>
                <input id="rBlur" type="range" min="0" max="24" value="6" />
              </div>
              <div class="range-group">
                <div class="range-head"><span>Затемнение обоев</span><span id="lblDim">25%</span></div>
                <input id="rDim" type="range" min="0" max="80" value="25" />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <button class="btn btn--secondary btn--compact" id="btnPickBg" type="button">Выбрать обои</button>
                <button class="btn btn--ghost btn--compact" id="btnClearBg" type="button">Убрать обои</button>
              </div>
            </div>

            <div class="studio-section" id="sec-presets">
              <div>
                <h2 style="font-size:16px;">Готовые шаблоны</h2>
                <p style="font-size:12.5px;color:var(--color-text-muted);margin-top:3px;">Выберите стартовую палитру и доработайте под себя</p>
              </div>
              <div class="preset-grid">
                <button type="button" class="preset-chip" onclick="applyPreset('mint')"><span class="preset-dot" style="background:#7de6b8"></span>Мятный</button>
                <button type="button" class="preset-chip" onclick="applyPreset('cyber')"><span class="preset-dot" style="background:#38bdf8"></span>Киберпанк</button>
                <button type="button" class="preset-chip" onclick="applyPreset('nether')"><span class="preset-dot" style="background:#ff6b6b"></span>Незер</button>
                <button type="button" class="preset-chip" onclick="applyPreset('amethyst')"><span class="preset-dot" style="background:#c084fc"></span>Аметист</button>
                <button type="button" class="preset-chip" onclick="applyPreset('gold')"><span class="preset-dot" style="background:#fbbf24"></span>Золото</button>
                <button type="button" class="preset-chip" onclick="applyPreset('emerald')"><span class="preset-dot" style="background:#34d399"></span>Изумруд</button>
              </div>
            </div>

            <p style="font-size:12px;color:var(--color-text-muted);line-height:1.45;">
              Двойной клик по файлу <strong>.richtheme</strong> в Windows автоматически установит тему в RichLauncher 1.6.0.
            </p>
          </section>

          <div class="live-preview" id="preview">
            <div class="live-preview__backdrop"></div>
            <div class="live-preview__sidebar">
              <div class="live-preview__nav active"><img src="assets/ui/items/grass-block.png" alt="" /></div>
              <div class="live-preview__nav"><img src="assets/ui/items/crafting-table.png" alt="" /></div>
              <div class="live-preview__nav"><img src="assets/ui/items/chest.png" alt="" /></div>
            </div>
            <div class="live-preview__main">
              <div class="live-preview__topbar">
                <strong id="prevHeading" style="font-size:17px;">Главная · Мятный неон</strong>
                <span class="live-preview__chip" id="prevAuthorChip">Автор: RichPlayer</span>
              </div>
              <div class="live-preview__cards">
                <div class="live-preview__card">
                  <h3>Сборка: Fabric 1.20.1</h3>
                  <p>Модов: 42 · Шейдеры: Complementary · Эталон управления применён.</p>
                </div>
                <div class="live-preview__card">
                  <h3>Друзья в сети</h3>
                  <p>Steve_Pro (1.20.1) — доступен голосовой звонок и автосинхронизация модов.</p>
                </div>
              </div>
              <div class="live-preview__playbar">
                <div>
                  <div style="font-weight:800;font-size:14px;">Minecraft 1.20.1 Fabric</div>
                  <div style="font-size:12px;opacity:0.75;">Выделено 4.0 ГБ RAM · Готово к запуску</div>
                </div>
                <div class="live-preview__playbtn">Играть</div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>

    <div class="toast-root" id="toast-root" aria-live="polite"></div>

    <script>
      let backgroundDataUrl = null;
      const PRESETS = {
        mint: { name: 'Мятный неон', accent: '#7de6b8', bg: '#070d0b', panel: '#0f1a16', surface: '#0e1815', text: '#eef6f2', radius: 16 },
        cyber: { name: 'Киберпанк', accent: '#38bdf8', bg: '#070b14', panel: '#0d1526', surface: '#111d33', text: '#eef4ff', radius: 12 },
        nether: { name: 'Кровавый Незер', accent: '#ff6b6b', bg: '#140808', panel: '#210e0e', surface: '#2b1313', text: '#fff1f1', radius: 14 },
        amethyst: { name: 'Аметист', accent: '#c084fc', bg: '#0e0814', panel: '#180f24', surface: '#211530', text: '#f7f0ff', radius: 20 },
        gold: { name: 'Золотой слиток', accent: '#fbbf24', bg: '#120f07', panel: '#1f1a0d', surface: '#292211', text: '#fffbeb', radius: 14 },
        emerald: { name: 'Изумруд', accent: '#34d399', bg: '#06120d', panel: '#0c2118', surface: '#112e22', text: '#ecfdf5', radius: 16 },
      };

      const TAB_NAMES = {
        palette: 'Theme Studio · Палитра',
        geometry: 'Theme Studio · Обои и геометрия',
        presets: 'Theme Studio · Шаблоны',
      };

      const navButtons = Array.from(document.querySelectorAll('#sidebar-nav .nav-button'));
      const indicator = document.getElementById('nav-indicator');
      navButtons.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          navButtons.forEach((b, i) => b.setAttribute('aria-current', i === idx ? 'page' : 'false'));
          if (indicator) indicator.style.transform = \`translateY(\${idx * 64}px)\`;
          document.querySelectorAll('.studio-section').forEach((s) => s.classList.remove('active'));
          document.getElementById('sec-' + btn.dataset.tab)?.classList.add('active');
          document.getElementById('topbar-title').textContent = TAB_NAMES[btn.dataset.tab] || 'Theme Studio';
        });
      });

      document.getElementById('window-minimize')?.addEventListener('click', () => window.themeStudio?.minimize?.());
      document.getElementById('window-close')?.addEventListener('click', () => window.themeStudio?.close?.());

      function showToast(text, kind = 'info') {
        const root = document.getElementById('toast-root');
        if (!root) return;
        const el = document.createElement('div');
        el.className = 'toast toast--' + kind;
        el.textContent = text;
        root.append(el);
        setTimeout(() => el.remove(), 3600);
      }

      function hexToRgb(hex) {
        const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [14, 24, 21];
      }

      function updatePreview() {
        const prev = document.getElementById('preview');
        if (!prev) return;
        const name = document.getElementById('themeName').value.trim() || 'Моя тема';
        const author = document.getElementById('themeAuthor').value.trim() || 'Игрок';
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
        const lum = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255;

        prev.style.setProperty('--p-accent', accent);
        prev.style.setProperty('--p-accent-strong', accent);
        prev.style.setProperty('--p-accent-ink', lum > 0.6 ? '#081410' : '#ffffff');
        prev.style.setProperty('--p-bg', bg);
        prev.style.setProperty('--p-panel', panel);
        prev.style.setProperty('--p-surface', \`rgba(\${sr}, \${sg}, \${sb}, \${opacity})\`);
        prev.style.setProperty('--p-text', text);
        prev.style.setProperty('--p-radius', radius + 'px');
        prev.style.setProperty('--p-blur', blur + 'px');
        prev.style.setProperty('--p-dim', String(dim));
        prev.style.backgroundImage = backgroundDataUrl ? \`url("\${backgroundDataUrl}")\` : 'none';

        document.getElementById('lblRadius').textContent = radius + ' px';
        document.getElementById('lblOpacity').textContent = Math.round(opacity * 100) + '%';
        document.getElementById('lblBlur').textContent = blur + ' px';
        document.getElementById('lblDim').textContent = Math.round(dim * 100) + '%';
        document.getElementById('prevHeading').textContent = 'Главная · ' + name;
        document.getElementById('prevAuthorChip').textContent = 'Автор: ' + author;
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
        showToast('Применён пресет «' + p.name + '»', 'success');
      }

      for (const id of ['themeName', 'themeAuthor', 'cAccent', 'cBg', 'cPanel', 'cSurface', 'cText', 'rRadius', 'rOpacity', 'rBlur', 'rDim']) {
        document.getElementById(id)?.addEventListener('input', updatePreview);
      }

      document.getElementById('btnPickBg')?.addEventListener('click', async () => {
        try {
          const url = await window.themeStudio.pickBackground();
          if (url) { backgroundDataUrl = url; updatePreview(); showToast('Фон добавлен в тему', 'success'); }
        } catch (e) { showToast(e.message, 'error'); }
      });

      document.getElementById('btnClearBg')?.addEventListener('click', () => {
        backgroundDataUrl = null;
        updatePreview();
        showToast('Обои убраны', 'info');
      });

      document.getElementById('btn-save')?.addEventListener('click', async () => {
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
          const saved = await window.themeStudio.saveTheme(themeObj);
          if (saved) showToast('Тема сохранена: ' + saved, 'success');
        } catch (e) { showToast(e.message, 'error'); }
      });

      document.getElementById('btn-open')?.addEventListener('click', async () => {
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
          showToast('Тема «' + data.name + '» загружена', 'success');
        } catch (e) { showToast(e.message, 'error'); }
      });

      updatePreview();
    </script>
  </body>
</html>
`, 'utf8');

console.log('\n[OK] RichLauncher Theme Studio собран на родных стилях и блоках Minecraft!');