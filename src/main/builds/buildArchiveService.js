'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { createGameLayout } = require('../minecraft/gameLayout');
const buildsService = require('./buildsService');

const ALL_DIRS = ['mods', 'config', 'resourcepacks', 'shaderpacks'];
const ALL_FILES = ['options.txt', 'servers.dat', 'richlauncher-mods.json'];
const MANIFEST_NAME = 'richlauncher-build.json';

function isSafeSubPath(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase);
}

async function exportBuildArchive(settings, buildId, targetZipPath, options = {}) {
  const builds = await buildsService.listBuilds();
  const build = builds.find((b) => b.id === buildId);
  if (!build) {
    throw new Error('Сборка не найдена.');
  }
  const dirsToPack =
    Array.isArray(options.dirs) && options.dirs.length > 0
      ? ALL_DIRS.filter((d) => options.dirs.includes(d))
      : ALL_DIRS;
  const includeOptions = options.includeOptions !== false;
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(build.id);
  const zip = new AdmZip();
  const manifest = {
    format: 'richlauncher-build-v1',
    name: build.name,
    description: build.description || '',
    icon: build.icon || 'preset:crafting-table',
    gameVersion: build.gameVersion,
    loader: build.loader || 'vanilla',
    versionId: build.versionId,
    exportedAt: new Date().toISOString(),
  };
  zip.addFile(MANIFEST_NAME, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

  for (const dirName of dirsToPack) {
    const fullDir = path.join(instanceDir, dirName);
    if (fs.existsSync(fullDir)) {
      zip.addLocalFolder(fullDir, dirName);
    }
  }
  for (const fileName of ALL_FILES) {
    if (!includeOptions && (fileName === 'options.txt' || fileName === 'servers.dat')) continue;
    const fullFile = path.join(instanceDir, fileName);
    if (fs.existsSync(fullFile)) {
      zip.addLocalFile(fullFile);
    }
  }
  await fsp.mkdir(path.dirname(targetZipPath), { recursive: true });
  zip.writeZip(targetZipPath);
  return { filePath: targetZipPath, buildName: build.name };
}

async function importBuildArchive(settings, sourceZipPath) {
  const zip = new AdmZip(sourceZipPath);
  const manifestEntry = zip.getEntry(MANIFEST_NAME);
  if (!manifestEntry) {
    throw new Error('В архиве не найден файл richlauncher-build.json. Это не сборка .richpack.');
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
  } catch {
    throw new Error('Файл richlauncher-build.json внутри архива повреждён.');
  }
  const gameVersion = String(manifest.gameVersion || '').trim();
  const loader = String(manifest.loader || 'vanilla').trim().toLowerCase();
  if (!gameVersion) {
    throw new Error('В манифесте сборки не указана версия Minecraft.');
  }

  const existing = await buildsService.listBuilds();
  const existingNames = new Set(existing.map((b) => b.name.toLowerCase()));
  const forbidden = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
  const rawName = String(manifest.name || path.basename(sourceZipPath, path.extname(sourceZipPath)));
  const baseName =
    Array.from(rawName)
      .filter((ch) => !forbidden.has(ch) && ch.charCodeAt(0) >= 32)
      .join('')
      .trim()
      .slice(0, 28) || 'Сборка';

  let finalName = baseName;
  let counter = 2;
  while (existingNames.has(finalName.toLowerCase())) {
    finalName = `${baseName.slice(0, 27)} ${counter++}`;
  }

  const created = await buildsService.createBuild(settings, {
    name: finalName,
    description: manifest.description || '',
    icon: manifest.icon || 'preset:crafting-table',
    gameVersion,
    loader,
  });

  const instanceDir = createGameLayout(created.settings.gameDirectory).instanceDirectory(
    created.build.id
  );
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory || entry.entryName === MANIFEST_NAME) continue;
    const normalized = entry.entryName.split('\\').join('/').replace(/^\/+/, '');
    if (!normalized || normalized.includes('..')) continue;
    const topFolder = normalized.split('/')[0];
    if (!ALL_DIRS.includes(topFolder) && !ALL_FILES.includes(normalized)) continue;
    const destPath = path.join(instanceDir, normalized);
    if (!isSafeSubPath(instanceDir, destPath)) continue;
    await fsp.mkdir(path.dirname(destPath), { recursive: true });
    await fsp.writeFile(destPath, entry.getData());
  }
  return created;
}

module.exports = { exportBuildArchive, importBuildArchive };