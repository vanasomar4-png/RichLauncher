'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function backupAndWrite(relPath, transform) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error('Файл не найден перед изменением: ' + full);
  }
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch9', src, 'utf8');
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

// 1. CHANNELS
backupAndWrite('src/shared/channels.js', (src) => {
  return src
    .replace(
      "select: 'builds:select',\n  }),",
      "select: 'builds:select',\n    exportBuild: 'builds:export',\n    importBuild: 'builds:import',\n  }),"
    )
    .replace(
      "removeWorld: 'content:remove-world',\n  }),",
      "removeWorld: 'content:remove-world',\n    screenshots: 'content:screenshots',\n    removeScreenshot: 'content:remove-screenshot',\n    exportScreenshot: 'content:export-screenshot',\n  }),"
    );
});

// 2. PRELOAD
backupAndWrite('src/preload/preload.js', (src) => {
  return src
    .replace(
      "select: (id) => invoke(CHANNELS.builds.select, id),\n  },",
      "select: (id) => invoke(CHANNELS.builds.select, id),\n    exportBuild: (id) => invoke(CHANNELS.builds.exportBuild, id),\n    importBuild: () => invoke(CHANNELS.builds.importBuild),\n  },"
    )
    .replace(
      "removeWorld: (folderName) => invoke(CHANNELS.content.removeWorld, folderName),\n  },",
      "removeWorld: (folderName) => invoke(CHANNELS.content.removeWorld, folderName),\n    screenshots: () => invoke(CHANNELS.content.screenshots),\n    removeScreenshot: (fileName) => invoke(CHANNELS.content.removeScreenshot, fileName),\n    exportScreenshot: (fileName) => invoke(CHANNELS.content.exportScreenshot, fileName),\n  },"
    );
});

// 3. BUILD ARCHIVE SERVICE
writeNew('src/main/builds/buildArchiveService.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { createGameLayout } = require('../minecraft/gameLayout');
const buildsService = require('./buildsService');

const INCLUDE_DIRS = ['mods', 'config', 'resourcepacks', 'shaderpacks'];
const INCLUDE_FILES = ['options.txt', 'servers.dat'];
const MANIFEST_NAME = 'richlauncher-build.json';

async function exportBuildArchive(settings, buildId, targetZipPath) {
  const builds = await buildsService.listBuilds();
  const build = builds.find((b) => b.id === buildId);
  if (!build) {
    throw new Error('Сборка не найдена.');
  }

  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(build.id);
  const zip = new AdmZip();

  const manifest = {
    format: 'richlauncher-build-v1',
    name: build.name,
    gameVersion: build.gameVersion,
    loader: build.loader || 'vanilla',
    versionId: build.versionId,
    exportedAt: new Date().toISOString(),
  };
  zip.addFile(MANIFEST_NAME, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

  for (const dirName of INCLUDE_DIRS) {
    const fullDir = path.join(instanceDir, dirName);
    if (fs.existsSync(fullDir)) {
      zip.addLocalFolder(fullDir, dirName);
    }
  }

  for (const fileName of INCLUDE_FILES) {
    const fullFile = path.join(instanceDir, fileName);
    if (fs.existsSync(fullFile)) {
      zip.addLocalFile(fullFile);
    }
  }

  await fsp.mkdir(path.dirname(targetZipPath), { recursive: true });
  zip.writeZip(targetZipPath);
  return { filePath: targetZipPath, buildName: build.name };
}

async function importBuildArchive(settings, sourceZipPath) {
  const zip = new AdmZip(sourceZipPath);
  const manifestEntry = zip.getEntry(MANIFEST_NAME);
  if (!manifestEntry) {
    throw new Error('В архиве не найден файл richlauncher-build.json. Это не архив сборки RichLauncher.');
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
  } catch {
    throw new Error('Файл richlauncher-build.json внутри архива повреждён.');
  }

  const gameVersion = String(manifest.gameVersion || '').trim();
  const loader = String(manifest.loader || 'vanilla').trim().toLowerCase();
  if (!gameVersion) {
    throw new Error('В манифесте сборки не указана версия Minecraft.');
  }

  const existing = await buildsService.listBuilds();
  const existingNames = new Set(existing.map((b) => b.name.toLowerCase()));
  let baseName = String(manifest.name || path.basename(sourceZipPath, path.extname(sourceZipPath)))
    .replace(/[<>:"/\\\\|?*\\u0000-\\u001f]/g, '')
    .trim()
    .slice(0, 20) || 'Сборка';

  let finalName = baseName;
  let counter = 2;
  while (existingNames.has(finalName.toLowerCase())) {
    finalName = \`\${baseName.slice(0, 19)} \${counter++}\`;
  }

  const created = await buildsService.createBuild(settings, {
    name: finalName,
    gameVersion,
    loader,
  });

  const instanceDir = createGameLayout(created.settings.gameDirectory).instanceDirectory(created.build.id);

  for (const entry of zip.getEntries()) {
    if (entry.isDirectory || entry.entryName === MANIFEST_NAME) continue;
    const normalized = entry.entryName.replace(/\\\\/g, '/');
    if (normalized.includes('..') || path.isAbsolute(normalized)) continue;

    const topFolder = normalized.split('/')[0];
    if (!INCLUDE_DIRS.includes(topFolder) && !INCLUDE_FILES.includes(normalized)) continue;

    const destPath = path.join(instanceDir, normalized);
    await fsp.mkdir(path.dirname(destPath), { recursive: true });
    await fsp.writeFile(destPath, entry.getData());
  }

  return created;
}

module.exports = { exportBuildArchive, importBuildArchive };
`);

// 4. SCREENSHOTS SERVICE
writeNew('src/main/content/screenshotsService.js', `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { nativeImage } = require('electron');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

async function getScreenshotsDir(settings) {
  if (!settings?.selectedVersionId) return null;
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  return path.join(instanceDir, 'screenshots');
}

function assertSafeFileName(fileName) {
  if (typeof fileName !== 'string' || !fileName || fileName.includes('/') || fileName.includes('\\\\') || fileName.includes('..')) {
    throw new Error('Некорректное имя файла скриншота.');
  }
}

async function listScreenshots(settings) {
  const dir = await getScreenshotsDir(settings);
  if (!dir || !fs.existsSync(dir)) {
    return { directory: dir, items: [] };
  }

  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const items = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!IMAGE_EXT.has(ext)) continue;

    const fullPath = path.join(dir, entry.name);
    try {
      const stat = await fsp.stat(fullPath);
      const img = nativeImage.createFromPath(fullPath);
      const size = img.getSize();
      const thumb = img.isEmpty() ? null : img.resize({ width: 420 }).toDataURL();
      items.push({
        fileName: entry.name,
        fullPath,
        sizeBytes: stat.size,
        createdAt: stat.mtimeMs,
        width: size.width,
        height: size.height,
        previewDataUrl: thumb,
      });
    } catch {}
  }

  items.sort((a, b) => b.createdAt - a.createdAt);
  return { directory: dir, items };
}

async function removeScreenshot(settings, fileName) {
  assertSafeFileName(fileName);
  const dir = await getScreenshotsDir(settings);
  if (!dir) throw new Error('Сборка не выбрана.');
  await fsp.rm(path.join(dir, fileName), { force: true });
  return true;
}

async function exportScreenshot(settings, fileName, targetPath) {
  assertSafeFileName(fileName);
  const dir = await getScreenshotsDir(settings);
  if (!dir) throw new Error('Сборка не выбрана.');
  await fsp.copyFile(path.join(dir, fileName), targetPath);
  return { filePath: targetPath };
}

module.exports = { listScreenshots, removeScreenshot, exportScreenshot };
`);

// 5. BUILDS IPC
backupAndWrite('src/main/ipc/buildsIpc.js', (src) => {
  return src
    .replace(
      "const { CHANNELS } = require('../../shared/channels');",
      "const { BrowserWindow, dialog } = require('electron');\nconst { CHANNELS } = require('../../shared/channels');\nconst { exportBuildArchive, importBuildArchive } = require('../builds/buildArchiveService');"
    )
    .replace(
      "handle(CHANNELS.builds.select, (_event, id) => buildsService.selectBuild(id));",
      `handle(CHANNELS.builds.select, (_event, id) => buildsService.selectBuild(id));

  handle(CHANNELS.builds.exportBuild, async (event, id) => {
    const builds = await buildsService.listBuilds();
    const target = builds.find((b) => b.id === id);
    const safeName = (target?.name || 'RichLauncher-Build').replace(/[<>:"/\\\\|?*]/g, '_');
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Экспортировать сборку в .zip',
      defaultPath: \`\${safeName}.zip\`,
      filters: [{ name: 'Сборка RichLauncher (.zip)', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return exportBuildArchive(await settingsService.getSettings(), id, result.filePath);
  });

  handle(CHANNELS.builds.importBuild, async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Импортировать сборку из .zip',
      properties: ['openFile'],
      filters: [{ name: 'Сборка RichLauncher (.zip)', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return importBuildArchive(await settingsService.getSettings(), result.filePaths[0]);
  });`
    );
});

// 6. CONTENT IPC
backupAndWrite('src/main/ipc/contentIpc.js', (src) => {
  return src
    .replace(
      "const { ensureBackupsDirectory } = require('../builds/worldBackup');",
      "const { ensureBackupsDirectory } = require('../builds/worldBackup');\nconst screenshotsService = require('../content/screenshotsService');"
    )
    .replace(
      "handle(CHANNELS.appearance.pickBackground,",
      `handle(CHANNELS.content.screenshots, async () => screenshotsService.listScreenshots(await settingsService.getSettings()));
  handle(CHANNELS.content.removeScreenshot, async (_event, fileName) => screenshotsService.removeScreenshot(await settingsService.getSettings(), fileName));
  handle(CHANNELS.content.exportScreenshot, async (event, fileName) => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Сохранить скриншот',
      defaultPath: String(fileName),
      filters: [{ name: 'Изображение PNG (.png)', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return screenshotsService.exportScreenshot(await settingsService.getSettings(), fileName, result.filePath);
  });
  handle(CHANNELS.appearance.pickBackground,`
    );
});

// 7. CUSTOM BUILDS PAGE (EXPORT / IMPORT UI)
backupAndWrite('src/renderer/js/pages/customBuildsPage.js', (src) => {
  let out = src.replace(
    "const createButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => toggleForm(true) }, icon('download'), 'Создать сборку');",
    "const importButton = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: importBuild }, icon('download'), 'Импорт .zip');\n  const createButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => toggleForm(true) }, icon('download'), 'Создать сборку');"
  );
  out = out.replace(
    "h('div', { class: 'settings-row' }, counter, createButton),",
    "h('div', { class: 'settings-row' }, counter, importButton, createButton),"
  );
  out = out.replace(
    "function openFolder(build) {",
    `async function exportBuild(build) {
    try {
      toast('Упаковываю сборку в архив…', 'info', 3000);
      const res = await api.builds.exportBuild(build.id);
      if (res) {
        toast(\`Сборка сохранена: \${res.filePath}\`, 'success', 6000);
      }
    } catch (error) {
      toast(errorMessage(error), 'error', 7000);
    }
  }
  async function importBuild() {
    if (creating) return;
    creating = true;
    importButton.disabled = true;
    createButton.disabled = true;
    try {
      toast('Импортирую сборку и устанавливаю ядро…', 'info', 5000);
      const res = await api.builds.importBuild();
      if (res) {
        await applySettings(res.settings);
        toast(\`Сборка «\${res.build.name}» импортирована и выбрана!\`, 'success', 6000);
      }
    } catch (error) {
      toast(errorMessage(error), 'error', 8000);
    } finally {
      creating = false;
      importButton.disabled = false;
      createButton.disabled = false;
      render();
    }
  }
  function openFolder(build) {`
  );
  out = out.replace(
    "h('button', { class: 'icon-button', type: 'button', title: 'Открыть папку сборки',",
    "h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Поделиться сборкой (.zip)', onclick: () => exportBuild(build) }, 'Экспорт .zip'),\n            h('button', { class: 'icon-button', type: 'button', title: 'Открыть папку сборки',"
  );
  return out;
});

// 8. SCREENSHOTS PAGE UI
writeNew('src/renderer/js/pages/screenshotsPage.js', `import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { errorMessage, versionTitle } from '../core/format.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/modal.js';
import { formatSize } from '../components/projectIcon.js';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function createScreenshotsPage() {
  let context = null;
  let directory = null;
  let items = [];
  let status = 'idle';

  const buildBar = h('div', { class: 'mods-build surface' });
  const grid = h('div', {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
      gap: '14px',
    },
  });
  const refreshBtn = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: refresh }, 'Обновить');

  const element = h(
    'section',
    { class: 'content-view', 'aria-label': 'Скриншоты' },
    h(
      'header',
      { class: 'page-header' },
      h(
        'div',
        null,
        h('h2', { class: 'page-title page-title--small' }, 'Скриншоты'),
        h('p', { class: 'page-subtitle' }, 'Снимки экрана из выбранной сборки (клавиша F2 в игре). Нажмите на картинку для просмотра.'),
      ),
      refreshBtn,
    ),
    buildBar,
    grid,
  );

  function openLightbox(shot) {
    const overlay = h(
      'div',
      {
        style: {
          position: 'fixed',
          inset: '0',
          zIndex: '9999',
          background: 'rgba(8, 12, 16, 0.88)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          gap: '14px',
        },
        onclick: (e) => {
          if (e.target === overlay) overlay.remove();
        },
      },
      h('img', {
        src: shot.previewDataUrl,
        alt: shot.fileName,
        style: {
          maxWidth: '90vw',
          maxHeight: '78vh',
          borderRadius: '14px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        },
      }),
      h(
        'div',
        { class: 'settings-row' },
        h('span', { class: 'badge badge--muted' }, \`\${shot.fileName} (\${shot.width}×\${shot.height})\`),
        h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => exportShot(shot) }, 'Сохранить как…'),
        h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => overlay.remove() }, 'Закрыть'),
      ),
    );
    document.body.append(overlay);
  }

  function renderBuildBar() {
    if (!context?.versionId) {
      buildBar.replaceChildren(
        h('div', { class: 'mods-build__info' }, h('span', { class: 'mods-build__label' }, 'Сборка'), h('strong', null, 'не выбрана')),
      );
      return;
    }
    buildBar.replaceChildren(
      h(
        'div',
        { class: 'mods-build__info' },
        h('span', { class: 'mods-build__label' }, 'Сборка'),
        h('strong', null, versionTitle(context.versionId, { loader: context.detectedLoader, gameVersion: context.gameVersion })),
        h('span', { class: 'badge badge--muted' }, \`Всего: \${items.length}\`),
      ),
      h(
        'div',
        { class: 'mods-build__controls' },
        h(
          'button',
          {
            class: 'btn btn--secondary btn--compact',
            type: 'button',
            onclick: () => directory && api.app.openFolder(directory).catch((e) => toast(errorMessage(e), 'error')),
          },
          icon('folder'),
          'Папка screenshots',
        ),
      ),
    );
  }

  function renderGrid() {
    if (!context?.versionId) {
      grid.replaceChildren(h('div', { class: 'empty-state' }, icon('cube'), h('p', null, 'Выберите сборку, чтобы увидеть её скриншоты.')));
      return;
    }
    if (status === 'loading' && items.length === 0) {
      grid.replaceChildren(...Array.from({ length: 4 }, () => h('div', { class: 'skeleton', style: { height: '190px' } })));
      return;
    }
    if (items.length === 0) {
      grid.replaceChildren(h('div', { class: 'empty-state' }, icon('cube'), h('p', null, 'Скриншотов пока нет. Нажмите F2 во время игры в Minecraft, и они появятся здесь.')));
      return;
    }
    grid.replaceChildren(
      ...items.map((shot) =>
        h(
          'article',
          { class: 'surface', style: { padding: '10px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('img', {
            src: shot.previewDataUrl,
            alt: shot.fileName,
            style: { width: '100%', height: '135px', objectFit: 'cover', borderRadius: '10px', cursor: 'pointer' },
            onclick: () => openLightbox(shot),
          }),
          h('div', { style: { fontSize: '13px', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, shot.fileName),
          h('div', { style: { fontSize: '12px', opacity: '0.75' } }, \`\${shot.width}×\${shot.height} · \${formatSize(shot.sizeBytes)} · \${dateFormat.format(new Date(shot.createdAt))}\`),
          h(
            'div',
            { class: 'settings-row', style: { marginTop: 'auto', justifyContent: 'space-between' } },
            h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => exportShot(shot) }, 'Сохранить'),
            h('button', { class: 'icon-button', type: 'button', title: 'Удалить', onclick: () => removeShot(shot) }, icon('close')),
          ),
        ),
      ),
    );
  }

  async function exportShot(shot) {
    try {
      const res = await api.content.exportScreenshot(shot.fileName);
      if (res) toast(\`Скриншот сохранён: \${res.filePath}\`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function removeShot(shot) {
    const ok = await confirmDialog({
      title: 'Удалить скриншот?',
      message: \`Файл \${shot.fileName} будет удалён безвозвратно.\`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.content.removeScreenshot(shot.fileName);
      toast('Скриншот удалён', 'success');
      await refresh();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function refresh() {
    status = 'loading';
    renderGrid();
    try {
      const res = await api.content.screenshots();
      directory = res.directory;
      items = res.items || [];
    } catch (e) {
      items = [];
      toast(errorMessage(e), 'error');
    }
    status = 'ready';
    renderBuildBar();
    renderGrid();
  }

  return {
    element,
    async onShow() {
      try {
        context = await api.content.context();
      } catch (e) {
        toast(errorMessage(e), 'error');
        return;
      }
      renderBuildBar();
      await refresh();
    },
  };
}
`);

// 9. CONTENT PAGE (ADD SCREENSHOTS TAB)
backupAndWrite('src/renderer/js/pages/contentPage.js', (src) => {
  return src
    .replace(
      "import { createWorldsPage } from './worldsPage.js';",
      "import { createWorldsPage } from './worldsPage.js';\nimport { createScreenshotsPage } from './screenshotsPage.js';"
    )
    .replace(
      "{ value: 'worlds', label: 'Миры', create: createWorldsPage },",
      "{ value: 'worlds', label: 'Миры', create: createWorldsPage },\n  { value: 'screenshots', label: 'Скриншоты', create: createScreenshotsPage },"
    );
});

console.log('\nГотово! Патч 9 (экспорт/импорт сборок и скриншоты) успешно применён.');