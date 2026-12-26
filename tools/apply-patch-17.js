'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function writeFile(relPath, content) {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log('[OK] Создан:', relPath);
}

// 1. CREATE FILE ASSOCIATION & CLI HANDLER (src/main/settings/fileAssociation.js)
writeFile('src/main/settings/fileAssociation.js', `'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { app, BrowserWindow, dialog } = require('electron');
const { importRichSettings } = require('./optionsSyncService');
const { createLogger } = require('../core/logger');

const log = createLogger('fileAssoc');

function extractRichSettingsArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const cleaned = arg.replace(/^"|"$/g, '').trim();
    if (cleaned.toLowerCase().endsWith('.richsettings') && fs.existsSync(cleaned)) {
      return path.resolve(cleaned);
    }
  }
  return null;
}

/** Registers .richsettings in HKCU so even portable builds get file icons and double-click opening. */
function registerWindowsFileAssociation() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const exePath = process.execPath;
  const cmds = [
    ['add', 'HKCU\\\\Software\\\\Classes\\\\.richsettings', '/ve', '/d', 'RichLauncher.Settings', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings', '/ve', '/d', 'Файл настроек RichLauncher', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings\\\\DefaultIcon', '/ve', '/d', \`"\${exePath}",0\`, '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings\\\\shell\\\\open\\\\command', '/ve', '/d', \`"\${exePath}" "%1"\`, '/f'],
  ];
  for (const args of cmds) {
    execFile('reg.exe', args, { windowsHide: true }, () => {});
  }
}

async function handleRichSettingsFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed()) || null;
  const fileName = path.basename(filePath);

  const choice = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Применить настройки', 'Отмена'],
    defaultId: 0,
    cancelId: 1,
    title: 'Импорт настроек RichLauncher',
    message: \`Применить профиль настроек «\${fileName}»?\`,
    detail: 'Будут обновлены тема оформления, параметры запуска, выделение RAM и эталон управления options.txt.',
  });

  if (choice.response !== 0) return false;

  try {
    const res = await importRichSettings(filePath);
    log.info(\`Импортированы настройки из \${fileName}\`);
    if (win && !win.isDestroyed()) {
      win.webContents.reloadIgnoringCache();
    }
    await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Отлично'],
      title: 'Настройки применены',
      message: res.restoredOptions
        ? 'Настройки лаунчера и эталон управления успешно применены!'
        : 'Настройки лаунчера успешно применены!',
    });
    return true;
  } catch (err) {
    await dialog.showMessageBox(win, {
      type: 'error',
      buttons: ['ОК'],
      title: 'Ошибка импорта .richsettings',
      message: err?.message || 'Не удалось прочитать файл настроек.',
    });
    return false;
  }
}

module.exports = {
  extractRichSettingsArg,
  registerWindowsFileAssociation,
  handleRichSettingsFile,
};
`);

// 2. UPDATE package.json WITH fileAssociations
{
  const pkgPath = path.join(root, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.build = pkg.build || {};
  pkg.build.fileAssociations = [
    {
      ext: 'richsettings',
      name: 'RichLauncher Settings',
      description: 'Файл профиля настроек RichLauncher',
      icon: 'build/icon.ico',
    },
  ];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('[OK] Добавлено fileAssociations в package.json');
}

// 3. UPDATE src/main/index.js TO HANDLE SECOND-INSTANCE & STARTUP .richsettings FILE
{
  const idxPath = path.join(root, 'src/main/index.js');
  let idx = fs.readFileSync(idxPath, 'utf8');
  fs.writeFileSync(idxPath + '.bak_patch17', idx, 'utf8');

  if (!idx.includes('fileAssociation')) {
    idx = idx.replace(
      "const { applyDesktopSettings } = require('./settings/desktopSettings');",
      "const { applyDesktopSettings } = require('./settings/desktopSettings');\r\nconst { extractRichSettingsArg, registerWindowsFileAssociation, handleRichSettingsFile } = require('./settings/fileAssociation');"
    );

    idx = idx.replace(
      "app.on('second-instance', () => showLauncher());",
      `app.on('second-instance', (_event, commandLine) => {
    showLauncher();
    const fileToImport = extractRichSettingsArg(commandLine);
    if (fileToImport) {
      handleRichSettingsFile(fileToImport).catch(() => {});
    }
  });`
    );

    idx = idx.replace(
      "settingsService.getSettings().then(applyDesktopSettings).catch(() => {});",
      `settingsService.getSettings().then(applyDesktopSettings).catch(() => {});
    registerWindowsFileAssociation();
    const startupFile = extractRichSettingsArg(process.argv.slice(1));
    if (startupFile) {
      setTimeout(() => handleRichSettingsFile(startupFile).catch(() => {}), 900);
    }`
    );

    fs.writeFileSync(idxPath, idx, 'utf8');
    console.log('[OK] Обновлён: src/main/index.js');
  }
}

console.log('\nГотово! Теперь файлы .richsettings открываются двойным кликом в Windows.');