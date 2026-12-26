'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { BrowserWindow, dialog } = require('electron');
const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const buildsService = require('../builds/buildsService');
const { exportBuildArchive, importBuildArchive } = require('../builds/buildArchiveService');

function registerBuildsHandlers(handle) {
  handle(CHANNELS.builds.list, () => buildsService.listBuilds());
  handle(CHANNELS.builds.create, async (_event, request) =>
    buildsService.createBuild(await settingsService.getSettings(), request ?? {})
  );
  handle(CHANNELS.builds.update, (_event, id, patch) => buildsService.updateBuild(id, patch ?? {}));
  handle(CHANNELS.builds.remove, async (_event, id) =>
    buildsService.removeBuild(await settingsService.getSettings(), id)
  );
  handle(CHANNELS.builds.select, (_event, id) => buildsService.selectBuild(id));

  handle(CHANNELS.builds.pickIcon, async (event) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Выбрать обложку сборки',
      properties: ['openFile'],
      filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const file = res.filePaths[0];
    const ext = path.extname(file).toLowerCase().replace('.', '');
    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/png';
    const b64 = fs.readFileSync(file).toString('base64');
    return `data:${mime};base64,${b64}`;
  });

  handle(CHANNELS.builds.modsList, async (_event, id) =>
    buildsService.listBuildMods(await settingsService.getSettings(), id)
  );
  handle(CHANNELS.builds.modsUpdate, async (_event, id) =>
    buildsService.updateBuildMods(await settingsService.getSettings(), id)
  );
  handle(CHANNELS.builds.modsToggle, async (_event, id, fileName) =>
    buildsService.toggleBuildMod(await settingsService.getSettings(), id, fileName)
  );
  handle(CHANNELS.builds.modsRemove, async (_event, id, fileName) =>
    buildsService.removeBuildMod(await settingsService.getSettings(), id, fileName)
  );

  handle(CHANNELS.builds.exportBuild, async (event, id, options) => {
    const builds = await buildsService.listBuilds();
    const target = builds.find((b) => b.id === id);
    const safeName = (target?.name || 'RichLauncher-Build').replace(/[<>:"/\\|?*]/g, '_');
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Экспортировать сборку в .richpack',
      defaultPath: `${safeName}.richpack`,
      filters: [{ name: 'Сборка RichLauncher (.richpack)', extensions: ['richpack'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return exportBuildArchive(await settingsService.getSettings(), id, result.filePath, options ?? {});
  });

  handle(CHANNELS.builds.importBuild, async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Импортировать сборку (.richpack)',
      properties: ['openFile'],
      filters: [{ name: 'Сборка RichLauncher (.richpack, .zip)', extensions: ['richpack', 'zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return importBuildArchive(await settingsService.getSettings(), result.filePaths[0]);
  });
}

module.exports = { registerBuildsHandlers };