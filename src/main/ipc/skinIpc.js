'use strict';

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
