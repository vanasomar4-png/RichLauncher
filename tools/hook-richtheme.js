'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath + '.bak_richtheme', fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }
}

// 1. Update package.json fileAssociations to include .richtheme
{
  const pkgPath = path.join(root, 'package.json');
  backupFile(pkgPath);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.build = pkg.build || {};
  pkg.build.fileAssociations = [
    {
      ext: 'richsettings',
      name: 'RichLauncher Settings',
      description: 'Файл профиля настроек RichLauncher',
      icon: 'build/icon.ico',
    },
    {
      ext: 'richtheme',
      name: 'RichLauncher Theme',
      description: 'Тема оформления RichLauncher',
      icon: 'build/icon.ico',
    },
  ];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('[OK] Добавлено .richtheme в package.json');
}

// 2. Extend fileAssociation.js to handle both .richsettings and .richtheme
{
  const assocPath = path.join(root, 'src/main/settings/fileAssociation.js');
  backupFile(assocPath);
  fs.mkdirSync(path.dirname(assocPath), { recursive: true });
  fs.writeFileSync(assocPath, `'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { app, BrowserWindow, dialog } = require('electron');
const { getAppPaths } = require('../core/paths');
const settingsService = require('./settingsService');
const { importRichSettings } = require('./optionsSyncService');
const { createLogger } = require('../core/logger');

const log = createLogger('fileAssoc');

function extractAssociatedArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const cleaned = arg.replace(/^"|"$/g, '').trim();
    const lower = cleaned.toLowerCase();
    if ((lower.endsWith('.richsettings') || lower.endsWith('.richtheme')) && fs.existsSync(cleaned)) {
      return path.resolve(cleaned);
    }
  }
  return null;
}

function registerWindowsFileAssociation() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const exePath = process.execPath;
  const cmds = [
    ['add', 'HKCU\\\\Software\\\\Classes\\\\.richsettings', '/ve', '/d', 'RichLauncher.Settings', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings', '/ve', '/d', 'Файл настроек RichLauncher', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings\\\\DefaultIcon', '/ve', '/d', \`"\${exePath}",0\`, '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Settings\\\\shell\\\\open\\\\command', '/ve', '/d', \`"\${exePath}" "%1"\`, '/f'],

    ['add', 'HKCU\\\\Software\\\\Classes\\\\.richtheme', '/ve', '/d', 'RichLauncher.Theme', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Theme', '/ve', '/d', 'Тема оформления RichLauncher', '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Theme\\\\DefaultIcon', '/ve', '/d', \`"\${exePath}",0\`, '/f'],
    ['add', 'HKCU\\\\Software\\\\Classes\\\\RichLauncher.Theme\\\\shell\\\\open\\\\command', '/ve', '/d', \`"\${exePath}" "%1"\`, '/f'],
  ];
  for (const args of cmds) {
    execFile('reg.exe', args, { windowsHide: true }, () => {});
  }
}

async function applyRichThemeFile(filePath, win) {
  const raw = await fsp.readFile(filePath, 'utf8');
  let theme;
  try {
    theme = JSON.parse(raw);
  } catch {
    throw new Error('Файл темы .richtheme повреждён.');
  }
  if (theme?.format !== 'richlauncher-theme-v1' || !theme?.colors) {
    throw new Error('Неподдерживаемый формат темы: ожидается .richtheme из RichLauncher Theme Studio.');
  }

  const themeName = String(theme.name || path.basename(filePath, '.richtheme'));
  const author = String(theme.author || 'Неизвестный автор');

  const choice = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Установить тему', 'Отмена'],
    defaultId: 0,
    cancelId: 1,
    title: 'Установка темы RichLauncher',
    message: \`Установить тему «\${themeName}»?\`,
    detail: \`Автор: \${author}\\nБудут применены цвета интерфейса, скругления углов и фоновые обои темы.\`,
  });

  if (choice.response !== 0) return false;

  let bgImagePath = '';
  if (typeof theme.backgroundDataUrl === 'string' && theme.backgroundDataUrl.startsWith('data:image/')) {
    const match = theme.backgroundDataUrl.match(/^data:image\\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (match) {
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const themesDir = path.join(getAppPaths().root, 'themes');
      await fsp.mkdir(themesDir, { recursive: true });
      bgImagePath = path.join(themesDir, \`active-theme-bg.\${ext}\`);
      await fsp.writeFile(bgImagePath, Buffer.from(match[2], 'base64'));
    }
  }

  const patch = {
    theme: 'custom',
    accentColor: theme.colors.accent || '#7de6b8',
    customTheme: {
      name: themeName,
      author,
      accent: theme.colors.accent || '#7de6b8',
      bg: theme.colors.bg || '#070d0b',
      panel: theme.colors.panel || '#0f1a16',
      surface: theme.colors.surface || '#12201b',
      text: theme.colors.text || '#eef6f2',
      radius: Number(theme.layout?.radius ?? 16),
      surfaceOpacity: Number(theme.layout?.surfaceOpacity ?? 0.8),
      bgBlur: Number(theme.layout?.bgBlur ?? 6),
      bgDim: Number(theme.layout?.bgDim ?? 0.25),
    },
  };
  if (bgImagePath) {
    patch.backgroundImage = bgImagePath;
    patch.backgroundBlur = Number(theme.layout?.bgBlur ?? 6);
    patch.backgroundDim = Math.round(Number(theme.layout?.bgDim ?? 0.25) * 100);
  } else {
    patch.backgroundImage = '';
  }
  if (Number.isFinite(Number(theme.layout?.radius))) {
    patch.borderRadius = Number(theme.layout.radius);
  }

  await settingsService.updateSettings(patch);
  log.info(\`Применена кастомная тема «\${themeName}»\`);
  if (win && !win.isDestroyed()) {
    win.webContents.reloadIgnoringCache();
  }
  return true;
}

async function handleAssociatedFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed()) || null;
  const lower = filePath.toLowerCase();

  try {
    if (lower.endsWith('.richtheme')) {
      return await applyRichThemeFile(filePath, win);
    }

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
      title: 'Ошибка открытия файла',
      message: err?.message || 'Не удалось прочитать файл.',
    });
    return false;
  }
}

module.exports = {
  extractAssociatedArg,
  registerWindowsFileAssociation,
  handleAssociatedFile,
};
`, 'utf8');
  console.log('[OK] Обновлён: src/main/settings/fileAssociation.js');
}

// 3. Update index.js to use extractAssociatedArg & handleAssociatedFile
{
  const idxPath = path.join(root, 'src/main/index.js');
  backupFile(idxPath);
  let idx = fs.readFileSync(idxPath, 'utf8');
  idx = idx
    .replace(/extractRichSettingsArg/g, 'extractAssociatedArg')
    .replace(/handleRichSettingsFile/g, 'handleAssociatedFile');
  fs.writeFileSync(idxPath, idx, 'utf8');
  console.log('[OK] Обновлён: src/main/index.js');
}

// 4. Preserve customTheme in settingsService.js
{
  const ssPath = path.join(root, 'src/main/settings/settingsService.js');
  backupFile(ssPath);
  let ss = fs.readFileSync(ssPath, 'utf8');
  if (!ss.includes('customTheme:')) {
    ss = ss.replace('autoSyncOptions: true,', 'autoSyncOptions: true,\r\n    customTheme: null,');
    ss = ss.replace(
      "if (typeof input.autoSyncOptions === 'boolean') {\r\n    result.autoSyncOptions = input.autoSyncOptions;\r\n  }",
      "if (typeof input.autoSyncOptions === 'boolean') {\r\n    result.autoSyncOptions = input.autoSyncOptions;\r\n  }\r\n  if (input.customTheme && typeof input.customTheme === 'object') {\r\n    result.customTheme = input.customTheme;\r\n  } else if (input.theme && input.theme !== 'custom') {\r\n    result.customTheme = null;\r\n  }"
    );
    fs.writeFileSync(ssPath, ss, 'utf8');
    console.log('[OK] Обновлён: src/main/settings/settingsService.js');
  }
}

console.log('\nГотово! RichLauncher теперь понимает и открывает .richtheme двойным кликом.');