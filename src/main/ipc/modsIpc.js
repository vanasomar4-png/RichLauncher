'use strict';

const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const modsService = require('../mods/modsService');
const modpackService = require('../mods/modpackService');
const studioPackService = require('../mods/studioPackService');

/** Handlers for the Mods page: Modrinth search, modpacks and the selected build's mods folder. */
function registerModsHandlers(handle) {
  handle(CHANNELS.mods.context, async () => modsService.getContext(await settingsService.getSettings()));
  handle(CHANNELS.mods.search, (_event, options) => modsService.searchMods(options ?? {}));
  handle(CHANNELS.mods.installed, async () => modsService.listInstalledMods(await settingsService.getSettings()));
  handle(CHANNELS.mods.install, async (_event, request) => modsService.installMod(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.mods.remove, async (_event, fileName) => modsService.removeMod(await settingsService.getSettings(), fileName));
  handle(CHANNELS.mods.searchModpacks, (_event, request) => modpackService.searchModpacks(request ?? {}));
  handle(CHANNELS.mods.installModpack, async (_event, request) => modpackService.installModpack(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.mods.buildCustomResourcePack, async (_event, request) => studioPackService.buildCustomResourcePack(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.mods.createCraftDatapack, async (_event, request) => studioPackService.createCraftDatapack(await settingsService.getSettings(), request ?? {}));
}

module.exports = { registerModsHandlers };
