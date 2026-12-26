'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { app, BrowserWindow, dialog } = require('electron');
const { getAppPaths } = require('../core/paths');
const settingsService = require('./settingsService');
const { importRichSettings } = require('./optionsSyncService');
const { importBuildArchive } = require('../builds/buildArchiveService');
const { createLogger } = require('../core/logger');

const log = createLogger('fileAssoc');

function extractAssociatedArg(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const cleaned = arg.replace(/^"|"$/g, '').trim();
    const lower = cleaned.toLowerCase();
    if ((lower.endsWith('.richsettings') || lower.endsWith('.richtheme') || lower.endsWith('.richpack')) && fs.existsSync(cleaned)) {
      return path.resolve(cleaned);
    }
  }
  return null;
}

function registerWindowsFileAssociation() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const exePath = process.execPath;
  const cmds = [
    ['add', 'HKCU\\Software\\Classes\\.richsettings', '/ve', '/d', 'RichLauncher.Settings', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Settings', '/ve', '/d', 'Файл настроек RichLauncher', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Settings\\DefaultIcon', '/ve', '/d', `"${exePath}",0`, '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Settings\\shell\\open\\command', '/ve', '/d', `"${exePath}" "%1"`, '/f'],

    ['add', 'HKCU\\Software\\Classes\\.richpack', '/ve', '/d', 'RichLauncher.Pack', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Pack', '/ve', '/d', 'Сборка Minecraft RichLauncher', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Pack\\DefaultIcon', '/ve', '/d', `"${exePath}",0`, '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Pack\\shell\\open\\command', '/ve', '/d', `"${exePath}" "%1"`, '/f'],
    ['add', 'HKCU\\Software\\Classes\\.richtheme', '/ve', '/d', 'RichLauncher.Theme', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Theme', '/ve', '/d', 'Тема оформления RichLauncher', '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Theme\\DefaultIcon', '/ve', '/d', `"${exePath}",0`, '/f'],
    ['add', 'HKCU\\Software\\Classes\\RichLauncher.Theme\\shell\\open\\command', '/ve', '/d', `"${exePath}" "%1"`, '/f'],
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
    message: `Установить тему «${themeName}»?`,
    detail: `Автор: ${author}\nБудут применены цвета интерфейса, скругления углов и фоновые обои темы.`,
  });

  if (choice.response !== 0) return false;

  let bgImagePath = '';
  if (typeof theme.backgroundDataUrl === 'string' && theme.backgroundDataUrl.startsWith('data:image/')) {
    const match = theme.backgroundDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (match) {
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const themesDir = path.join(getAppPaths().root, 'themes');
      await fsp.mkdir(themesDir, { recursive: true });
      bgImagePath = path.join(themesDir, `active-theme-bg.${ext}`);
      await fsp.writeFile(bgImagePath, Buffer.from(match[2], 'base64'));
    }
  }

  const patch = {
    accentPreset: 'custom',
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
      panelOpacity: Number(theme.layout?.panelOpacity ?? 0.82),
      sidebarBlur: Number(theme.layout?.sidebarBlur ?? 12),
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
  log.info(`Применена кастомная тема «${themeName}»`);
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
    if (lower.endsWith('.richpack')) {
      const packName = path.basename(filePath, '.richpack');
      const choice = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Установить сборку', 'Отмена'],
        defaultId: 0,
        cancelId: 1,
        title: 'Импорт сборки .richpack',
        message: `Установить сборку «${packName}»?`,
        detail: 'Будет создана новая изолированная сборка со всеми модами, конфигами и настройками из архива.',
      });
      if (choice.response !== 0) return false;
      const currentSettings = await settingsService.getSettings();
      const created = await importBuildArchive(currentSettings, filePath);
      if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
      await dialog.showMessageBox(win, {
        type: 'info',
        buttons: ['Отлично'],
        title: 'Сборка установлена',
        message: `Сборка «${created.build.name}» (${created.build.gameVersion}) успешно установлена!`,
      });
      return true;
    }

    const fileName = path.basename(filePath);
    const choice = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Применить настройки', 'Отмена'],
      defaultId: 0,
      cancelId: 1,
      title: 'Импорт настроек RichLauncher',
      message: `Применить профиль настроек «${fileName}»?`,
      detail: 'Будут обновлены тема оформления, параметры запуска, выделение RAM и эталон управления options.txt.',
    });

    if (choice.response !== 0) return false;
    const res = await importRichSettings(filePath);
    log.info(`Импортированы настройки из ${fileName}`);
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
