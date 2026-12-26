'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  if (fs.existsSync(full)) {
    fs.writeFileSync(full + '.bak_patch22', fs.readFileSync(full, 'utf8'), 'utf8');
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан/обновлён:', relPath);
}

function patchFile(relPath, transform) {
  const full = path.join(root, relPath);
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch22', src, 'utf8');
  const next = transform(src);
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

// =========================================================================
// 1. MAIN PROCESS: CUSTOM RESOURCEPACK & CRAFT DATAPACK GENERATOR
// =========================================================================
writeFile('src/main/mods/studioPackService.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { nativeImage } = require('electron');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');

function dataUrlToPngBuffer(dataUrl) {
  const raw = String(dataUrl || '');
  const idx = raw.indexOf(',');
  if (idx === -1) return null;
  const buf = Buffer.from(raw.slice(idx + 1), 'base64');
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) return buf;
  return img.toPNG();
}

function getPackFormatForVersion(gameVersion) {
  const m = /^1\\.(\\d+)(?:\\.(\\d+))?/.exec(String(gameVersion || ''));
  if (!m) return 15;
  const minor = Number(m[1]);
  const patch = Number(m[2] || 0);
  if (minor >= 21) return patch >= 4 ? 46 : 34;
  if (minor === 20) return patch >= 5 ? 32 : patch >= 2 ? 18 : 15;
  if (minor === 19) return patch >= 4 ? 13 : 9;
  if (minor === 18) return 8;
  if (minor === 17) return 7;
  return 6;
}

function getDataPackFormatForVersion(gameVersion) {
  const m = /^1\\.(\\d+)(?:\\.(\\d+))?/.exec(String(gameVersion || ''));
  if (!m) return 15;
  const minor = Number(m[1]);
  const patch = Number(m[2] || 0);
  if (minor >= 21) return patch >= 4 ? 61 : 48;
  if (minor === 20) return patch >= 5 ? 41 : patch >= 2 ? 18 : 15;
  if (minor === 19) return patch >= 4 ? 12 : 10;
  return 9;
}

const TARGET_PATHS = {
  sky: [
    'assets/minecraft/optifine/sky/world0/sky0.png',
    'assets/minecraft/optifine/sky/world0/sky1.png',
    'assets/minecraft/fabricskyboxes/sky/sky0.png',
  ],
  sun: ['assets/minecraft/textures/environment/sun.png'],
  moon: ['assets/minecraft/textures/environment/moon_phases.png'],
  inventory: ['assets/minecraft/textures/gui/container/inventory.png'],
  crafting_table: ['assets/minecraft/textures/gui/container/crafting_table.png'],
  furnace: ['assets/minecraft/textures/gui/container/furnace.png'],
  anvil: ['assets/minecraft/textures/gui/container/anvil.png'],
  chest: ['assets/minecraft/textures/gui/container/generic_54.png'],
  menu_panorama: [
    'assets/minecraft/textures/gui/title/background/panorama_0.png',
    'assets/minecraft/textures/gui/title/background/panorama_1.png',
    'assets/minecraft/textures/gui/title/background/panorama_2.png',
    'assets/minecraft/textures/gui/title/background/panorama_3.png',
    'assets/minecraft/textures/gui/title/background/panorama_4.png',
    'assets/minecraft/textures/gui/title/background/panorama_5.png',
  ],
  options_bg: [
    'assets/minecraft/textures/gui/options_background.png',
    'assets/minecraft/textures/gui/menu_background.png',
    'assets/minecraft/textures/gui/inworld_menu_background.png',
    'assets/minecraft/textures/block/dirt.png',
  ],
};

async function enablePackInOptionsTxt(instanceDir, zipFileName) {
  const optPath = path.join(instanceDir, 'options.txt');
  const entry = \`file/\${zipFileName}\`;
  if (!fs.existsSync(optPath)) {
    await fsp.writeFile(optPath, \`resourcePacks:["vanilla","\${entry}"]\\r\\n\`, 'utf8');
    return;
  }
  let text = await fsp.readFile(optPath, 'utf8');
  if (text.includes(entry)) return;
  if (/^resourcePacks:\\[(.*)\\]/m.test(text)) {
    text = text.replace(/^resourcePacks:\\[(.*)\\]/m, (_m, inner) => {
      const trimmed = inner.trim();
      return trimmed ? \`resourcePacks:[\${trimmed},"\${entry}"]\` : \`resourcePacks:["vanilla","\${entry}"]\`;
    });
  } else {
    text += \`\\r\\nresourcePacks:["vanilla","\${entry}"]\\r\\n\`;
  }
  await fsp.writeFile(optPath, text, 'utf8');
}

/** Builds a custom .zip resource pack with sky, GUI containers, and menu backgrounds. */
async function buildCustomResourcePack(settings, { name, slots = {}, autoEnable = true }) {
  if (!settings?.selectedVersionId) {
    throw new Error('Сначала выберите сборку.');
  }
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  const rpDir = path.join(instanceDir, 'resourcepacks');
  await fsp.mkdir(rpDir, { recursive: true });

  const safeName = String(name || 'RichCustomPack').replace(/[<>:"/\\\\|?*]/g, '_').trim() || 'RichCustomPack';
  const zipFileName = \`\${safeName}.zip\`;
  const zipPath = path.join(rpDir, zipFileName);

  const zip = new AdmZip();
  const packFormat = getPackFormatForVersion(settings.selectedVersionId);
  const meta = {
    pack: {
      pack_format: packFormat,
      description: \`\${safeName} · Создано в RichLauncher 1.6.0\`,
    },
  };
  zip.addFile('pack.mcmeta', Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));

  let addedCount = 0;
  for (const [slotKey, dataUrl] of Object.entries(slots)) {
    if (!dataUrl || !TARGET_PATHS[slotKey]) continue;
    const pngBuf = dataUrlToPngBuffer(dataUrl);
    if (!pngBuf) continue;
    for (const targetRel of TARGET_PATHS[slotKey]) {
      zip.addFile(targetRel, pngBuf);
    }
    if (slotKey === 'sky') {
      const prop = 'source=./sky0.png\\nblend=add\\nfade=true\\n';
      zip.addFile('assets/minecraft/optifine/sky/world0/sky0.properties', Buffer.from(prop, 'utf8'));
    }
    addedCount++;
  }

  if (addedCount === 0) {
    throw new Error('Выберите хотя бы одну картинку (небо, инвентарь, меню и т.д.).');
  }

  zip.writeZip(zipPath);
  if (autoEnable) {
    await enablePackInOptionsTxt(instanceDir, zipFileName).catch(() => {});
  }
  return { zipPath, zipFileName, addedCount };
}

/** Generates a 3x3 crafting recipe datapack inside saves/<worldFolder>/datapacks. */
async function createCraftDatapack(settings, { worldFolder, recipeName, grid = [], resultItem, resultCount = 1 }) {
  if (!settings?.selectedVersionId) {
    throw new Error('Сначала выберите сборку.');
  }
  if (!worldFolder) {
    throw new Error('Выберите мир, в который нужно добавить крафт.');
  }
  const cleanResult = String(resultItem || '').trim().toLowerCase();
  if (!cleanResult) {
    throw new Error('Укажите предмет-результат крафта (например: minecraft:elytra).');
  }
  const normalizedResult = cleanResult.includes(':') ? cleanResult : \`minecraft:\${cleanResult}\`;

  const keys = {};
  const symbols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  const itemToSym = new Map();
  let symIdx = 0;
  const rows = ['   ', '   ', '   '].map((r) => r.split(''));

  for (let i = 0; i < 9; i++) {
    const rawItem = String(grid[i] || '').trim().toLowerCase();
    if (!rawItem) continue;
    const normItem = rawItem.includes(':') ? rawItem : \`minecraft:\${rawItem}\`;
    let sym = itemToSym.get(normItem);
    if (!sym) {
      sym = symbols[symIdx++];
      itemToSym.set(normItem, sym);
      keys[sym] = { item: normItem };
    }
    rows[Math.floor(i / 3)][i % 3] = sym;
  }

  if (Object.keys(keys).length === 0) {
    throw new Error('Выложите хотя бы один предмет в сетке верстака 3×3.');
  }

  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  const dpDir = path.join(instanceDir, 'saves', path.basename(worldFolder), 'datapacks');
  await fsp.mkdir(dpDir, { recursive: true });

  const safeRecipe = String(recipeName || 'custom_craft').replace(/[^a-z0-9_]/gi, '_').toLowerCase() || 'custom_craft';
  const dpFileName = \`richcraft_\${safeRecipe}.zip\`;
  const dpPath = path.join(dpDir, dpFileName);

  const dpFormat = getDataPackFormatForVersion(settings.selectedVersionId);
  const packMeta = {
    pack: {
      pack_format: dpFormat,
      description: \`Кастомный крафт (\${normalizedResult}) · RichLauncher 1.6.0\`,
    },
  };

  // Support both modern 1.20.5+ ("id", "count") and older ("item", "count") recipe schemas
  const isModern = dpFormat >= 41;
  const recipeJson = {
    type: 'minecraft:crafting_shaped',
    pattern: rows.map((r) => r.join('')),
    key: keys,
    result: isModern
      ? { id: normalizedResult, count: Math.max(1, Math.min(64, Number(resultCount) || 1)) }
      : { item: normalizedResult, count: Math.max(1, Math.min(64, Number(resultCount) || 1)) },
  };

  const zip = new AdmZip();
  zip.addFile('pack.mcmeta', Buffer.from(JSON.stringify(packMeta, null, 2), 'utf8'));
  // Write to both "recipe" (1.21+) and "recipes" (1.20.x and older) so it works on any Minecraft version
  zip.addFile(\`data/richlauncher/recipe/\${safeRecipe}.json\`, Buffer.from(JSON.stringify(recipeJson, null, 2), 'utf8'));
  zip.addFile(\`data/richlauncher/recipes/\${safeRecipe}.json\`, Buffer.from(JSON.stringify(recipeJson, null, 2), 'utf8'));
  zip.writeZip(dpPath);

  return { dpPath, dpFileName };
}

module.exports = { buildCustomResourcePack, createCraftDatapack };
`);

// 2. ADD CHANNELS, PRELOAD & IPC HANDLERS
patchFile('src/shared/channels.js', (s) => {
  if (s.includes('buildCustomResourcePack')) return s;
  return s.replace(
    "installModpack: 'mods:install-modpack',",
    "installModpack: 'mods:install-modpack',\r\n    buildCustomResourcePack: 'mods:build-custom-resourcepack',\r\n    createCraftDatapack: 'mods:create-craft-datapack',"
  );
});

patchFile('src/preload/preload.js', (s) => {
  if (s.includes('buildCustomResourcePack')) return s;
  return s.replace(
    "installModpack: (request) => invoke(CHANNELS.mods.installModpack, request),",
    "installModpack: (request) => invoke(CHANNELS.mods.installModpack, request),\r\n    buildCustomResourcePack: (request) => invoke(CHANNELS.mods.buildCustomResourcePack, request),\r\n    createCraftDatapack: (request) => invoke(CHANNELS.mods.createCraftDatapack, request),"
  );
});

patchFile('src/main/ipc/modsIpc.js', (s) => {
  if (s.includes('studioPackService')) return s;
  let out = s.replace(
    "const modpackService = require('../mods/modpackService');",
    "const modpackService = require('../mods/modpackService');\r\nconst studioPackService = require('../mods/studioPackService');"
  );
  out = out.replace(
    "handle(CHANNELS.mods.installModpack, async (_event, request) => modpackService.installModpack(await settingsService.getSettings(), request ?? {}));",
    "handle(CHANNELS.mods.installModpack, async (_event, request) => modpackService.installModpack(await settingsService.getSettings(), request ?? {}));\r\n  handle(CHANNELS.mods.buildCustomResourcePack, async (_event, request) => studioPackService.buildCustomResourcePack(await settingsService.getSettings(), request ?? {}));\r\n  handle(CHANNELS.mods.createCraftDatapack, async (_event, request) => studioPackService.createCraftDatapack(await settingsService.getSettings(), request ?? {}));"
  );
  return out;
});

// =========================================================================
// 3. PIXEL CAPE EDITOR MODAL (src/renderer/js/components/capeEditorModal.js)
// =========================================================================
writeFile('src/renderer/js/components/capeEditorModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';

const CAPE_W = 10;
const CAPE_H = 16;
const QUICK_COLORS = [
  '#0c1f18', '#7de6b8', '#ffffff', '#111827', '#ef4444', '#f59e0b',
  '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b', '#fde047',
];

export async function openCapeEditorModal({ onApplied } = {}) {
  const { accounts, selectedAccountId } = store.get();
  const acc = accounts.find((a) => a.id === selectedAccountId);
  if (!acc || acc.type !== 'offline') {
    toast('Редактор плаща доступен для офлайн-профилей.', 'info');
    return;
  }

  let tool = 'brush';
  let color = '#7de6b8';
  let drawing = false;

  // Offscreen 10x16 canvas for front face of cape
  const texCanvas = document.createElement('canvas');
  texCanvas.width = CAPE_W;
  texCanvas.height = CAPE_H;
  const texCtx = texCanvas.getContext('2d');
  texCtx.fillStyle = '#0c1f18';
  texCtx.fillRect(0, 0, CAPE_W, CAPE_H);

  // Load existing cape front face if present
  const existingB64 = await api.skin.getCape(acc.id).catch(() => null);
  if (existingB64) {
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const s = img.width >= 128 ? 2 : 1;
        texCtx.clearRect(0, 0, CAPE_W, CAPE_H);
        texCtx.drawImage(img, 1 * s, 1 * s, 10 * s, 16 * s, 0, 0, CAPE_W, CAPE_H);
        resolve();
      };
      img.onerror = resolve;
      img.src = 'data:image/png;base64,' + existingB64;
    });
  }

  // Visible magnified canvas (240x384, 24px per pixel)
  const viewCanvas = h('canvas', {
    width: 240,
    height: 384,
    style: {
      borderRadius: '12px',
      border: '1px solid var(--color-border-strong)',
      cursor: 'crosshair',
      imageRendering: 'pixelated',
      background: '#05080a',
    },
  });
  const vCtx = viewCanvas.getContext('2d');

  function buildFull64x32Base64() {
    const full = document.createElement('canvas');
    full.width = 64;
    full.height = 32;
    const fCtx = full.getContext('2d');
    // Fill base edges around cape UV
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 0, 0, 22, 17);
    // Front face (1,1) and inner back face (12,1)
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 1, 1, 10, 16);
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 12, 1, 10, 16);
    return full.toDataURL('image/png').split(',')[1];
  }

  function redraw() {
    vCtx.imageSmoothingEnabled = false;
    vCtx.clearRect(0, 0, 240, 384);
    vCtx.drawImage(texCanvas, 0, 0, CAPE_W, CAPE_H, 0, 0, 240, 384);
    // Pixel grid
    vCtx.strokeStyle = 'rgba(255,255,255,0.12)';
    vCtx.lineWidth = 1;
    for (let x = 1; x < CAPE_W; x++) {
      vCtx.beginPath(); vCtx.moveTo(x * 24, 0); vCtx.lineTo(x * 24, 384); vCtx.stroke();
    }
    for (let y = 1; y < CAPE_H; y++) {
      vCtx.beginPath(); vCtx.moveTo(0, y * 24); vCtx.lineTo(240, y * 24); vCtx.stroke();
    }
    onApplied?.(buildFull64x32Base64());
  }

  function floodFill(startX, startY, newHex) {
    const imgData = texCtx.getImageData(0, 0, CAPE_W, CAPE_H);
    const data = imgData.data;
    const idx0 = (startY * CAPE_W + startX) * 4;
    const target = [data[idx0], data[idx0 + 1], data[idx0 + 2], data[idx0 + 3]];
    const n = Number.parseInt(newHex.slice(1), 16);
    const fill = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
    if (target[0] === fill[0] && target[1] === fill[1] && target[2] === fill[2] && target[3] === fill[3]) return;
    const stack = [[startX, startY]];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= CAPE_W || y < 0 || y >= CAPE_H) continue;
      const i = (y * CAPE_W + x) * 4;
      if (data[i] !== target[0] || data[i + 1] !== target[1] || data[i + 2] !== target[2] || data[i + 3] !== target[3]) continue;
      data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; data[i + 3] = 255;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    texCtx.putImageData(imgData, 0, 0);
  }

  function applyToolAt(event) {
    const rect = viewCanvas.getBoundingClientRect();
    const px = Math.floor(((event.clientX - rect.left) / rect.width) * CAPE_W);
    const py = Math.floor(((event.clientY - rect.top) / rect.height) * CAPE_H);
    if (px < 0 || px >= CAPE_W || py < 0 || py >= CAPE_H) return;
    if (tool === 'picker') {
      const d = texCtx.getImageData(px, py, 1, 1).data;
      color = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      colorPicker.value = color;
      tool = 'brush';
      updateToolButtons();
      return;
    }
    if (tool === 'fill') {
      floodFill(px, py, color);
    } else {
      texCtx.fillStyle = color;
      texCtx.fillRect(px, py, 1, 1);
    }
    redraw();
  }

  viewCanvas.addEventListener('pointerdown', (e) => { drawing = true; applyToolAt(e); });
  viewCanvas.addEventListener('pointermove', (e) => { if (drawing && tool === 'brush') applyToolAt(e); });
  window.addEventListener('pointerup', () => { drawing = false; });

  const colorPicker = h('input', {
    type: 'color',
    value: color,
    style: { width: '42px', height: '32px', border: 'none', background: 'transparent', cursor: 'pointer' },
    oninput: () => { color = colorPicker.value; },
  });

  const toolBtns = [
    { id: 'brush', label: 'Кисть' },
    { id: 'fill', label: 'Заливка' },
    { id: 'picker', label: 'Пипетка' },
  ].map((t) =>
    h('button', {
      type: 'button',
      class: 'btn btn--secondary btn--compact',
      'data-t': t.id,
      onclick: () => { tool = t.id; updateToolButtons(); },
    }, t.label)
  );

  function updateToolButtons() {
    for (const b of toolBtns) {
      b.classList.toggle('btn--primary', b.dataset.t === tool);
      b.classList.toggle('btn--secondary', b.dataset.t !== tool);
    }
  }
  updateToolButtons();

  const swatches = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px' } },
    ...QUICK_COLORS.map((hex) =>
      h('button', {
        type: 'button',
        style: { width: '26px', height: '26px', borderRadius: '7px', background: hex, border: '1px solid rgba(255,255,255,0.2)', cursor: 'pointer' },
        onclick: () => { color = hex; colorPicker.value = hex; if (tool === 'picker') { tool = 'brush'; updateToolButtons(); } },
      })
    )
  );

  const modal = openModal({
    title: 'Редактор текстуры плаща (10×16)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'grid', gridTemplateColumns: '250px 1fr', gap: '20px', alignItems: 'start' } },
      viewCanvas,
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('p', { class: 'settings-card__desc' }, 'Рисуйте прямо на полотне плаща — изменения сразу отображаются на 3D-модели персонажа.'),
        h('div', { style: { display: 'flex', gap: '6px' } }, ...toolBtns),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, colorPicker, h('span', { style: { fontSize: '13px' } }, 'Свой цвет')),
        swatches,
        h(
          'div',
          { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
          h('button', {
            type: 'button',
            class: 'btn btn--ghost btn--compact',
            onclick: () => { texCtx.fillStyle = color; texCtx.fillRect(0, 0, CAPE_W, CAPE_H); redraw(); },
          }, 'Залить всё'),
          h('button', {
            type: 'button',
            class: 'btn btn--primary btn--compact',
            onclick: async () => {
              const b64 = buildFull64x32Base64();
              try {
                await api.skin.saveCape(acc.id, b64);
                onApplied?.(b64);
                toast('Нарисованный плащ сохранён и надет!', 'success');
                modal.close();
              } catch (e) {
                toast(errorMessage(e), 'error');
              }
            },
          }, 'Сохранить плащ'),
        ),
      ),
    ),
  });
  redraw();
}
`);

// 4. ADD "Рисовать плащ" BUTTON IN skinPage.js
patchFile('src/renderer/js/pages/skinPage.js', (s) => {
  if (s.includes('openCapeEditorModal')) return s;
  let out = "import { openCapeEditorModal } from '../components/capeEditorModal.js';\r\n" + s;
  out = out.replace(
    "const removeCapeButton = h('button',",
    "const drawCapeButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => openCapeEditorModal({ onApplied: (b64) => { viewer.setCape(b64 || null); removeCapeButton.hidden = !b64; } }) }, 'Рисовать плащ');\r\n  const removeCapeButton = h('button',"
  );
  out = out.replace(
    "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton, capeFileInput, capeButton, removeCapeButton)",
    "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton, capeFileInput, capeButton, drawCapeButton, removeCapeButton)"
  );
  return out;
});

// =========================================================================
// 5. CUSTOM RESOURCE PACK STUDIO MODAL (Sky, Inventory E, Furnace, Anvil, Menu BG)
// =========================================================================
writeFile('src/renderer/js/components/customResourcePackModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const SLOTS = [
  { key: 'sky', title: 'Небо (OptiFine / SkyBoxes)', hint: 'Картинка неба (sky0.png)' },
  { key: 'sun', title: 'Солнце (sun.png)', hint: 'Квадратная текстура солнца' },
  { key: 'moon', title: 'Луна (moon_phases.png)', hint: 'Текстура фаз луны' },
  { key: 'inventory', title: 'Меню инвентаря (E)', hint: 'GUI инвентаря игрока (256×256)' },
  { key: 'crafting_table', title: 'GUI Верстака', hint: 'Окно крафта 3×3 (256×256)' },
  { key: 'furnace', title: 'GUI Печки', hint: 'Окно плавки в печи (256×256)' },
  { key: 'anvil', title: 'GUI Наковальни', hint: 'Окно починки и зачарований (256×256)' },
  { key: 'chest', title: 'GUI Сундука', hint: 'Окно одинарного/двойного сундука' },
  { key: 'menu_panorama', title: 'Фон главного меню', hint: 'Панорама за кнопками в главном меню' },
  { key: 'options_bg', title: 'Фон настроек и паузы', hint: 'Фон в настройках и при загрузке мира' },
];

export function openCustomResourcePackModal({ onCreated } = {}) {
  const chosenSlots = {};
  const nameInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'Мой ресурспак',
    placeholder: 'Название ресурспака',
  });

  const rows = SLOTS.map((slot) => {
    const statusBadge = h('span', { class: 'badge badge--muted' }, 'Не выбрано');
    const fileInput = h('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp',
      hidden: true,
      onchange: () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          chosenSlots[slot.key] = String(reader.result || '');
          statusBadge.textContent = f.name;
          statusBadge.className = 'badge';
        };
        reader.readAsDataURL(f);
      },
    });

    return h(
      'div',
      {
        style: {
          display: 'grid',
          gridTemplateColumns: '1fr auto auto',
          alignItems: 'center',
          gap: '10px',
          padding: '8px 12px',
          borderRadius: '10px',
          background: 'rgba(0,0,0,0.24)',
          border: '1px solid var(--color-border)',
        },
      },
      h('div', null, h('strong', { style: { fontSize: '13px', display: 'block' } }, slot.title), h('span', { style: { fontSize: '11.5px', opacity: '0.7' } }, slot.hint)),
      statusBadge,
      fileInput,
      h('button', { type: 'button', class: 'btn btn--secondary btn--compact', onclick: () => fileInput.click() }, 'Выбрать фото'),
    );
  });

  const createBtn = h('button', {
    type: 'button',
    class: 'btn btn--primary',
    onclick: async () => {
      createBtn.disabled = true;
      createBtn.textContent = 'Сборка .zip…';
      try {
        const res = await api.mods.buildCustomResourcePack({
          name: nameInput.value.trim() || 'RichCustomPack',
          slots: chosenSlots,
          autoEnable: true,
        });
        toast(\`Ресурспак «\${res.zipFileName}» создан и автоматически включён в игре!\`, 'success', 6000);
        onCreated?.();
        modal.close();
      } catch (e) {
        toast(errorMessage(e), 'error', 6000);
      } finally {
        createBtn.disabled = false;
        createBtn.textContent = 'Собрать и включить ресурспак';
      }
    },
  }, 'Собрать и включить ресурспак');

  const modal = openModal({
    title: 'Конструктор своего ресурспака (Небо, GUI и меню)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '65vh', overflowY: 'auto', paddingRight: '4px' } },
      h('p', { class: 'settings-card__desc' }, 'Загрузите свои картинки для неба, солнца, меню инвентаря (E), верстака, печки, наковальни или фона главного меню — лаунчер сам соберёт готовый .zip и активирует его.'),
      nameInput,
      ...rows,
    ),
    footer: [createBtn],
  });
}
`);

// Add "Создать свой ресурспак" button on packsPage.js (when kind === 'resourcepack')
patchFile('src/renderer/js/pages/packsPage.js', (s) => {
  if (s.includes('openCustomResourcePackModal')) return s;
  let out = "import { openCustomResourcePackModal } from '../components/customResourcePackModal.js';\r\n" + s;
  out = out.replace(
    "const buildBar = h('div', { class: 'mods-build surface' });",
    "const buildBar = h('div', { class: 'mods-build surface' });\r\n  const customPackBtn = kind === 'resourcepack' ? h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => openCustomResourcePackModal({ onCreated: () => refreshInstalled() }) }, 'Создать свой ресурспак') : null;"
  );
  out = out.replace(
    "h('div', { class: 'toolbar' }, h('div', { class: 'input-with-icon toolbar__search' }, icon('search'), searchInput), sortSelect, anyVersionToggle),",
    "h('div', { class: 'toolbar' }, h('div', { class: 'input-with-icon toolbar__search' }, icon('search'), searchInput), sortSelect, anyVersionToggle, ...(customPackBtn ? [customPackBtn] : [])),"
  );
  return out;
});

// =========================================================================
// 6. VISUAL 3x3 CRAFTING DATAPACK EDITOR MODAL (src/renderer/js/components/craftEditorModal.js)
// =========================================================================
writeFile('src/renderer/js/components/craftEditorModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const POPULAR_ITEMS = [
  { id: '', label: '— Пусто —' },
  { id: 'minecraft:diamond', label: 'Алмаз (diamond)' },
  { id: 'minecraft:emerald', label: 'Изумруд (emerald)' },
  { id: 'minecraft:netherite_ingot', label: 'Незеритовый слиток' },
  { id: 'minecraft:gold_ingot', label: 'Золотой слиток' },
  { id: 'minecraft:iron_ingot', label: 'Железный слиток' },
  { id: 'minecraft:stick', label: 'Палка (stick)' },
  { id: 'minecraft:oak_planks', label: 'Дубовые доски' },
  { id: 'minecraft:cobblestone', label: 'Булыжник' },
  { id: 'minecraft:obsidian', label: 'Обсидиан' },
  { id: 'minecraft:ender_pearl', label: 'Жемчуг Эндера' },
  { id: 'minecraft:blaze_rod', label: 'Огненный стержень' },
  { id: 'minecraft:feather', label: 'Перо (feather)' },
  { id: 'minecraft:leather', label: 'Кожа (leather)' },
  { id: 'minecraft:string', label: 'Нить (string)' },
  { id: 'minecraft:apple', label: 'Яблоко (apple)' },
  { id: 'minecraft:nether_star', label: 'Звезда Незера' },
  { id: 'minecraft:elytra', label: 'Элитры (elytra)' },
  { id: 'minecraft:totem_of_undying', label: 'Тотем бессмертия' },
  { id: 'minecraft:enchanted_golden_apple', label: 'Зачарованное золотое яблоко' },
  { id: 'minecraft:trident', label: 'Трезубец (trident)' },
  { id: 'minecraft:saddle', label: 'Седло (saddle)' },
];

export function openCraftEditorModal({ worlds = [] } = {}) {
  if (!worlds.length) {
    toast('В текущей сборке нет миров. Сначала создайте мир в Minecraft!', 'info', 5000);
    return;
  }

  const gridValues = Array(9).fill('');
  let selectedSlot = 0;

  const worldSelect = h(
    'select',
    { class: 'input input--select' },
    worlds.map((w) => h('option', { value: w.folderName }, \`Мир: \${w.name || w.folderName}\`)),
  );

  const recipeNameInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'super_craft',
    placeholder: 'Имя рецепта (латиницей, например: my_elytra)',
  });

  const itemInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'ID предмета в выбранной ячейке (например: minecraft:diamond)',
    oninput: () => {
      gridValues[selectedSlot] = itemInput.value.trim();
      updateGridVisuals();
    },
  });

  const quickSelect = h(
    'select',
    {
      class: 'input input--select',
      onchange: () => {
        gridValues[selectedSlot] = quickSelect.value;
        itemInput.value = quickSelect.value;
        updateGridVisuals();
      },
    },
    POPULAR_ITEMS.map((it) => h('option', { value: it.id }, it.label)),
  );

  const resultInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'minecraft:elytra',
    placeholder: 'Результат крафта (например: minecraft:elytra)',
  });

  const countInput = h('input', {
    class: 'input',
    type: 'number',
    min: '1',
    max: '64',
    value: '1',
    style: { width: '80px' },
  });

  const slotButtons = Array.from({ length: 9 }, (_, idx) =>
    h('button', {
      type: 'button',
      style: {
        width: '68px',
        height: '68px',
        borderRadius: '10px',
        border: '1px solid var(--color-border-strong)',
        background: 'rgba(0,0,0,0.35)',
        color: 'var(--color-text)',
        fontSize: '10.5px',
        padding: '4px',
        wordBreak: 'break-word',
        cursor: 'pointer',
      },
      onclick: () => {
        selectedSlot = idx;
        itemInput.value = gridValues[idx];
        quickSelect.value = POPULAR_ITEMS.some((p) => p.id === gridValues[idx]) ? gridValues[idx] : '';
        updateGridVisuals();
      },
    })
  );

  function updateGridVisuals() {
    slotButtons.forEach((btn, i) => {
      const val = gridValues[i].replace(/^minecraft:/, '');
      btn.textContent = val || \`#\${i + 1}\`;
      btn.style.borderColor = i === selectedSlot ? 'var(--color-accent-strong)' : 'var(--color-border)';
      btn.style.background = i === selectedSlot ? 'rgba(125,230,184,0.16)' : val ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.32)';
    });
  }
  updateGridVisuals();

  const gridBox = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 68px)', gap: '6px' } },
    ...slotButtons,
  );

  const saveBtn = h('button', {
    type: 'button',
    class: 'btn btn--primary',
    onclick: async () => {
      saveBtn.disabled = true;
      try {
        const res = await api.mods.createCraftDatapack({
          worldFolder: worldSelect.value,
          recipeName: recipeNameInput.value,
          grid: gridValues,
          resultItem: resultInput.value,
          resultCount: Number(countInput.value) || 1,
        });
        toast(\`Датапак «\${res.dpFileName}» добавлен в мир! В игре выполните /reload.\`, 'success', 6500);
        modal.close();
      } catch (e) {
        toast(errorMessage(e), 'error', 6000);
      } finally {
        saveBtn.disabled = false;
      }
    },
  }, 'Создать датапак в мир');

  const modal = openModal({
    title: 'Визуальный редактор крафтов (Верстак 3×3)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p', { class: 'settings-card__desc' }, 'Нажмите на ячейку верстака 3×3, выберите предмет и укажите результат — датапак сразу сохранится в выбранный мир.'),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } }, worldSelect, recipeNameInput),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' } },
        gridBox,
        h('div', { style: { fontSize: '24px', opacity: '0.7' } }, '➔'),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '8px', flex: '1', minWidth: '210px' } },
          h('strong', { style: { fontSize: '12.5px' } }, 'Результат крафта и количество:'),
          h('div', { style: { display: 'flex', gap: '8px' } }, resultInput, countInput),
          h('strong', { style: { fontSize: '12.5px', marginTop: '4px' } }, 'Предмет для выбранной ячейки:'),
          quickSelect,
          itemInput,
        ),
      ),
    ),
    footer: [saveBtn],
  });
}
`);

// Add "Конструктор крафтов" button to worldsPage.js
patchFile('src/renderer/js/pages/worldsPage.js', (s) => {
  if (s.includes('openCraftEditorModal')) return s;
  let out = "import { openCraftEditorModal } from '../components/craftEditorModal.js';\r\n" + s;
  out = out.replace(
    "const importButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: importWorld }, icon('download'), 'Добавить мир из .zip');",
    "const craftButton = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => openCraftEditorModal({ worlds }) }, 'Конструктор крафтов');\r\n  const importButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: importWorld }, icon('download'), 'Добавить мир из .zip');"
  );
  out = out.replace(
    '      importButton,\r\n    ),',
    "      h('div', { style: { display: 'flex', gap: '8px' } }, craftButton, importButton),\r\n    ),"
  );
  return out;
});

console.log('\nГотово! Установлены: Редактор текстуры плаща 10×16, Конструктор ресурспаков (Небо/GUI/Меню) и Визуальный конструктор крафтов 3×3!');