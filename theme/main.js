'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, nativeImage } = require('electron');

let mainWin = null;

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1160,
    height: 740,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#070d0b',
    title: 'RichLauncher Theme Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.loadFile(path.join(__dirname, 'index.html'));
}

ipcMain.handle('win:minimize', () => mainWin?.minimize());
ipcMain.handle('win:close', () => mainWin?.close());

ipcMain.handle('theme:save', async (_event, themeObj) => {
  const safeName = String(themeObj?.name || 'CustomTheme').replace(/[^a-zA-Zа-яА-Я0-9_-]/g, '_');
  const res = await dialog.showSaveDialog(mainWin, {
    title: 'Сохранить тему RichLauncher (.richtheme)',
    defaultPath: `${safeName}.richtheme`,
    filters: [{ name: 'Тема RichLauncher (*.richtheme)', extensions: ['richtheme'] }],
  });
  if (res.canceled || !res.filePath) return null;

  const payload = {
    format: 'richlauncher-theme-v1',
    createdWith: 'RichLauncher Theme Studio 1.0.0',
    exportedAt: new Date().toISOString(),
    ...themeObj,
  };
  await fsp.writeFile(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
  return res.filePath;
});

ipcMain.handle('theme:open', async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: 'Открыть тему (.richtheme)',
    properties: ['openFile'],
    filters: [{ name: 'Тема RichLauncher (*.richtheme)', extensions: ['richtheme'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const raw = await fsp.readFile(res.filePaths[0], 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed?.format !== 'richlauncher-theme-v1') {
    throw new Error('Этот файл не является темой RichLauncher (.richtheme).');
  }
  return parsed;
});

ipcMain.handle('theme:pickBackground', async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: 'Выберите фоновые обои для темы',
    properties: ['openFile'],
    filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  let img = nativeImage.createFromPath(res.filePaths[0]);
  if (img.isEmpty()) throw new Error('Не удалось прочитать картинку.');
  const size = img.getSize();
  if (size.width > 1920) img = img.resize({ width: 1920 });
  return `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}`;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
