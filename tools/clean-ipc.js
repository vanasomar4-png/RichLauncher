'use strict';
const fs = require('fs');

const contentIpcCode = `'use strict';

const { BrowserWindow, dialog } = require('electron');
const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const backgroundStore = require('../settings/backgroundStore');
const contentService = require('../content/contentService');
const { listGpus } = require('../system/gpuService');
const { resolveInstanceName } = require('../builds/buildsService');
const { ensureBackupsDirectory } = require('../builds/worldBackup');
const screenshotsService = require('../content/screenshotsService');

/** Handlers for resource packs, shaders and worlds of the selected build, plus the custom background image. */
function registerContentHandlers(handle) {
  handle(CHANNELS.content.context, async () => contentService.getContentContext(await settingsService.getSettings()));
  handle(CHANNELS.content.backupsDirectory, async () => {
    const settings = await settingsService.getSettings();
    return settings.selectedVersionId ? ensureBackupsDirectory(await resolveInstanceName(settings)) : null;
  });
  handle(CHANNELS.system.gpus, () => listGpus());
  handle(CHANNELS.content.search, (_event, options) => contentService.searchContent(options ?? {}));
  handle(CHANNELS.content.installed, async (_event, kind) => contentService.listInstalledContent(await settingsService.getSettings(), kind));
  handle(CHANNELS.content.install, async (_event, request) => contentService.installContent(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.content.remove, async (_event, kind, fileName) => contentService.removeContent(await settingsService.getSettings(), kind, fileName));

  handle(CHANNELS.content.worlds, async () => contentService.listWorlds(await settingsService.getSettings()));
  handle(CHANNELS.content.removeWorld, async (_event, folderName) => contentService.removeWorld(await settingsService.getSettings(), folderName));

  handle(CHANNELS.content.importWorld, async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Выберите архив мира (.zip)',
      properties: ['openFile'],
      filters: [{ name: 'Мир Minecraft (.zip)', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) {
      return null;
    }
    return contentService.importWorld(await settingsService.getSettings(), result.filePaths[0]);
  });

  handle(CHANNELS.content.exportWorld, async (event, folderName) => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Сохранить мир в архив',
      defaultPath: \`\${String(folderName)}.zip\`,
      filters: [{ name: 'Архив (.zip)', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) {
      return null;
    }
    return contentService.exportWorld(await settingsService.getSettings(), folderName, result.filePath);
  });

  handle(CHANNELS.content.screenshots, async () => screenshotsService.listScreenshots(await settingsService.getSettings()));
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

  handle(CHANNELS.appearance.pickBackground, async (event) => backgroundStore.pickBackground(BrowserWindow.fromWebContents(event.sender)));
  handle(CHANNELS.appearance.getBackground, () => backgroundStore.readBackground());
  handle(CHANNELS.appearance.clearBackground, () => backgroundStore.clearBackground());
}

module.exports = { registerContentHandlers };
`;

const buildsIpcCode = `'use strict';

const { BrowserWindow, dialog } = require('electron');
const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const buildsService = require('../builds/buildsService');
const { exportBuildArchive, importBuildArchive } = require('../builds/buildArchiveService');

/** Handlers for the custom builds (up to ten, each with its own game folder). */
function registerBuildsHandlers(handle) {
  handle(CHANNELS.builds.list, () => buildsService.listBuilds());
  handle(CHANNELS.builds.create, async (_event, request) => buildsService.createBuild(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.builds.remove, async (_event, id) => buildsService.removeBuild(await settingsService.getSettings(), id));
  handle(CHANNELS.builds.select, (_event, id) => buildsService.selectBuild(id));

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
  });
}

module.exports = { registerBuildsHandlers };
`;

fs.writeFileSync('D:\\RichLauncher_Base_130\\src\\main\\ipc\\contentIpc.js', contentIpcCode, 'utf8');
fs.writeFileSync('D:\\RichLauncher_Base_130\\src\\main\\ipc\\buildsIpc.js', buildsIpcCode, 'utf8');
console.log('[OK] contentIpc.js и buildsIpc.js полностью восстановлены без дублей!');