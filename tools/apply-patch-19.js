'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  if (fs.existsSync(full)) {
    fs.writeFileSync(full + '.bak_patch19', fs.readFileSync(full, 'utf8'), 'utf8');
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан/обновлён:', relPath);
}

function patchFile(relPath, transform) {
  const full = path.join(root, relPath);
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch19', src, 'utf8');
  const next = transform(src);
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

// =========================================================================
// PART 1: FREE CUSTOM CAPES (skinServer.js, skinAgent.js, skinIpc.js, skinPage.js)
// =========================================================================

// 1.1 Update skinServer.js to support capePng + capeHash in texturesPayload
patchFile('src/main/minecraft/skinServer.js', (s) => {
  let out = s.replace(
    `    textures: {
      SKIN: {
        url: \`\${baseUrl}/textures/\${profile.hash}\`,
        // Classic skins carry no metadata in Mojang's API; older game versions expect exactly that.
        ...(profile.model === 'slim' ? { metadata: { model: 'slim' } } : {}),
      },
    },`,
    `    textures: {
      ...(profile.hash ? {
        SKIN: {
          url: \`\${baseUrl}/textures/\${profile.hash}\`,
          ...(profile.model === 'slim' ? { metadata: { model: 'slim' } } : {}),
        },
      } : {}),
      ...(profile.capeHash ? {
        CAPE: {
          url: \`\${baseUrl}/textures/\${profile.capeHash}\`,
        },
      } : {}),
    },`
  );

  out = out.replace(
    `  for (const [uuid, profile] of profiles) {
    const hash = textureHash(profile.png);
    known.set(uuid, { ...profile, hash });
    textures.set(hash, profile.png);
  }`,
    `  for (const [uuid, profile] of profiles) {
    const hash = profile.png ? textureHash(profile.png) : null;
    const capeHash = profile.capePng ? textureHash(profile.capePng) : null;
    known.set(uuid, { ...profile, hash, capeHash });
    if (hash && profile.png) textures.set(hash, profile.png);
    if (capeHash && profile.capePng) textures.set(capeHash, profile.capePng);
  }`
  );
  return out;
});

// 1.2 Create capeStore.js (src/main/skins/capeStore.js)
writeFile('src/main/skins/capeStore.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { getAppPaths } = require('../core/paths');
const { normalizeUuid } = require('./skinStore');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function capePath(uuid) {
  return path.join(getAppPaths().root, 'capes', \`\${normalizeUuid(uuid)}.png\`);
}

async function loadCape(uuid) {
  try {
    const p = capePath(uuid);
    if (!fs.existsSync(p)) return null;
    const buf = await fsp.readFile(p);
    if (buf.length < 32 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
    return buf;
  } catch {
    return null;
  }
}

async function saveCape(uuid, pngBuffer) {
  if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length < 32 || !pngBuffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Файл плаща должен быть корректным PNG-изображением (64x32 или 128x64).');
  }
  if (pngBuffer.length > 512 * 1024) {
    throw new Error('Размер плаща не должен превышать 512 КБ.');
  }
  const p = capePath(uuid);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, pngBuffer);
  return true;
}

async function removeCape(uuid) {
  try {
    await fsp.unlink(capePath(uuid));
  } catch {}
  return true;
}

module.exports = { loadCape, saveCape, removeCape };
`);

// 1.3 Update skinAgent.js to load capePng alongside skin
patchFile('src/main/minecraft/skinAgent.js', (s) => {
  let out = s.replace(
    "const { loadSkin, normalizeUuid } = require('../skins/skinStore');",
    "const { loadSkin, normalizeUuid } = require('../skins/skinStore');\r\nconst { loadCape } = require('../skins/capeStore');"
  );
  out = out.replace(
    "async function startProfileServices({ session, uuid, skin, mode, onLog }) {",
    "async function startProfileServices({ session, uuid, skin, capePng, mode, onLog }) {"
  );
  out = out.replace(
    "const profiles = new Map(skin ? [[uuid, { username: session.username, model: skin.model, png: skin.png }]] : []);",
    "const profiles = new Map((skin || capePng) ? [[uuid, { username: session.username, model: skin?.model || 'classic', png: skin?.png || null, capePng: capePng || null }]] : []);"
  );
  out = out.replace(
    "const skin = uuid ? await loadSkin(uuid) : null;",
    "const skin = uuid ? await loadSkin(uuid) : null;\r\n  const capePng = uuid ? await loadCape(uuid) : null;"
  );
  out = out.replace(
    "if (uuid && (skin || mode === 'discovery')) {",
    "if (uuid && (skin || capePng || mode === 'discovery')) {"
  );
  out = out.replace(
    "startProfileServices({ session, uuid, skin, mode, onLog })",
    "startProfileServices({ session, uuid, skin, capePng, mode, onLog })"
  );
  out = out.replace(
    "if (skin) {\r\n        onLog(`Скин: подключён свой скин (${skin.model === 'slim' ? 'тонкая модель' : 'классическая модель'})`);\r\n      }",
    `if (skin) {
        onLog(\`Скин: подключён свой скин (\${skin.model === 'slim' ? 'тонкая модель' : 'классическая модель'})\`);
      }
      if (capePng) {
        onLog('Плащ: подключён свой плащ (и крылья элитр)');
      }`
  );
  return out;
});

// 1.4 Add cape IPC channels, preload methods and skinIpc handlers
patchFile('src/shared/channels.js', (s) => {
  let out = s;
  if (!out.includes('getCape')) {
    out = out.replace(
      "reset: 'skin:reset',",
      "reset: 'skin:reset',\r\n    getCape: 'skin:get-cape',\r\n    saveCape: 'skin:save-cape',\r\n    removeCape: 'skin:remove-cape',"
    );
  }
  if (!out.includes('searchModpacks')) {
    out = out.replace(
      "remove: 'mods:remove',",
      "remove: 'mods:remove',\r\n    searchModpacks: 'mods:search-modpacks',\r\n    installModpack: 'mods:install-modpack',"
    );
  }
  return out;
});

patchFile('src/preload/preload.js', (s) => {
  let out = s;
  if (!out.includes('getCape')) {
    out = out.replace(
      "reset: (accountId) => invoke(CHANNELS.skin.reset, accountId),",
      "reset: (accountId) => invoke(CHANNELS.skin.reset, accountId),\r\n    getCape: (accountId) => invoke(CHANNELS.skin.getCape, accountId),\r\n    saveCape: (accountId, pngBase64) => invoke(CHANNELS.skin.saveCape, accountId, pngBase64),\r\n    removeCape: (accountId) => invoke(CHANNELS.skin.removeCape, accountId),"
    );
  }
  if (!out.includes('searchModpacks')) {
    out = out.replace(
      "remove: (fileName) => invoke(CHANNELS.mods.remove, fileName),",
      "remove: (fileName) => invoke(CHANNELS.mods.remove, fileName),\r\n    searchModpacks: (request) => invoke(CHANNELS.mods.searchModpacks, request),\r\n    installModpack: (request) => invoke(CHANNELS.mods.installModpack, request),"
    );
  }
  return out;
});

patchFile('src/main/ipc/skinIpc.js', (s) => {
  if (s.includes('saveCape')) return s;
  let out = s.replace(
    "const { loadAccountStore } = require('../accounts/accountStore');",
    "const { loadAccountStore } = require('../accounts/accountStore');\r\nconst { normalizeUuid } = require('../skins/skinStore');\r\nconst { loadCape, saveCape, removeCape } = require('../skins/capeStore');"
  );
  out = out.replace(
    /module\.exports = \{ registerSkinHandlers \};/,
    `  handle(CHANNELS.skin.getCape, async (_event, accountId) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) return null;
    const buf = await loadCape(normalizeUuid(acc.uuid));
    return buf ? buf.toString('base64') : null;
  });

  handle(CHANNELS.skin.saveCape, async (_event, accountId, pngBase64) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Аккаунт не найден.');
    await saveCape(normalizeUuid(acc.uuid), Buffer.from(String(pngBase64 || ''), 'base64'));
    return true;
  });

  handle(CHANNELS.skin.removeCape, async (_event, accountId) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) return false;
    await removeCape(normalizeUuid(acc.uuid));
    return true;
  });
}

module.exports = { registerSkinHandlers };`
  );
  return out;
});

// 1.5 Create Cape Modal component (src/renderer/js/components/capeModal.js) and add "Плащ" button to skinPage.js
writeFile('src/renderer/js/components/capeModal.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';

const PRESET_CAPES = [
  { id: 'mint', name: 'Мятный RichLauncher', top: '#0c1f18', bottom: '#17382b', stripe: '#7de6b8', emblem: '#a8f0d0' },
  { id: 'nether', name: 'Багровый Незер', top: '#2b0909', bottom: '#4a1010', stripe: '#ff5e5e', emblem: '#ffd479' },
  { id: 'ender', name: 'Око Эндера', top: '#130824', bottom: '#231042', stripe: '#c084fc', emblem: '#f0abfc' },
  { id: 'cyber', name: 'Киберпанк Неон', top: '#071526', bottom: '#0e2847', stripe: '#38bdf8', emblem: '#7dd3fc' },
  { id: 'emerald', name: 'Изумрудный', top: '#062115', bottom: '#0d3d27', stripe: '#34d399', emblem: '#a7f3d0' },
  { id: 'gold', name: 'Золотой дракон', top: '#241a06', bottom: '#3d2c0b', stripe: '#fbbf24', emblem: '#fef08a' },
];

/** Generates a valid 64x32 Minecraft cape PNG data URL on an offscreen canvas. */
function renderPresetCapePng(preset) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  // Front & back faces of cape (10x16 at x=1,y=1 and x=12,y=1)
  const grad = ctx.createLinearGradient(0, 0, 0, 18);
  grad.addColorStop(0, preset.top);
  grad.addColorStop(1, preset.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 22, 17);
  // Border trim on front face (x=1..10, y=1..16)
  ctx.fillStyle = preset.stripe;
  ctx.fillRect(1, 1, 10, 1);
  ctx.fillRect(1, 16, 10, 1);
  ctx.fillRect(1, 1, 1, 16);
  ctx.fillRect(10, 1, 1, 16);
  // Center diamond emblem
  ctx.fillStyle = preset.emblem;
  ctx.fillRect(5, 6, 2, 1);
  ctx.fillRect(4, 7, 4, 3);
  ctx.fillRect(5, 10, 2, 1);
  return c.toDataURL('image/png');
}

export async function openCapeModal() {
  const { accounts, selectedAccountId } = store.get();
  const account = accounts.find((a) => a.id === selectedAccountId);
  if (!account || account.type !== 'offline') {
    toast('Свои бесплатные плащи доступны для офлайн-профилей.', 'info');
    return;
  }

  let currentCapeB64 = await api.skin.getCape(account.id).catch(() => null);
  const previewImg = h('img', {
    style: {
      width: '90px',
      height: '144px',
      imageRendering: 'pixelated',
      borderRadius: '10px',
      border: '1px solid var(--color-border-strong)',
      background: 'rgba(0,0,0,0.35)',
      objectFit: 'none',
      objectPosition: '-9px -9px',
    },
    alt: 'Предпросмотр плаща',
  });
  const statusText = h('div', { class: 'settings-card__desc' });

  function updatePreview() {
    if (currentCapeB64) {
      previewImg.src = \`data:image/png;base64,\${currentCapeB64}\`;
      previewImg.hidden = false;
      statusText.textContent = 'Плащ активен! Он появится у вас за спиной и на элитрах при запуске игры.';
    } else {
      previewImg.hidden = true;
      statusText.textContent = 'Плащ не выбран. Выберите готовый плащ ниже или загрузите свой PNG (64×32).';
    }
  }

  async function applyDataUrl(dataUrl, label) {
    const b64 = dataUrl.split(',')[1];
    try {
      await api.skin.saveCape(account.id, b64);
      currentCapeB64 = b64;
      updatePreview();
      toast(\`Плащ «\${label}» установлен!\`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  const fileInput = h('input', {
    type: 'file',
    accept: 'image/png',
    hidden: true,
    onchange: async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => applyDataUrl(String(reader.result || ''), f.name);
      reader.readAsDataURL(f);
    },
  });

  const presetsGrid = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' } },
    ...PRESET_CAPES.map((p) => {
      const dataUrl = renderPresetCapePng(p);
      return h(
        'button',
        {
          type: 'button',
          class: 'btn btn--secondary',
          style: { flexDirection: 'column', height: 'auto', padding: '10px', gap: '6px' },
          onclick: () => applyDataUrl(dataUrl, p.name),
        },
        h('span', {
          style: {
            width: '28px',
            height: '42px',
            borderRadius: '4px',
            background: \`linear-gradient(180deg, \${p.top}, \${p.bottom})\`,
            border: \`2px solid \${p.stripe}\`,
            display: 'block',
          },
        }),
        h('span', { style: { fontSize: '12px' } }, p.name),
      );
    }),
  );

  const content = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' } }, previewImg, statusText),
    presetsGrid,
    fileInput,
    h(
      'div',
      { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } },
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => fileInput.click() }, 'Загрузить свой PNG (64×32)'),
      h(
        'button',
        {
          class: 'btn btn--ghost btn--compact',
          type: 'button',
          onclick: async () => {
            await api.skin.removeCape(account.id);
            currentCapeB64 = null;
            updatePreview();
            toast('Плащ убран', 'info');
          },
        },
        'Убрать плащ',
      ),
    ),
  );

  updatePreview();
  openModal({ title: 'Свой плащ и крылья элитр', content, wide: true });
}
`);

patchFile('src/renderer/js/pages/skinPage.js', (s) => {
  if (s.includes('openCapeModal')) return s;
  let out = s.replace(
    "import { confirmDialog } from '../components/modal.js';",
    "import { confirmDialog } from '../components/modal.js';\r\nimport { openCapeModal } from '../components/capeModal.js';"
  );
  out = out.replace(
    "const exportButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => exportSkin() }, skinIcon('download'), 'Скачать PNG');",
    "const exportButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => exportSkin() }, skinIcon('download'), 'Скачать PNG');\r\n  const capeButton = h('button', { class: 'skin-studio__button', type: 'button', onclick: () => openCapeModal() }, 'Плащ');"
  );
  out = out.replace('exportButton,', 'exportButton, capeButton,');
  return out;
});

// =========================================================================
// PART 2: .richpack BUILD FORMAT + DOUBLE CLICK IN WINDOWS
// =========================================================================

patchFile('src/main/ipc/buildsIpc.js', (s) => {
  return s
    .replace("title: 'Экспортировать сборку в .zip',", "title: 'Экспортировать сборку в .richpack',")
    .replace("defaultPath: `${safeName}.zip`,", "defaultPath: `${safeName}.richpack`,")
    .replace("filters: [{ name: 'Сборка RichLauncher (.zip)', extensions: ['zip'] }],", "filters: [{ name: 'Сборка RichLauncher (.richpack)', extensions: ['richpack', 'zip'] }],")
    .replace("title: 'Импортировать сборку из .zip',", "title: 'Импортировать сборку (.richpack / .zip)',")
    .replace("filters: [{ name: 'Сборка RichLauncher (.zip)', extensions: ['zip'] }],", "filters: [{ name: 'Сборка RichLauncher (.richpack, .zip)', extensions: ['richpack', 'zip'] }],");
});

{
  const pkgPath = path.join(root, 'package.json');
  fs.writeFileSync(pkgPath + '.bak_patch19', fs.readFileSync(pkgPath, 'utf8'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.build = pkg.build || {};
  pkg.build.fileAssociations = [
    { ext: 'richsettings', name: 'RichLauncher Settings', description: 'Файл профиля настроек RichLauncher', icon: 'build/icon.ico' },
    { ext: 'richtheme', name: 'RichLauncher Theme', description: 'Тема оформления RichLauncher', icon: 'build/icon.ico' },
    { ext: 'richpack', name: 'RichLauncher Modpack', description: 'Сборка Minecraft для RichLauncher', icon: 'build/icon.ico' },
  ];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('[OK] Добавлено .richpack в package.json');
}

patchFile('src/main/settings/fileAssociation.js', (s) => {
  let out = s
    .replace(
      "const { importRichSettings } = require('./optionsSyncService');",
      "const { importRichSettings } = require('./optionsSyncService');\r\nconst { importBuildArchive } = require('../builds/buildArchiveService');"
    )
    .replace(
      "(lower.endsWith('.richsettings') || lower.endsWith('.richtheme'))",
      "(lower.endsWith('.richsettings') || lower.endsWith('.richtheme') || lower.endsWith('.richpack'))"
    )
    .replace(
      "['add', 'HKCU\\\\Software\\\\Classes\\\\.richtheme', '/ve', '/d', 'RichLauncher.Theme', '/f'],",
      `['add', 'HKCU\\\\Software\\\\Classes\\\\.richpack', '/ve', '/d', 'RichLauncher.Pack', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Pack', '/ve', '/d', 'Сборка Minecraft RichLauncher', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Pack\\\\DefaultIcon', '/ve', '/d', \`"\${exePath}",0\`, '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Pack\\\\shell\\\\open\\\\command', '/ve', '/d', \`"\${exePath}" "%1"\`, '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\.richtheme', '/ve', '/d', 'RichLauncher.Theme', '/f'],`
    )
    .replace(
      `if (lower.endsWith('.richtheme')) {
      return await applyRichThemeFile(filePath, win);
    }`,
      `if (lower.endsWith('.richtheme')) {
      return await applyRichThemeFile(filePath, win);
    }
    if (lower.endsWith('.richpack')) {
      const packName = path.basename(filePath, '.richpack');
      const choice = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Установить сборку', 'Отмена'],
        defaultId: 0,
        cancelId: 1,
        title: 'Импорт сборки .richpack',
        message: \`Установить сборку «\${packName}»?\`,
        detail: 'Будет создана новая изолированная сборка со всеми модами, конфигами и настройками из архива.',
      });
      if (choice.response !== 0) return false;
      const currentSettings = await settingsService.getSettings();
      const created = await importBuildArchive(currentSettings, filePath);
      if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
      await dialog.showMessageBox(win, {
        type: 'info',
        buttons: ['Отлично'],
        title: 'Сборка установлена',
        message: \`Сборка «\${created.build.name}» (\${created.build.gameVersion}) успешно установлена!\`,
      });
      return true;
    }`
    );
  return out;
});

// =========================================================================
// PART 3: MODRINTH MODPACKS CATALOG + 1-CLICK .mrpack INSTALLER
// =========================================================================

writeFile('src/main/mods/modpackService.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const AdmZip = require('adm-zip');
const { fetchJson } = require('../core/http');
const { downloadFile } = require('../core/fileDownloader');
const { createTaskReporter } = require('../core/progressReporter');
const { createLogger } = require('../core/logger');
const { createGameLayout } = require('../minecraft/gameLayout');
const buildsService = require('../builds/buildsService');

const API = 'modrinth.com';
const log = createLogger('modpacks');

async function searchModpacks({ query = '', sort = 'downloads', offset = 0 } = {}) {
  const params = new URLSearchParams({
    facets: JSON.stringify([['project_type:modpack']]),
    index: ['relevance', 'downloads', 'follows', 'newest', 'updated'].includes(sort) ? sort : 'downloads',
    offset: String(Math.max(0, Number(offset) || 0)),
    limit: '20',
  });
  if (String(query).trim()) {
    params.set('query', String(query).trim());
  }
  const data = await fetchJson(\`\${API}/search?\${params.toString()}\`);
  return {
    total: Number(data.total_hits ?? 0),
    hits: (data.hits ?? []).map((hit) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: hit.description ?? '',
      author: hit.author ?? '',
      iconUrl: hit.icon_url ?? '',
      downloads: Number(hit.downloads ?? 0),
      versions: Array.isArray(hit.versions) ? hit.versions.slice(-4) : [],
    })),
  };
}

function detectLoaderFromDependencies(deps = {}) {
  if (deps['neoforge']) return 'neoforge';
  if (deps['fabric-loader']) return 'fabric';
  if (deps['quilt-loader']) return 'quilt';
  if (deps['forge']) return 'forge';
  return 'vanilla';
}

/** Downloads the latest .mrpack of a Modrinth modpack, creates an isolated build, downloads all mods and extracts overrides. */
async function installModpack(settings, { projectId, title }) {
  const report = createTaskReporter({
    id: \`modpack:\${projectId}\`,
    title: \`Установка сборки «\${title}»\`,
  });
  const tmpZip = path.join(os.tmpdir(), \`rl-mrpack-\${projectId}-\${Date.now()}.mrpack\`);
  try {
    report({ stage: 'Поиск версии сборки…', progress: 0.05 });
    const versions = await fetchJson(\`\${API}/project/\${encodeURIComponent(projectId)}/version\`);
    const latest = Array.isArray(versions) ? versions[0] : null;
    const primaryFile = latest?.files?.find((f) => f.primary) || latest?.files?.[0];
    if (!primaryFile?.url) {
      throw new Error('Не найден установочный файл .mrpack для этой сборки.');
    }

    report({ stage: 'Скачивание .mrpack…', progress: 0.15 });
    await downloadFile(primaryFile.url, tmpZip, { expectedSha1: primaryFile.hashes?.sha1 });

    const zip = new AdmZip(tmpZip);
    const indexEntry = zip.getEntry('modrinth.index.json');
    if (!indexEntry) {
      throw new Error('Внутри .mrpack отсутствует modrinth.index.json.');
    }
    const index = JSON.parse(indexEntry.getData().toString('utf8'));
    const gameVersion = String(index.dependencies?.minecraft || '').trim();
    if (!gameVersion) {
      throw new Error('В сборке не указана версия Minecraft.');
    }
    const loader = detectLoaderFromDependencies(index.dependencies);

    // Ensure unique build name
    const existing = await buildsService.listBuilds();
    const usedNames = new Set(existing.map((b) => b.name.toLowerCase()));
    const cleanBase = String(index.name || title || 'Modpack').replace(/[<>:"/\\\\|?*]/g, '').trim().slice(0, 22) || 'Modpack';
    let finalName = cleanBase;
    let n = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = \`\${cleanBase.slice(0, 19)} \${n++}\`;
    }

    report({ stage: \`Создание сборки (\${gameVersion} \${loader})…\`, progress: 0.25 });
    const created = await buildsService.createBuild(settings, {
      name: finalName,
      gameVersion,
      loader,
    });
    const instanceDir = createGameLayout(created.settings.gameDirectory).instanceDirectory(created.build.id);

    // Download all client files declared in modrinth.index.json
    const files = (index.files || []).filter((f) => f.env?.client !== 'unsupported' && Array.isArray(f.downloads) && f.downloads[0]);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const rel = String(f.path || '').replace(/\\\\/g, '/');
      if (!rel || rel.includes('..') || path.isAbsolute(rel)) continue;
      const dest = path.join(instanceDir, rel);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      const pct = 0.25 + (0.65 * (i + 1)) / Math.max(1, files.length);
      report({ stage: \`Скачивание модов (\${i + 1}/\${files.length}): \${path.basename(rel)}\`, progress: pct });
      await downloadFile(f.downloads[0], dest, { expectedSha1: f.hashes?.sha1 }).catch((err) => {
        log.warn(\`Пропущен файл \${rel}: \${err.message}\`);
      });
    }

    // Extract overrides/ and client-overrides/
    report({ stage: 'Распаковка конфигов и overrides…', progress: 0.93 });
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const norm = entry.entryName.replace(/\\\\/g, '/');
      let relTarget = null;
      if (norm.startsWith('overrides/')) relTarget = norm.slice('overrides/'.length);
      else if (norm.startsWith('client-overrides/')) relTarget = norm.slice('client-overrides/'.length);
      if (!relTarget || relTarget.includes('..') || path.isAbsolute(relTarget)) continue;
      const dest = path.join(instanceDir, relTarget);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, entry.getData());
    }

    report({ stage: 'Готово!', progress: 1, done: true });
    log.info(\`Установлен модпак «\${finalName}» (\${files.length} файлов)\`);
    return created;
  } finally {
    await fsp.unlink(tmpZip).catch(() => {});
  }
}

module.exports = { searchModpacks, installModpack };
`);

patchFile('src/main/ipc/modsIpc.js', (s) => {
  if (s.includes('modpackService')) return s;
  let out = s.replace(
    "const modsService = require('../mods/modsService');",
    "const modsService = require('../mods/modsService');\r\nconst modpackService = require('../mods/modpackService');"
  );
  out = out.replace(
    /module\.exports = \{ registerModsHandlers \};/,
    `  handle(CHANNELS.mods.searchModpacks, (_event, request) => modpackService.searchModpacks(request ?? {}));
  handle(CHANNELS.mods.installModpack, async (_event, request) => modpackService.installModpack(await settingsService.getSettings(), request ?? {}));
}

module.exports = { registerModsHandlers };`
  );
  return out;
});

writeFile('src/renderer/js/pages/modpacksPage.js', `import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { assetUrl } from '../core/assets.js';
import { errorMessage } from '../core/format.js';
import { toast } from '../components/toast.js';
import { loadInitialData } from '../state/actions.js';

const compactNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });

export function createModpacksPage() {
  let query = '';
  let sort = 'downloads';
  let hits = [];
  let searchTimer = null;
  const installing = new Set();

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Поиск готовых сборок (например: Fabulously Optimized, Cobblemon, Better MC)…',
    oninput: () => {
      query = searchInput.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 350);
    },
  });

  const sortSelect = h(
    'select',
    {
      class: 'select',
      onchange: () => {
        sort = sortSelect.value;
        runSearch();
      },
    },
    h('option', { value: 'downloads' }, 'Больше скачиваний'),
    h('option', { value: 'relevance' }, 'По релевантности'),
    h('option', { value: 'follows' }, 'Популярные'),
    h('option', { value: 'updated' }, 'Недавно обновлённые'),
  );

  const list = h('div', { class: 'mod-list' });

  function render() {
    if (!hits.length) {
      list.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, 'Готовые сборки не найдены. Попробуйте изменить запрос.')));
      return;
    }

    list.replaceChildren(
      ...hits.map((pack) => {
        const busy = installing.has(pack.id);
        const iconImg = h('img', {
          class: 'mod-icon',
          src: pack.iconUrl || assetUrl('ui/items/crafting-table.png'),
          alt: '',
          loading: 'lazy',
        });

        return h(
          'article',
          { class: 'mod-card surface' },
          iconImg,
          h(
            'div',
            { class: 'mod-card__body' },
            h('div', { class: 'mod-card__title-row' }, h('h3', { class: 'mod-card__title' }, pack.title), h('span', { class: 'mod-card__author' }, \`от \${pack.author}\`)),
            h('p', { class: 'mod-card__desc' }, pack.description),
            h(
              'div',
              { class: 'mod-card__meta' },
              h('span', { class: 'badge badge--muted' }, \`⬇ \${compactNumber.format(pack.downloads)}\`),
              ...(pack.versions.length ? [h('span', { class: 'badge' }, pack.versions.join(', '))] : []),
            ),
          ),
          h(
            'div',
            { class: 'mod-card__actions' },
            h(
              'button',
              {
                class: 'btn btn--primary btn--compact',
                type: 'button',
                disabled: busy,
                onclick: async () => {
                  installing.add(pack.id);
                  render();
                  toast(\`Скачиваем и создаём сборку «\${pack.title}»…\`, 'info', 5000);
                  try {
                    const created = await api.mods.installModpack({ projectId: pack.id, title: pack.title });
                    await loadInitialData();
                    toast(\`Сборка «\${created.build.name}» (\${created.build.gameVersion}) установлена и выбрана!\`, 'success', 6000);
                  } catch (e) {
                    toast(errorMessage(e), 'error', 7000);
                  } finally {
                    installing.delete(pack.id);
                    render();
                  }
                },
              },
              busy ? 'Установка…' : 'Установить сборку',
            ),
          ),
        );
      })
    );
  }

  async function runSearch() {
    list.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, 'Загружаем каталог сборок Modrinth…')));
    try {
      const res = await api.mods.searchModpacks({ query, sort });
      hits = res?.hits || [];
      render();
    } catch (e) {
      list.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, errorMessage(e))));
    }
  }

  const element = h(
    'section',
    { class: 'page page--mods', 'aria-label': 'Готовые сборки Modrinth' },
    h('div', { class: 'mods-toolbar' }, searchInput, sortSelect),
    list,
  );

  return {
    element,
    onShow: () => {
      if (!hits.length) runSearch();
    },
  };
}
`);

patchFile('src/renderer/js/pages/contentPage.js', (s) => {
  if (s.includes('createModpacksPage')) return s;
  return s
    .replace("import { createModsPage } from './modsPage.js';", "import { createModsPage } from './modsPage.js';\r\nimport { createModpacksPage } from './modpacksPage.js';")
    .replace(
      "{ value: 'mods', label: 'Моды', create: createModsPage },",
      "{ value: 'mods', label: 'Моды', create: createModsPage },\r\n  { value: 'modpacks', label: 'Модпаки', create: createModpacksPage },"
    );
});

console.log('\nГотово! Установлены: бесплатные плащи, формат сборок .richpack двойным кликом и каталог готовых сборок Modrinth.');