'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { nativeImage } = require('electron');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');

function extractMcVersion(versionId) {
  const s = String(versionId || '');
  const m = /(?:^|[-_ ])(1\.\d+(?:\.\d+)?)/.exec(s);
  return m ? m[1] : '1.20.1';
}

function getPackFormatForVersion(versionId) {
  const mc = extractMcVersion(versionId);
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(mc);
  if (!m) return 15;
  const minor = Number(m[1]);
  const patch = Number(m[2] || 0);
  if (minor >= 21) return patch >= 5 ? 55 : patch >= 4 ? 46 : 34;
  if (minor === 20) return patch >= 5 ? 32 : patch >= 2 ? 18 : 15;
  if (minor === 19) return patch >= 4 ? 13 : 9;
  if (minor === 18) return 8;
  if (minor === 17) return 7;
  return 6;
}

function getDataPackFormatForVersion(versionId) {
  const mc = extractMcVersion(versionId);
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(mc);
  if (!m) return 15;
  const minor = Number(m[1]);
  const patch = Number(m[2] || 0);
  if (minor >= 21) return patch >= 5 ? 71 : patch >= 4 ? 61 : 48;
  if (minor === 20) return patch >= 5 ? 41 : patch >= 2 ? 18 : 15;
  if (minor === 19) return patch >= 4 ? 12 : 10;
  return 9;
}

function translitSafe(str) {
  const map = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y',
    к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
    х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  return (
    String(str || '')
      .toLowerCase()
      .split('')
      .map((ch) => (map[ch] !== undefined ? map[ch] : ch))
      .join('')
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'rich_custom_pack'
  );
}

function prepareSlotPng(dataUrl, slotKey) {
  const raw = String(dataUrl || '');
  const idx = raw.indexOf(',');
  if (idx === -1) return null;
  const buf = Buffer.from(raw.slice(idx + 1), 'base64');
  let img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) return buf;

  if (slotKey === 'menu_panorama') {
    img = img.resize({ width: 1024, height: 1024, quality: 'good' });
  } else if (slotKey === 'sky') {
    img = img.resize({ width: 1024, height: 512, quality: 'good' });
  } else if (slotKey === 'sun' || slotKey === 'moon') {
    const size = slotKey === 'moon' ? 256 : 128;
    img = img.resize({ width: size, height: size, quality: 'good' });
  } else if (['inventory', 'crafting_table', 'furnace', 'anvil', 'chest'].includes(slotKey)) {
    img = img.resize({ width: 256, height: 256, quality: 'good' });
  } else if (slotKey === 'options_bg') {
    img = img.resize({ width: 256, height: 256, quality: 'good' });
  }

  return img.toPNG();
}

// 1x1 transparent PNG to remove white haze over custom main menu panorama
const TRANSPARENT_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const TARGET_PATHS = {
  sky: [
    'assets/minecraft/optifine/sky/world0/sky0.png',
    'assets/minecraft/mcpatcher/sky/world0/sky0.png',
    'assets/fabricskyboxes/sky/sky0.png',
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
    'assets/minecraft/textures/gui/footer_separator.png',
    'assets/minecraft/textures/block/dirt.png',
  ],
};

async function enablePackInOptionsTxt(instanceDir, zipFileName) {
  const optPath = path.join(instanceDir, 'options.txt');
  const entry = `file/${zipFileName}`;
  if (!fs.existsSync(optPath)) {
    await fsp.writeFile(optPath, `resourcePacks:["vanilla","${entry}"]\r\n`, 'utf8');
    return;
  }
  let text = await fsp.readFile(optPath, 'utf8');
  if (text.includes(entry)) return;
  if (/^resourcePacks:\[(.*)\]/m.test(text)) {
    text = text.replace(/^resourcePacks:\[(.*)\]/m, (_m, inner) => {
      const trimmed = inner.trim();
      return trimmed ? `resourcePacks:[${trimmed},"${entry}"]` : `resourcePacks:["vanilla","${entry}"]`;
    });
  } else {
    text += `\r\nresourcePacks:["vanilla","${entry}"]\r\n`;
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

  const displayTitle = String(name || 'Мой ресурспак').trim() || 'Мой ресурспак';
  const safeFileBase = translitSafe(displayTitle);
  const zipFileName = `${safeFileBase}.zip`;
  const zipPath = path.join(rpDir, zipFileName);

  const zip = new AdmZip();
  const packFormat = getPackFormatForVersion(settings.selectedVersionId);
  const meta = {
    pack: {
      pack_format: packFormat,
      supported_formats: { min_inclusive: 6, max_inclusive: 64 },
      description: `${displayTitle} · RichLauncher 1.6.0`,
    },
  };
  zip.addFile('pack.mcmeta', Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));

  let addedCount = 0;
  for (const [slotKey, dataUrl] of Object.entries(slots)) {
    if (!dataUrl || !TARGET_PATHS[slotKey]) continue;
    const pngBuf = prepareSlotPng(dataUrl, slotKey);
    if (!pngBuf) continue;

    for (const targetRel of TARGET_PATHS[slotKey]) {
      zip.addFile(targetRel, pngBuf);
    }

    if (slotKey === 'menu_panorama') {
      zip.addFile('assets/minecraft/textures/gui/title/background/panorama_overlay.png', TRANSPARENT_1X1_PNG);
    }

    if (slotKey === 'sky') {
      const prop = [
        'source=./sky0.png',
        'blend=replace',
        'fade=true',
        'startFadeIn=0:00',
        'endFadeIn=0:01',
        'startFadeOut=23:58',
        'endFadeOut=23:59',
      ].join('\n') + '\n';
      zip.addFile('assets/minecraft/optifine/sky/world0/sky0.properties', Buffer.from(prop, 'utf8'));
      zip.addFile('assets/minecraft/mcpatcher/sky/world0/sky0.properties', Buffer.from(prop, 'utf8'));

      const fsbJson = {
        schemaVersion: 2,
        type: 'single-sprite-square-textured',
        textures: { sky: 'fabricskyboxes:sky/sky0.png' },
        properties: { fade: { alwaysOn: true } },
        conditions: { worlds: ['minecraft:overworld'] },
      };
      zip.addFile('assets/fabricskyboxes/sky/sky0.json', Buffer.from(JSON.stringify(fsbJson, null, 2), 'utf8'));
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
  const normalizedResult = cleanResult.includes(':') ? cleanResult : `minecraft:${cleanResult}`;

  const keys = {};
  const symbols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  const itemToSym = new Map();
  let symIdx = 0;
  const rows = ['   ', '   ', '   '].map((r) => r.split(''));

  for (let i = 0; i < 9; i++) {
    const rawItem = String(grid[i] || '').trim().toLowerCase();
    if (!rawItem) continue;
    const normItem = rawItem.includes(':') ? rawItem : `minecraft:${rawItem}`;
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
  const dpFileName = `richcraft_${safeRecipe}.zip`;
  const dpPath = path.join(dpDir, dpFileName);
  const dpFormat = getDataPackFormatForVersion(settings.selectedVersionId);

  const packMeta = {
    pack: {
      pack_format: dpFormat,
      supported_formats: { min_inclusive: 6, max_inclusive: 80 },
      description: `Кастомный крафт (${normalizedResult}) · RichLauncher 1.6.0`,
    },
  };

  const isModern = dpFormat >= 41;
  const count = Math.max(1, Math.min(64, Number(resultCount) || 1));
  const recipeJson = {
    type: 'minecraft:crafting_shaped',
    pattern: rows.map((r) => r.join('')),
    key: keys,
    result: isModern ? { id: normalizedResult, count } : { item: normalizedResult, count },
  };

  const zip = new AdmZip();
  zip.addFile('pack.mcmeta', Buffer.from(JSON.stringify(packMeta, null, 2), 'utf8'));
  zip.addFile(`data/richlauncher/recipe/${safeRecipe}.json`, Buffer.from(JSON.stringify(recipeJson, null, 2), 'utf8'));
  zip.addFile(`data/richlauncher/recipes/${safeRecipe}.json`, Buffer.from(JSON.stringify(recipeJson, null, 2), 'utf8'));
  zip.writeZip(dpPath);
  return { dpPath, dpFileName };
}

module.exports = { buildCustomResourcePack, createCraftDatapack };