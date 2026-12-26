'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Clean skinIpc.js
fs.writeFileSync(path.join(root, 'src/main/ipc/skinIpc.js'), `'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { BrowserWindow, dialog } = require('electron');
const { CHANNELS } = require('../../shared/channels');
const { saveSkin, loadSkin, deleteSkin, normalizeUuid } = require('../skins/skinStore');
const { loadCape, saveCape, removeCape } = require('../skins/capeStore');
const { assertSkinPng } = require('../skins/pngValidation');
const { getActiveSkin } = require('../skins/activeSkin');
const { loadAccountStore } = require('../accounts/accountStore');

/** Skin editor storage, capes and PNG export. */
function registerSkinHandlers(handle) {
  handle(CHANNELS.skins.active, () => getActiveSkin());

  handle(CHANNELS.skins.get, async (_event, uuid) => {
    const skin = await loadSkin(uuid);
    return skin ? { pngBase64: skin.png.toString('base64'), model: skin.model } : null;
  });

  handle(CHANNELS.skins.save, (_event, uuid, pngBase64, model) => {
    return saveSkin(uuid, Buffer.from(String(pngBase64 ?? ''), 'base64'), model);
  });

  handle(CHANNELS.skins.remove, (_event, uuid) => deleteSkin(uuid));

  handle(CHANNELS.skins.exportPng, async (event, pngBase64, suggestedName) => {
    const png = Buffer.from(String(pngBase64 ?? ''), 'base64');
    assertSkinPng(png);
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Сохранить скин',
      defaultPath: path.basename(String(suggestedName || 'skin.png')),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) {
      return null;
    }
    await fsp.writeFile(result.filePath, png);
    return result.filePath;
  });

  handle(CHANNELS.skins.getCape, async (_event, accountId) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) return null;
    const buf = await loadCape(normalizeUuid(acc.uuid));
    return buf ? buf.toString('base64') : null;
  });

  handle(CHANNELS.skins.saveCape, async (_event, accountId, pngBase64) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Аккаунт не найден.');
    await saveCape(normalizeUuid(acc.uuid), Buffer.from(String(pngBase64 || ''), 'base64'));
    return true;
  });

  handle(CHANNELS.skins.removeCape, async (_event, accountId) => {
    const store = await loadAccountStore();
    const acc = store.accounts.find((a) => a.id === accountId);
    if (!acc) return false;
    await removeCape(normalizeUuid(acc.uuid));
    return true;
  });
}

module.exports = { registerSkinHandlers };
`, 'utf8');

// 2. Clean modsIpc.js
fs.writeFileSync(path.join(root, 'src/main/ipc/modsIpc.js'), `'use strict';

const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const modsService = require('../mods/modsService');
const modpackService = require('../mods/modpackService');

/** Handlers for the Mods page: Modrinth search, modpacks and the selected build's mods folder. */
function registerModsHandlers(handle) {
  handle(CHANNELS.mods.context, async () => modsService.getContext(await settingsService.getSettings()));
  handle(CHANNELS.mods.search, (_event, options) => modsService.searchMods(options ?? {}));
  handle(CHANNELS.mods.installed, async () => modsService.listInstalledMods(await settingsService.getSettings()));
  handle(CHANNELS.mods.install, async (_event, request) => modsService.installMod(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.mods.remove, (_event, fileName) => modsService.removeMod(await settingsService.getSettings(), fileName));
  handle(CHANNELS.mods.searchModpacks, (_event, request) => modpackService.searchModpacks(request ?? {}));
  handle(CHANNELS.mods.installModpack, async (_event, request) => modpackService.installModpack(await settingsService.getSettings(), request ?? {}));
}

module.exports = { registerModsHandlers };
`, 'utf8');

// 3. Ensure CHANNELS.skins has getCape, saveCape, removeCape
const chPath = path.join(root, 'src/shared/channels.js');
let ch = fs.readFileSync(chPath, 'utf8');
if (!ch.includes('getCape')) {
  ch = ch.replace(
    "exportPng: 'skins:export-png',",
    "exportPng: 'skins:export-png',\r\n    getCape: 'skins:get-cape',\r\n    saveCape: 'skins:save-cape',\r\n    removeCape: 'skins:remove-cape',"
  );
  fs.writeFileSync(chPath, ch, 'utf8');
}

// 4. Ensure preload.js uses CHANNELS.skins.getCape/saveCape/removeCape
const prPath = path.join(root, 'src/preload/preload.js');
let pr = fs.readFileSync(prPath, 'utf8');
pr = pr.replace(/CHANNELS\.skin\./g, 'CHANNELS.skins.');
if (!pr.includes('getCape')) {
  pr = pr.replace(
    "exportPng: (pngBase64, suggestedName) => invoke(CHANNELS.skins.exportPng, pngBase64, suggestedName),",
    "exportPng: (pngBase64, suggestedName) => invoke(CHANNELS.skins.exportPng, pngBase64, suggestedName),\r\n    getCape: (accountId) => invoke(CHANNELS.skins.getCape, accountId),\r\n    saveCape: (accountId, pngBase64) => invoke(CHANNELS.skins.saveCape, accountId, pngBase64),\r\n    removeCape: (accountId) => invoke(CHANNELS.skins.removeCape, accountId),"
  );
}
fs.writeFileSync(prPath, pr, 'utf8');

console.log('[OK] skinIpc.js, modsIpc.js, channels.js и preload.js исправлены!');