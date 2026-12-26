'use strict';

const { handle } = require('./ipcHandle');
const { registerAppHandlers } = require('./appIpc');
const { registerDomainHandlers } = require('./domainIpc');
const { registerSkinHandlers } = require('./skinIpc');
const { registerModsHandlers } = require('./modsIpc');
const { registerFriendsHandlers } = require('./friendsIpc');
const { registerContentHandlers } = require('./contentIpc');
const { registerBuildsHandlers } = require('./buildsIpc');

/** Registers every IPC handler. Called once from the main entry point. */
function registerIpcHandlers() {
  registerAppHandlers(handle);
  registerDomainHandlers(handle);
  registerSkinHandlers(handle);
  registerModsHandlers(handle);
  registerFriendsHandlers(handle);
  registerContentHandlers(handle);
  registerBuildsHandlers(handle);
  const { BrowserWindow, nativeImage } = require('electron');
  const { CHANNELS } = require('../../shared/channels');
  handle(CHANNELS.appearance.setIcon, (event, dataUrl) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && typeof dataUrl === 'string' && dataUrl.startsWith('data:image')) {
      win.setIcon(nativeImage.createFromDataURL(dataUrl));
    }
    return true;
  });
}

module.exports = { registerIpcHandlers };
