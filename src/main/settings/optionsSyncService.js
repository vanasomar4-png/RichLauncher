'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { app } = require('electron');
const { getAppPaths } = require('../core/paths');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');
const settingsService = require('./settingsService');

function masterOptionsPath() {
  return path.join(getAppPaths().root, 'master-options.txt');
}

async function getCurrentInstanceOptionsPath(settings) {
  if (!settings?.selectedVersionId) return null;
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  return path.join(instanceDir, 'options.txt');
}

async function getMasterOptionsStatus() {
  const p = masterOptionsPath();
  if (!fs.existsSync(p)) {
    return { exists: false, updatedAt: null, linesCount: 0 };
  }
  const stat = await fsp.stat(p);
  const content = await fsp.readFile(p, 'utf8');
  const linesCount = content.split(/\r?\n/).filter(Boolean).length;
  return { exists: true, updatedAt: stat.mtimeMs, linesCount };
}

/** Copies options.txt from the currently selected build to master-options.txt. */
async function saveCurrentAsMasterOptions(settings) {
  const srcPath = await getCurrentInstanceOptionsPath(settings);
  if (!srcPath || !fs.existsSync(srcPath)) {
    throw new Error('В выбранной сборке ещё нет файла options.txt. Зайдите в Minecraft хотя бы один раз или выберите настроенную сборку.');
  }
  await fsp.mkdir(getAppPaths().root, { recursive: true });
  await fsp.copyFile(srcPath, masterOptionsPath());
  return getMasterOptionsStatus();
}

/** Applies master-options.txt into a specific instance directory (used on build creation or manual apply). */
async function applyMasterOptionsToInstance(gameDirectory, instanceName) {
  const master = masterOptionsPath();
  if (!fs.existsSync(master) || !instanceName) return false;
  const instanceDir = createGameLayout(gameDirectory).instanceDirectory(instanceName);
  await fsp.mkdir(instanceDir, { recursive: true });
  await fsp.copyFile(master, path.join(instanceDir, 'options.txt'));
  return true;
}

async function applyMasterToCurrentBuild(settings) {
  if (!fs.existsSync(masterOptionsPath())) {
    throw new Error('Эталонный файл options.txt ещё не сохранён.');
  }
  if (!settings?.selectedVersionId) {
    throw new Error('Сначала выберите сборку.');
  }
  const instanceName = await resolveInstanceName(settings);
  await applyMasterOptionsToInstance(settings.gameDirectory, instanceName);
  return true;
}

/** Exports launcher settings + master options.txt into a .richsettings file. */
async function exportRichSettings(targetFilePath) {
  const current = await settingsService.getSettings();
  // Strip machine-specific absolute paths so importing on another PC stays clean
  const portableSettings = { ...current };
  delete portableSettings.gameDirectory;
  delete portableSettings.defaultGameDirectory;
  delete portableSettings.maxRamMb;
  delete portableSettings.javaPath;
  delete portableSettings.selectedVersionId;

  let masterOptionsTxt = null;
  if (fs.existsSync(masterOptionsPath())) {
    masterOptionsTxt = await fsp.readFile(masterOptionsPath(), 'utf8');
  }

  const bundle = {
    format: 'richlauncher-settings-v1',
    launcherVersion: app.getVersion(),
    exportedAt: new Date().toISOString(),
    settings: portableSettings,
    masterOptionsTxt,
  };

  await fsp.mkdir(path.dirname(targetFilePath), { recursive: true });
  await fsp.writeFile(targetFilePath, JSON.stringify(bundle, null, 2), 'utf8');
  return { filePath: targetFilePath, hasMasterOptions: Boolean(masterOptionsTxt) };
}

/** Imports .richsettings file, sanitizes launcher settings and restores master options.txt if present. */
async function importRichSettings(sourceFilePath) {
  const raw = await fsp.readFile(sourceFilePath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Файл повреждён или не является корректным .richsettings.');
  }

  if (parsed?.format !== 'richlauncher-settings-v1' || !parsed?.settings || typeof parsed.settings !== 'object') {
    throw new Error('Неподдерживаемый формат файла: ожидается файл настроек RichLauncher (.richsettings).');
  }

  const incoming = { ...parsed.settings };
  delete incoming.gameDirectory;
  delete incoming.defaultGameDirectory;
  delete incoming.maxRamMb;
  delete incoming.javaPath;
  delete incoming.selectedVersionId;

  const updatedSettings = await settingsService.updateSettings(incoming);

  let restoredOptions = false;
  if (typeof parsed.masterOptionsTxt === 'string' && parsed.masterOptionsTxt.trim().length > 0) {
    await fsp.mkdir(getAppPaths().root, { recursive: true });
    await fsp.writeFile(masterOptionsPath(), parsed.masterOptionsTxt, 'utf8');
    restoredOptions = true;
  }

  return { settings: updatedSettings, restoredOptions };
}

module.exports = {
  getMasterOptionsStatus,
  saveCurrentAsMasterOptions,
  applyMasterOptionsToInstance,
  applyMasterToCurrentBuild,
  exportRichSettings,
  importRichSettings,
};
