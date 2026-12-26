'use strict';
const fs = require('fs');
const path = require('path');

const launcherDir = 'D:\\RichLauncher_Base_130';
const studioDir = 'D:\\RichLauncher_Theme_Studio';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath + '.bak_p18', fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }
}

// 1. UPDATE LAUNCHER appearance.js TO APPLY FULL .richtheme + SIDEBAR BLUR/OPACITY
{
  const appJsPath = path.join(launcherDir, 'src/renderer/js/core/appearance.js');
  backupFile(appJsPath);
  fs.writeFileSync(appJsPath, `/**
 * Applies the appearance settings (accent colour, custom .richtheme, background, corners, motion, scale) to the page.
 */

export const THEME_PRESETS = [
  { id: 'emerald', label: 'Изумруд', color: '#a8f0d0' },
  { id: 'ocean', label: 'Океан', color: '#7cc8ff' },
  { id: 'sunset', label: 'Закат', color: '#ffb27a' },
  { id: 'sakura', label: 'Сакура', color: '#ff9fc8' },
  { id: 'violet', label: 'Фиалка', color: '#c1a6ff' },
  { id: 'gold', label: 'Золото', color: '#ffd479' },
  { id: 'mono', label: 'Графит', color: '#d8dee3' },
];

const RADIUS_BY_STYLE = {
  sharp: { sm: 4, md: 6, lg: 10 },
  round: { sm: 14, md: 20, lg: 30 },
};

const COLOR_VARIABLES = [
  '--accent-rgb', '--accent-strong-rgb', '--bg-rgb', '--surface-rgb', '--surface-strong-rgb', '--hover-rgb',
  '--color-accent', '--color-accent-strong', '--color-accent-glow', '--color-border', '--color-border-strong',
  '--color-bg', '--color-surface', '--color-surface-strong', '--color-surface-hover', '--color-panel',
  '--color-text', '--color-text-soft', '--color-text-muted', '--color-text-on-accent', '--color-success',
  '--shadow-glow', '--panel-hue', '--panel-saturate', '--sidebar-blur',
];

function hexToRgb(hex) {
  const clean = String(hex || '#7de6b8').replace('#', '');
  const value = Number.parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgbToHsl([red, green, blue]) {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue;
  if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return [hue * 60, saturation, lightness];
}

export function hslToRgb([hue, saturation, lightness]) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lightness - chroma / 2;
  const sector = Math.floor(((hue % 360) + 360) % 360 / 60);
  const [r, g, b] = [[chroma, x, 0], [x, chroma, 0], [0, chroma, x], [0, x, chroma], [x, 0, chroma], [chroma, 0, x]][sector];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const rgbText = (rgb) => rgb.join(', ');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function resolveAccent(settings) {
  if (settings.customTheme?.accent) return settings.customTheme.accent;
  const preset = THEME_PRESETS.find((entry) => entry.id === settings.accentPreset);
  return preset ? preset.color : settings.accentColor;
}

export function accentTone(settings) {
  const [hue, saturation] = rgbToHsl(hexToRgb(resolveAccent(settings)));
  return { hue, satScale: clamp(saturation / 0.7, 0.15, 1.2), isDefault: settings.accentPreset === 'emerald' && !settings.customTheme };
}

function applyCustomTheme(root, ct) {
  const set = (name, value) => root.style.setProperty(name, value);
  const accent = hexToRgb(ct.accent || '#7de6b8');
  const [hue, sat, light] = rgbToHsl(accent);
  const strong = hslToRgb([hue, clamp(sat + 0.05, 0, 1), clamp(light - 0.08, 0.35, 0.9)]);
  const bg = hexToRgb(ct.bg || '#070d0b');
  const panel = hexToRgb(ct.panel || '#0f1a16');
  const surface = hexToRgb(ct.surface || '#12201b');
  const text = hexToRgb(ct.text || '#eef6f2');
  const surfaceOpacity = clamp(Number(ct.surfaceOpacity ?? 0.78), 0.15, 1);
  const panelOpacity = clamp(Number(ct.panelOpacity ?? 0.85), 0.15, 1);
  const sidebarBlur = clamp(Number(ct.sidebarBlur ?? 12), 0, 40);
  const lum = (0.299 * accent[0] + 0.587 * accent[1] + 0.114 * accent[2]) / 255;

  set('--accent-rgb', rgbText(accent));
  set('--accent-strong-rgb', rgbText(strong));
  set('--bg-rgb', rgbText(bg));
  set('--surface-rgb', rgbText(surface));
  set('--surface-strong-rgb', rgbText(surface));
  set('--hover-rgb', rgbText(surface));

  set('--color-accent', \`rgb(\${rgbText(accent)})\`);
  set('--color-accent-strong', \`rgb(\${rgbText(strong)})\`);
  set('--color-success', \`rgb(\${rgbText(strong)})\`);
  set('--color-accent-glow', \`rgba(\${rgbText(accent)}, 0.35)\`);
  set('--color-border', \`rgba(\${rgbText(accent)}, 0.15)\`);
  set('--color-border-strong', \`rgba(\${rgbText(accent)}, 0.32)\`);
  set('--shadow-glow', \`0 0 36px rgba(\${rgbText(accent)}, 0.24)\`);

  set('--color-bg', \`rgb(\${rgbText(bg)})\`);
  set('--color-panel', \`rgba(\${rgbText(panel)}, \${panelOpacity})\`);
  set('--sidebar-blur', \`\${sidebarBlur}px\`);
  set('--color-surface', \`rgba(\${rgbText(surface)}, \${surfaceOpacity})\`);
  set('--color-surface-strong', \`rgba(\${rgbText(surface)}, \${Math.min(1, surfaceOpacity + 0.14)})\`);
  set('--color-surface-hover', \`rgba(\${rgbText(surface)}, \${Math.min(1, surfaceOpacity + 0.1)})\`);

  set('--color-text', \`rgb(\${rgbText(text)})\`);
  set('--color-text-soft', \`rgba(\${rgbText(text)}, 0.75)\`);
  set('--color-text-muted', \`rgba(\${rgbText(text)}, 0.52)\`);
  set('--color-text-on-accent', lum > 0.58 ? '#081410' : '#ffffff');

  set('--panel-hue', Math.round(hue - 155) + 'deg');
  set('--panel-saturate', String(clamp(sat / 0.7, 0.15, 1.2)));
}

function applyColors(root, settings) {
  if (settings.customTheme && typeof settings.customTheme === 'object') {
    applyCustomTheme(root, settings.customTheme);
    return;
  }
  const isDefault = settings.accentPreset === 'emerald';
  if (isDefault) {
    for (const name of COLOR_VARIABLES) {
      root.style.removeProperty(name);
    }
    return;
  }
  const accent = hexToRgb(resolveAccent(settings));
  const [hue, accentSaturation, accentLightness] = rgbToHsl(accent);
  const tint = clamp(accentSaturation / 0.75, 0.12, 1);
  const surface = (saturation, lightness) => hslToRgb([hue, saturation * tint, lightness]);
  const strong = hslToRgb([hue, clamp(accentSaturation + 0.05, 0, 1), clamp(accentLightness - 0.1, 0.35, 0.9)]);
  const bg = surface(0.29, 0.04);
  const surfaceRgb = surface(0.26, 0.08);
  const surfaceStrong = surface(0.28, 0.06);
  const hover = surface(0.22, 0.15);
  const set = (name, value) => root.style.setProperty(name, value);

  set('--accent-rgb', rgbText(accent));
  set('--accent-strong-rgb', rgbText(strong));
  set('--bg-rgb', rgbText(bg));
  set('--surface-rgb', rgbText(surfaceRgb));
  set('--surface-strong-rgb', rgbText(surfaceStrong));
  set('--hover-rgb', rgbText(hover));
  set('--color-accent', \`rgb(\${rgbText(accent)})\`);
  set('--color-accent-strong', \`rgb(\${rgbText(strong)})\`);
  set('--color-success', \`rgb(\${rgbText(strong)})\`);
  set('--color-accent-glow', \`rgba(\${rgbText(accent)}, 0.35)\`);
  set('--color-border', \`rgba(\${rgbText(accent)}, 0.12)\`);
  set('--color-border-strong', \`rgba(\${rgbText(accent)}, 0.26)\`);
  set('--shadow-glow', \`0 0 36px rgba(\${rgbText(accent)}, 0.22)\`);
  set('--color-bg', \`rgb(\${rgbText(bg)})\`);
  set('--color-surface', \`rgba(\${rgbText(surfaceRgb)}, 0.72)\`);
  set('--color-surface-strong', \`rgba(\${rgbText(surfaceStrong)}, 0.94)\`);
  set('--color-surface-hover', \`rgba(\${rgbText(hover)}, 0.8)\`);
  set('--color-panel', \`rgb(\${rgbText(surface(0.3, 0.07))})\`);
  set('--sidebar-blur', '0px');
  set('--color-text', \`rgb(\${rgbText(surface(0.25, 0.95))})\`);
  set('--color-text-soft', \`rgb(\${rgbText(surface(0.13, 0.7))})\`);
  set('--color-text-muted', \`rgb(\${rgbText(surface(0.1, 0.5))})\`);
  set('--color-text-on-accent', \`rgb(\${rgbText(surface(0.4, 0.07))})\`);
  const tone = accentTone(settings);
  set('--panel-hue', Math.round(tone.hue - 155) + 'deg');
  set('--panel-saturate', String(tone.satScale));
}

function applyShape(root, settings) {
  if (settings.customTheme && Number.isFinite(Number(settings.customTheme.radius))) {
    const base = Number(settings.customTheme.radius);
    root.style.setProperty('--radius-sm', \`\${Math.max(0, Math.round(base * 0.7))}px\`);
    root.style.setProperty('--radius-md', \`\${base}px\`);
    root.style.setProperty('--radius-lg', \`\${Math.round(base * 1.4)}px\`);
    return;
  }
  const radius = RADIUS_BY_STYLE[settings.cornerStyle];
  for (const [name, key] of [['--radius-sm', 'sm'], ['--radius-md', 'md'], ['--radius-lg', 'lg']]) {
    if (radius) {
      root.style.setProperty(name, \`\${radius[key]}px\`);
    } else {
      root.style.removeProperty(name);
    }
  }
}

let appliedScale = null;

export function applyAppearance(settings) {
  if (!settings) return;
  const root = document.documentElement;
  applyColors(root, settings);
  applyShape(root, settings);
  root.dataset.motion = settings.motion ?? 'full';
  root.dataset.tooltips = settings.tooltips === false ? 'off' : 'on';
  root.style.setProperty('--bg-dim', String((settings.backgroundDim ?? 0) / 100));
  root.style.setProperty('--bg-blur', \`\${settings.backgroundBlur ?? 0}px\`);
  const scale = (settings.uiScale ?? 100) / 100;
  if (scale !== appliedScale) {
    appliedScale = scale;
    window.richlauncher.app.setZoom?.(scale);
  }
}

export function applyBackgroundImage(dataUrl) {
  const background = document.querySelector('.app-background');
  if (background) {
    background.style.backgroundImage = dataUrl ? \`url("\${dataUrl}")\` : '';
  }
}
`, 'utf8');
  console.log('[OK] Обновлён: src/renderer/js/core/appearance.js');
}

// 2. ADD backdrop-filter: blur(var(--sidebar-blur, 0px)) TO .sidebar IN layout.css
{
  const layoutCssPath = path.join(launcherDir, 'src/renderer/css/layout.css');
  backupFile(layoutCssPath);
  let lcss = fs.readFileSync(layoutCssPath, 'utf8');
  if (!lcss.includes('--sidebar-blur')) {
    lcss = lcss.replace(
      '.sidebar {',
      '.sidebar {\r\n  backdrop-filter: blur(var(--sidebar-blur, 0px));\r\n  -webkit-backdrop-filter: blur(var(--sidebar-blur, 0px));'
    );
    fs.writeFileSync(layoutCssPath, lcss, 'utf8');
    console.log('[OK] Добавлено размытие сайдбара в layout.css');
  }
}

// 3. CLEAR customTheme WHEN USER PICKS A BUILT-IN PRESET IN settingsService.js
{
  const ssPath = path.join(launcherDir, 'src/main/settings/settingsService.js');
  backupFile(ssPath);
  let ss = fs.readFileSync(ssPath, 'utf8');
  if (!ss.includes("input.accentPreset && input.accentPreset !== 'custom'")) {
    ss = ss.replace(
      "if (input.customTheme && typeof input.customTheme === 'object') {\r\n    result.customTheme = input.customTheme;\r\n  } else if (input.theme && input.theme !== 'custom') {\r\n    result.customTheme = null;\r\n  }",
      "if (input.customTheme && typeof input.customTheme === 'object') {\r\n    result.customTheme = input.customTheme;\r\n  } else if (input.accentPreset && input.accentPreset !== 'custom') {\r\n    result.customTheme = null;\r\n  }"
    );
    fs.writeFileSync(ssPath, ss, 'utf8');
    console.log('[OK] Обновлён: settingsService.js');
  }
}

// 4. UPDATE fileAssociation.js TO PASS panelOpacity, sidebarBlur AND accentPreset: 'custom'
{
  const faPath = path.join(launcherDir, 'src/main/settings/fileAssociation.js');
  backupFile(faPath);
  let fa = fs.readFileSync(faPath, 'utf8');
  fa = fa
    .replace("theme: 'custom',", "accentPreset: 'custom',")
    .replace(
      'surfaceOpacity: Number(theme.layout?.surfaceOpacity ?? 0.8),',
      'surfaceOpacity: Number(theme.layout?.surfaceOpacity ?? 0.8),\n      panelOpacity: Number(theme.layout?.panelOpacity ?? 0.82),\n      sidebarBlur: Number(theme.layout?.sidebarBlur ?? 12),'
    );
  fs.writeFileSync(faPath, fa, 'utf8');
  console.log('[OK] Обновлён: fileAssociation.js');
}

// 5. UPDATE THEME STUDIO (D:\\RichLauncher_Theme_Studio\\index.html) WITH SIDEBAR OPACITY & BLUR SLIDERS
{
  const stHtmlPath = path.join(studioDir, 'index.html');
  backupFile(stHtmlPath);
  let st = fs.readFileSync(stHtmlPath, 'utf8');
  st = st
    .replace(
      '--p-panel: #0f1a16;',
      '--p-panel: rgba(15, 26, 22, 0.82);\n        --p-sidebar-blur: 12px;'
    )
    .replace(
      'background: var(--p-panel);',
      'background: var(--p-panel);\n        backdrop-filter: blur(var(--p-sidebar-blur));\n        -webkit-backdrop-filter: blur(var(--p-sidebar-blur));'
    )
    .replace(
      '<div class="range-head"><span>Прозрачность карточек</span><span id="lblOpacity">78%</span></div>\n                <input id="rOpacity" type="range" min="25" max="100" value="78" />',
      '<div class="range-head"><span>Прозрачность карточек</span><span id="lblOpacity">78%</span></div>\n                <input id="rOpacity" type="range" min="25" max="100" value="78" />\n              </div>\n              <div class="range-group">\n                <div class="range-head"><span>Прозрачность боковой панели</span><span id="lblPanelOpacity">82%</span></div>\n                <input id="rPanelOpacity" type="range" min="20" max="100" value="82" />\n              </div>\n              <div class="range-group">\n                <div class="range-head"><span>Размытие боковой панели (Blur)</span><span id="lblSidebarBlur">12 px</span></div>\n                <input id="rSidebarBlur" type="range" min="0" max="28" value="12" />'
    )
    .replace(
      "const opacity = Number(document.getElementById('rOpacity').value) / 100;",
      "const opacity = Number(document.getElementById('rOpacity').value) / 100;\n        const panelOpacity = Number(document.getElementById('rPanelOpacity').value) / 100;\n        const sidebarBlur = Number(document.getElementById('rSidebarBlur').value);"
    )
    .replace(
      'const [sr, sg, sb] = hexToRgb(surfaceHex);',
      'const [sr, sg, sb] = hexToRgb(surfaceHex);\n        const [pr, pg, pb] = hexToRgb(panel);'
    )
    .replace(
      "prev.style.setProperty('--p-panel', panel);",
      "prev.style.setProperty('--p-panel', `rgba(${pr}, ${pg}, ${pb}, ${panelOpacity})`);\n        prev.style.setProperty('--p-sidebar-blur', sidebarBlur + 'px');"
    )
    .replace(
      "document.getElementById('lblOpacity').textContent = Math.round(opacity * 100) + '%';",
      "document.getElementById('lblOpacity').textContent = Math.round(opacity * 100) + '%';\n        document.getElementById('lblPanelOpacity').textContent = Math.round(panelOpacity * 100) + '%';\n        document.getElementById('lblSidebarBlur').textContent = sidebarBlur + ' px';"
    )
    .replace(
      "'rOpacity', 'rBlur', 'rDim'",
      "'rOpacity', 'rPanelOpacity', 'rSidebarBlur', 'rBlur', 'rDim'"
    )
    .replace(
      'surfaceOpacity: Number(document.getElementById(\'rOpacity\').value) / 100,',
      'surfaceOpacity: Number(document.getElementById(\'rOpacity\').value) / 100,\n            panelOpacity: Number(document.getElementById(\'rPanelOpacity\').value) / 100,\n            sidebarBlur: Number(document.getElementById(\'rSidebarBlur\').value),'
    )
    .replace(
      'if (data.layout.surfaceOpacity != null) document.getElementById(\'rOpacity\').value = Math.round(data.layout.surfaceOpacity * 100);',
      'if (data.layout.surfaceOpacity != null) document.getElementById(\'rOpacity\').value = Math.round(data.layout.surfaceOpacity * 100);\n            if (data.layout.panelOpacity != null) document.getElementById(\'rPanelOpacity\').value = Math.round(data.layout.panelOpacity * 100);\n            if (data.layout.sidebarBlur != null) document.getElementById(\'rSidebarBlur\').value = data.layout.sidebarBlur;'
    );
  fs.writeFileSync(stHtmlPath, st, 'utf8');
  console.log('[OK] Обновлён: D:\\RichLauncher_Theme_Studio\\index.html');
}

console.log('\nГотово! Прозрачность и размытие боковой панели добавлены в Theme Studio и в сам RichLauncher.');