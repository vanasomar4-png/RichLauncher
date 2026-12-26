'use strict';
const fs = require('fs');
const path = require('path');

const channelsPath = 'D:\\RichLauncher_Base_130\\src\\shared\\channels.js';
let ch = fs.readFileSync(channelsPath, 'utf8');
if (!ch.includes('exportBuild')) {
  ch = ch.replace("select: 'builds:select',", "select: 'builds:select',\n    exportBuild: 'builds:export',\n    importBuild: 'builds:import',");
}
if (!ch.includes('screenshots')) {
  ch = ch.replace("removeWorld: 'content:remove-world',", "removeWorld: 'content:remove-world',\n    screenshots: 'content:screenshots',\n    removeScreenshot: 'content:remove-screenshot',\n    exportScreenshot: 'content:export-screenshot',");
}
fs.writeFileSync(channelsPath, ch, 'utf8');
console.log('[OK] channels.js обновлён');

const preloadPath = 'D:\\RichLauncher_Base_130\\src\\preload\\preload.js';
let pr = fs.readFileSync(preloadPath, 'utf8');
if (!pr.includes('exportBuild')) {
  pr = pr.replace("select: (id) => invoke(CHANNELS.builds.select, id),", "select: (id) => invoke(CHANNELS.builds.select, id),\n    exportBuild: (id) => invoke(CHANNELS.builds.exportBuild, id),\n    importBuild: () => invoke(CHANNELS.builds.importBuild),");
}
if (!pr.includes('screenshots')) {
  pr = pr.replace("removeWorld: (folderName) => invoke(CHANNELS.content.removeWorld, folderName),", "removeWorld: (folderName) => invoke(CHANNELS.content.removeWorld, folderName),\n    screenshots: () => invoke(CHANNELS.content.screenshots),\n    removeScreenshot: (fileName) => invoke(CHANNELS.content.removeScreenshot, fileName),\n    exportScreenshot: (fileName) => invoke(CHANNELS.content.exportScreenshot, fileName),");
}
fs.writeFileSync(preloadPath, pr, 'utf8');
console.log('[OK] preload.js обновлён');