'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { nativeImage } = require('electron');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

async function getScreenshotsDir(settings) {
  if (!settings?.selectedVersionId) return null;
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  return path.join(instanceDir, 'screenshots');
}

function assertSafeFileName(fileName) {
  if (typeof fileName !== 'string' || !fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    throw new Error('Некорректное имя файла скриншота.');
  }
}

async function listScreenshots(settings) {
  const dir = await getScreenshotsDir(settings);
  if (!dir || !fs.existsSync(dir)) {
    return { directory: dir, items: [] };
  }

  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const items = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!IMAGE_EXT.has(ext)) continue;

    const fullPath = path.join(dir, entry.name);
    try {
      const stat = await fsp.stat(fullPath);
      const img = nativeImage.createFromPath(fullPath);
      const size = img.getSize();
      const thumb = img.isEmpty() ? null : img.resize({ width: 420 }).toDataURL();
      items.push({
        fileName: entry.name,
        fullPath,
        sizeBytes: stat.size,
        createdAt: stat.mtimeMs,
        width: size.width,
        height: size.height,
        previewDataUrl: thumb,
      });
    } catch {}
  }

  items.sort((a, b) => b.createdAt - a.createdAt);
  return { directory: dir, items };
}

async function removeScreenshot(settings, fileName) {
  assertSafeFileName(fileName);
  const dir = await getScreenshotsDir(settings);
  if (!dir) throw new Error('Сборка не выбрана.');
  await fsp.rm(path.join(dir, fileName), { force: true });
  return true;
}

async function exportScreenshot(settings, fileName, targetPath) {
  assertSafeFileName(fileName);
  const dir = await getScreenshotsDir(settings);
  if (!dir) throw new Error('Сборка не выбрана.');
  await fsp.copyFile(path.join(dir, fileName), targetPath);
  return { filePath: targetPath };
}

module.exports = { listScreenshots, removeScreenshot, exportScreenshot };
