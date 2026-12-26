'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath, 'utf8');
    fs.writeFileSync(fullPath + '.bak_patch16', raw, 'utf8');
  }
}

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  backupFile(full);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан:', relPath);
}

function patchFile(relPath, transform) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    throw new Error('Файл не найден перед изменением: ' + full);
  }
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch16', src, 'utf8');
  const next = transform(src);
  if (typeof next !== 'string') {
    throw new Error('Трансформация вернула не строку для: ' + relPath);
  }
  if (next === src) {
    console.warn('[WARN] Не найдено место для замены в:', relPath);
  }
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

// 1. CREATE OPTIONS SYNC & .richsettings SERVICE
writeFile('src/main/settings/optionsSyncService.js', `'use strict';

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
  const linesCount = content.split(/\\r?\\n/).filter(Boolean).length;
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
`);

// 2. ADD autoSyncOptions TO settingsService.js
patchFile('src/main/settings/settingsService.js', (s) => {
  let out = s;
  if (!out.includes('autoSyncOptions:')) {
    out = out.replace(
      'gameOverlay: false,',
      'gameOverlay: false,\r\n    autoSyncOptions: true,'
    );
  }
  if (!out.includes('input.autoSyncOptions')) {
    out = out.replace(
      "if (typeof input.gameOverlay === 'boolean') {\r\n    result.gameOverlay = input.gameOverlay;\r\n  }",
      "if (typeof input.gameOverlay === 'boolean') {\r\n    result.gameOverlay = input.gameOverlay;\r\n  }\r\n  if (typeof input.autoSyncOptions === 'boolean') {\r\n    result.autoSyncOptions = input.autoSyncOptions;\r\n  }"
    );
  }
  return out;
});

// 3. HOOK AUTO-APPLY MASTER options.txt ON NEW BUILD CREATION IN buildsService.js
patchFile('src/main/builds/buildsService.js', (s) => {
  if (s.includes('applyMasterOptionsToInstance')) return s;
  let out = s.replace(
    "const { createLogger } = require('../core/logger');",
    "const { createLogger } = require('../core/logger');\r\nconst { applyMasterOptionsToInstance } = require('../settings/optionsSyncService');"
  );
  out = out.replace(
    'return { build, settings: nextSettings };',
    `if (settings.autoSyncOptions !== false) {
    await applyMasterOptionsToInstance(nextSettings.gameDirectory, build.id).catch(() => {});
  }
  return { build, settings: nextSettings };`
  );
  return out;
});

// 4. ADD CHANNELS & PRELOAD METHODS
patchFile('src/shared/channels.js', (s) => {
  if (s.includes('exportRichSettings')) return s;
  return s.replace(
    "pickJavaExecutable: 'app:pick-java',",
    "pickJavaExecutable: 'app:pick-java',\r\n    masterOptionsStatus: 'app:master-options-status',\r\n    saveMasterOptions: 'app:save-master-options',\r\n    applyMasterOptions: 'app:apply-master-options',\r\n    exportRichSettings: 'app:export-richsettings',\r\n    importRichSettings: 'app:import-richsettings',"
  );
});

patchFile('src/preload/preload.js', (s) => {
  if (s.includes('exportRichSettings')) return s;
  return s.replace(
    "pickJavaExecutable: () => invoke(CHANNELS.app.pickJavaExecutable),",
    "pickJavaExecutable: () => invoke(CHANNELS.app.pickJavaExecutable),\r\n    masterOptionsStatus: () => invoke(CHANNELS.app.masterOptionsStatus),\r\n    saveMasterOptions: () => invoke(CHANNELS.app.saveMasterOptions),\r\n    applyMasterOptions: () => invoke(CHANNELS.app.applyMasterOptions),\r\n    exportRichSettings: () => invoke(CHANNELS.app.exportRichSettings),\r\n    importRichSettings: () => invoke(CHANNELS.app.importRichSettings),"
  );
});

// 5. REGISTER IPC HANDLERS IN appIpc.js
patchFile('src/main/ipc/appIpc.js', (s) => {
  if (s.includes('exportRichSettings')) return s;
  let out = s.replace(
    "const { getAppPaths, getDefaultGameDirectory } = require('../core/paths');",
    "const { getAppPaths, getDefaultGameDirectory } = require('../core/paths');\r\nconst settingsService = require('../settings/settingsService');\r\nconst optionsSyncService = require('../settings/optionsSyncService');"
  );
  out = out.replace(
    "module.exports = { registerAppHandlers };",
    `  handle(CHANNELS.app.masterOptionsStatus, () => optionsSyncService.getMasterOptionsStatus());
  handle(CHANNELS.app.saveMasterOptions, async () => optionsSyncService.saveCurrentAsMasterOptions(await settingsService.getSettings()));
  handle(CHANNELS.app.applyMasterOptions, async () => optionsSyncService.applyMasterToCurrentBuild(await settingsService.getSettings()));

  handle(CHANNELS.app.exportRichSettings, async (event) => {
    const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Сохранить настройки RichLauncher',
      defaultPath: \`RichLauncher-\${app.getVersion()}.richsettings\`,
      filters: [{ name: 'Настройки RichLauncher (.richsettings)', extensions: ['richsettings'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return optionsSyncService.exportRichSettings(result.filePath);
  });

  handle(CHANNELS.app.importRichSettings, async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Загрузить настройки RichLauncher (.richsettings)',
      properties: ['openFile'],
      filters: [{ name: 'Настройки RichLauncher (.richsettings)', extensions: ['richsettings'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return optionsSyncService.importRichSettings(result.filePaths[0]);
  });
}

module.exports = { registerAppHandlers };`
  );
  out = out.replace(/}\s*\r?\n\s*handle\(CHANNELS\.app\.masterOptionsStatus/, '\r\n  handle(CHANNELS.app.masterOptionsStatus');
  return out;
});

// 6. ADD UI CARD IN settingsPage.js
patchFile('src/renderer/js/pages/settingsPage.js', (s) => {
  if (s.includes('autoSyncOptionsToggle')) return s;
  let out = s.replace(
    "const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });",
    "const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });\r\n  const autoSyncOptionsToggle = createToggle({ label: 'Автоприменять эталон управления к новым сборкам', checked: true, onChange: (value) => saveAndToast({ autoSyncOptions: value }) });\r\n  const masterOptionsInfo = h('span', { class: 'settings-card__desc' }, 'Эталон ещё не сохранён.');"
  );
  out = out.replace(
    "overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);",
    "overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);\r\n    autoSyncOptionsToggle.querySelector('input').checked = settings.autoSyncOptions !== false;\r\n    api.app.masterOptionsStatus().then((st) => {\r\n      masterOptionsInfo.textContent = st?.exists\r\n        ? \\`Эталон сохранён (\${st.linesCount} параметров). При создании новой сборки управление, FOV и яркость подставятся сами.\\`\r\n        : 'Эталон ещё не сохранён. Настройте управление в одной сборке и нажмите «Сохранить как эталон».';\r\n    }).catch(() => {});"
  );
  out = out.replace(
    "row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),",
    "row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),\r\n      row('Эталон управления (options.txt)', masterOptionsInfo, h(\r\n        'div',\r\n        { class: 'settings-row' },\r\n        autoSyncOptionsToggle,\r\n        h('button', {\r\n          class: 'btn btn--secondary btn--compact',\r\n          type: 'button',\r\n          onclick: async () => {\r\n            try {\r\n              const st = await api.app.saveMasterOptions();\r\n              masterOptionsInfo.textContent = \\`Эталон сохранён (\${st.linesCount} параметров).\\`;\r\n              toast('Настройки управления текущей сборки сохранены как эталон!', 'success');\r\n            } catch (e) { toast(errorMessage(e), 'error', 6000); }\r\n          },\r\n        }, 'Сохранить как эталон'),\r\n        h('button', {\r\n          class: 'btn btn--ghost btn--compact',\r\n          type: 'button',\r\n          onclick: async () => {\r\n            try {\r\n              await api.app.applyMasterOptions();\r\n              toast('Эталон управления применён к текущей сборке!', 'success');\r\n            } catch (e) { toast(errorMessage(e), 'error', 6000); }\r\n          },\r\n        }, 'Применить сейчас'),\r\n      )),\r\n      row('Резервная копия настроек (.richsettings)', 'Сохраните все настройки лаунчера, тему, RAM и эталон управления в один файл .richsettings или перенесите на другой ПК.', h(\r\n        'div',\r\n        { class: 'settings-row' },\r\n        h('button', {\r\n          class: 'btn btn--primary btn--compact',\r\n          type: 'button',\r\n          onclick: async () => {\r\n            try {\r\n              const res = await api.app.exportRichSettings();\r\n              if (res) toast(\\`Настройки сохранены в \${res.filePath}\\`, 'success', 6000);\r\n            } catch (e) { toast(errorMessage(e), 'error'); }\r\n          },\r\n        }, 'Экспорт .richsettings'),\r\n        h('button', {\r\n          class: 'btn btn--secondary btn--compact',\r\n          type: 'button',\r\n          onclick: async () => {\r\n            try {\r\n              const res = await api.app.importRichSettings();\r\n              if (res) {\r\n                await applySettings(res.settings);\r\n                toast(res.restoredOptions ? 'Настройки лаунчера и эталон управления восстановлены!' : 'Настройки лаунчера восстановлены!', 'success', 6000);\r\n              }\r\n            } catch (e) { toast(errorMessage(e), 'error', 7000); }\r\n          },\r\n        }, 'Импорт .richsettings'),\r\n      )),"
  );
  return out;
});

console.log('\nГотово! Синхронизация options.txt и экспорт/импорт .richsettings добавлены в Настройки -> Игра.');