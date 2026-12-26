'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('themeStudio', {
  minimize: () => ipcRenderer.invoke('win:minimize'),
  close: () => ipcRenderer.invoke('win:close'),
  saveTheme: (data) => ipcRenderer.invoke('theme:save', data),
  openTheme: () => ipcRenderer.invoke('theme:open'),
  pickBackground: () => ipcRenderer.invoke('theme:pickBackground'),
});
