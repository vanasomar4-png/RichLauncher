'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { getAppPaths } = require('../core/paths');
const { readJsonFile, writeJsonFileAtomic } = require('../core/jsonFile');
const { SerialQueue } = require('../core/serialQueue');
const { createLogger } = require('../core/logger');
const { createGameLayout } = require('../minecraft/gameLayout');
const { updateSettings } = require('../settings/settingsService');
const versionService = require('../minecraft/versionService');
const { LOADERS } = require('../minecraft/loaderService');
const { downloadFile } = require('../core/fileDownloader');

const log = createLogger('builds');
const MAX_BUILDS = 50;
const MAX_NAME_LENGTH = 32;
const BUILD_ID_PATTERN = new RegExp('^build-[a-f0-9]{8}$');
const FORBIDDEN_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
const queue = new SerialQueue();

const buildsFile = () => path.join(getAppPaths().root, 'custom-builds.json');
const buildIconsDir = () => path.join(getAppPaths().root, 'build-icons');

async function readBuilds() {
  const data = await readJsonFile(buildsFile(), null);
  const list = Array.isArray(data?.builds) ? data.builds : [];
  return list.filter(
    (build) =>
      build &&
      BUILD_ID_PATTERN.test(build.id) &&
      typeof build.name === 'string' &&
      typeof build.versionId === 'string'
  );
}

function writeBuilds(builds) {
  return writeJsonFileAtomic(buildsFile(), { builds });
}

function listBuilds() {
  return readBuilds();
}

function assertBuildId(id) {
  if (typeof id !== 'string' || !BUILD_ID_PATTERN.test(id)) {
    throw new Error('Некорректный идентификатор сборки.');
  }
  return id;
}

function cleanName(value) {
  const name = String(value ?? '').split(/\s+/).join(' ').trim();
  if (!name) {
    throw new Error('Введите название сборки.');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`Название сборки не длиннее ${MAX_NAME_LENGTH} символов.`);
  }
  for (const ch of name) {
    if (FORBIDDEN_CHARS.has(ch) || ch.charCodeAt(0) < 32) {
      throw new Error('В названии нельзя использовать символы < > : " / \\ | ? *');
    }
  }
  return name;
}

function assertGameVersion(value) {
  const v = String(value ?? '');
  if (!v || v.length > 40) {
    throw new Error('Некорректная версия Minecraft.');
  }
  return v;
}

async function saveBuildIcon(buildId, iconInput) {
  if (!iconInput || typeof iconInput !== 'string') return '';
  if (iconInput.startsWith('preset:')) return iconInput;
  if (iconInput.startsWith('data:image/')) {
    const semiIdx = iconInput.indexOf(';base64,');
    if (semiIdx === -1) return '';
    const mime = iconInput.slice(5, semiIdx).toLowerCase();
    const b64 = iconInput.slice(semiIdx + 8);
    const ext =
      mime === 'image/jpeg' || mime === 'image/jpg'
        ? 'jpg'
        : mime === 'image/webp'
          ? 'webp'
          : 'png';
    await fsp.mkdir(buildIconsDir(), { recursive: true });
    const dest = path.join(buildIconsDir(), `${buildId}.${ext}`);
    await fsp.writeFile(dest, Buffer.from(b64, 'base64'));
    return iconInput;
  }
  if (fs.existsSync(iconInput)) {
    const ext = path.extname(iconInput).toLowerCase().replace('.', '') || 'png';
    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/png';
    const buf = await fsp.readFile(iconInput);
    await fsp.mkdir(buildIconsDir(), { recursive: true });
    await fsp.writeFile(path.join(buildIconsDir(), `${buildId}.${ext}`), buf);
    return `data:${mime};base64,${buf.toString('base64')}`;
  }
  return '';
}

function createBuild(settings, request = {}) {
  return queue.run(async () => {
    const name = cleanName(request.name);
    const loader =
      request.loader === 'vanilla'
        ? 'vanilla'
        : LOADERS.find((entry) => entry === request.loader);
    if (!loader) {
      throw new Error('Неизвестный загрузчик.');
    }
    const gameVersion = assertGameVersion(request.gameVersion);
    const builds = await readBuilds();
    if (builds.length >= MAX_BUILDS) {
      throw new Error(`Можно создать не больше ${MAX_BUILDS} сборок. Удалите ненужную.`);
    }
    if (builds.some((build) => build.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Сборка с таким названием уже есть.');
    }

    let versionId = gameVersion;
    if (loader === 'vanilla') {
      await versionService.ensureVersionInstalled(gameVersion, settings);
    } else {
      versionId = await versionService.installLoaderVersion(loader, gameVersion, settings);
    }

    const id = `build-${crypto.randomBytes(4).toString('hex')}`;
    const icon = await saveBuildIcon(id, request.icon || 'preset:crafting-table');
    const description = String(request.description ?? '').trim().slice(0, 140);

    const build = {
      id,
      name,
      description,
      icon: icon || 'preset:crafting-table',
      versionId,
      gameVersion,
      loader,
      createdAt: new Date().toISOString(),
    };
    await fsp.mkdir(createGameLayout(settings.gameDirectory).instanceDirectory(build.id), {
      recursive: true,
    });
    await writeBuilds([...builds, build]);
    const updated = await updateSettings({
      selectedVersionId: versionId,
      selectedBuildId: build.id,
    });
    log.info(`Сборка «${name}» создана: ${versionId}`);
    return { build, settings: updated };
  });
}

function updateBuild(id, patch = {}) {
  return queue.run(async () => {
    assertBuildId(id);
    const builds = await readBuilds();
    const index = builds.findIndex((b) => b.id === id);
    if (index === -1) {
      throw new Error('Сборка не найдена.');
    }
    const current = builds[index];
    const next = { ...current };

    if (patch.name !== undefined) {
      const cleaned = cleanName(patch.name);
      if (builds.some((b) => b.id !== id && b.name.toLowerCase() === cleaned.toLowerCase())) {
        throw new Error('Сборка с таким названием уже есть.');
      }
      next.name = cleaned;
    }
    if (patch.description !== undefined) {
      next.description = String(patch.description ?? '').trim().slice(0, 140);
    }
    if (patch.icon !== undefined) {
      const savedIcon = await saveBuildIcon(id, patch.icon);
      if (savedIcon) next.icon = savedIcon;
    }

    builds[index] = next;
    await writeBuilds(builds);
    log.info(`Сборка «${next.name}» обновлена`);
    return next;
  });
}

function removeBuild(settings, id) {
  return queue.run(async () => {
    assertBuildId(id);
    const builds = await readBuilds();
    const build = builds.find((entry) => entry.id === id);
    if (!build) {
      throw new Error('Сборка не найдена.');
    }
    await fsp.rm(createGameLayout(settings.gameDirectory).instanceDirectory(id), {
      recursive: true,
      force: true,
    });
    await writeBuilds(builds.filter((entry) => entry.id !== id));
    const updated =
      settings.selectedBuildId === id
        ? await updateSettings({ selectedBuildId: null })
        : settings;
    log.info(`Сборка «${build.name}» удалена`);
    return { removed: id, settings: updated };
  });
}

async function selectBuild(id) {
  assertBuildId(id);
  const build = (await readBuilds()).find((entry) => entry.id === id);
  if (!build) {
    throw new Error('Сборка не найдена.');
  }
  return updateSettings({ selectedVersionId: build.versionId, selectedBuildId: build.id });
}

async function getSelectedBuild(settings) {
  if (!settings.selectedBuildId) {
    return null;
  }
  const build = (await readBuilds()).find((entry) => entry.id === settings.selectedBuildId);
  return build && build.versionId === settings.selectedVersionId ? build : null;
}

async function resolveInstanceName(settings, versionId = settings.selectedVersionId) {
  const build = await getSelectedBuild(settings);
  return build && build.versionId === versionId ? build.id : versionId;
}

function sha1File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function listBuildMods(settings, buildId) {
  assertBuildId(buildId);
  const builds = await readBuilds();
  const build = builds.find((b) => b.id === buildId);
  if (!build) throw new Error('Сборка не найдена.');

  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(buildId);
  const modsDir = path.join(instanceDir, 'mods');
  const registry = await readJsonFile(path.join(instanceDir, 'richlauncher-mods.json'), {
    mods: {},
  });
  const metaMap = registry?.mods || {};

  if (!fs.existsSync(modsDir)) return [];
  const entries = await fsp.readdir(modsDir, { withFileTypes: true });
  const result = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const lower = entry.name.toLowerCase();
    const isJar = lower.endsWith('.jar');
    const isDisabled = lower.endsWith('.jar.disabled');
    if (!isJar && !isDisabled) continue;

    const cleanJarName = isDisabled ? entry.name.slice(0, -9) : entry.name;
    const fullPath = path.join(modsDir, entry.name);
    const stat = await fsp.stat(fullPath);
    const meta = metaMap[cleanJarName] || {};

    result.push({
      fileName: entry.name,
      enabled: isJar,
      size: stat.size,
      title: meta.title || cleanJarName.slice(0, -4),
      iconUrl: meta.iconUrl || null,
      projectId: meta.projectId || null,
      versionNumber: meta.versionNumber || '',
    });
  }

  return result.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
}

async function toggleBuildMod(settings, buildId, fileName) {
  assertBuildId(buildId);
  const lower = String(fileName || '').toLowerCase();
  if (
    path.basename(fileName) !== fileName ||
    (!lower.endsWith('.jar') && !lower.endsWith('.jar.disabled'))
  ) {
    throw new Error('Некорректное имя файла мода.');
  }
  const modsDir = path.join(
    createGameLayout(settings.gameDirectory).instanceDirectory(buildId),
    'mods'
  );
  const oldPath = path.join(modsDir, fileName);
  if (!fs.existsSync(oldPath)) throw new Error('Файл мода не найден.');
  const newName = lower.endsWith('.disabled') ? fileName.slice(0, -9) : `${fileName}.disabled`;
  await fsp.rename(oldPath, path.join(modsDir, newName));
  return listBuildMods(settings, buildId);
}

async function removeBuildMod(settings, buildId, fileName) {
  assertBuildId(buildId);
  const lower = String(fileName || '').toLowerCase();
  if (
    path.basename(fileName) !== fileName ||
    (!lower.endsWith('.jar') && !lower.endsWith('.jar.disabled'))
  ) {
    throw new Error('Некорректное имя файла мода.');
  }
  const modsDir = path.join(
    createGameLayout(settings.gameDirectory).instanceDirectory(buildId),
    'mods'
  );
  const target = path.join(modsDir, fileName);
  if (fs.existsSync(target)) {
    await fsp.unlink(target);
  }
  return listBuildMods(settings, buildId);
}

async function updateBuildMods(settings, buildId) {
  assertBuildId(buildId);
  const builds = await readBuilds();
  const build = builds.find((b) => b.id === buildId);
  if (!build) throw new Error('Сборка не найдена.');
  if (!build.loader || build.loader === 'vanilla') {
    throw new Error('Для Vanilla-сборки нельзя обновлять моды.');
  }
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(buildId);
  const modsDir = path.join(instanceDir, 'mods');
  if (!fs.existsSync(modsDir)) return { updated: 0, checked: 0 };

  const entries = await fsp.readdir(modsDir, { withFileTypes: true });
  const hashToFile = new Map();
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
    const fullPath = path.join(modsDir, entry.name);
    const hash = await sha1File(fullPath);
    hashToFile.set(hash, { fileName: entry.name, fullPath });
  }
  if (hashToFile.size === 0) return { updated: 0, checked: 0 };

  const response = await fetch('https://api.modrinth.com/v2/version_files/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'RichLauncher/1.6.0' },
    body: JSON.stringify({
      hashes: Array.from(hashToFile.keys()),
      algorithm: 'sha1',
      loaders: [build.loader],
      game_versions: [build.gameVersion],
    }),
  });
  if (!response.ok) {
    throw new Error(`Modrinth вернул ошибку (${response.status}) при проверке обновлений.`);
  }
  const updatesMap = await response.json();
  const regPath = path.join(instanceDir, 'richlauncher-mods.json');
  const registry = await readJsonFile(regPath, { mods: {} });
  if (!registry.mods || typeof registry.mods !== 'object') registry.mods = {};

  let updatedCount = 0;
  for (const [oldHash, versionObj] of Object.entries(updatesMap)) {
    const local = hashToFile.get(oldHash);
    if (!local || !Array.isArray(versionObj?.files) || versionObj.files.length === 0) continue;
    const primaryFile = versionObj.files.find((f) => f.primary) || versionObj.files[0];
    if (!primaryFile?.url || !primaryFile?.filename) continue;
    if (primaryFile.hashes?.sha1 === oldHash) continue;

    const newPath = path.join(modsDir, primaryFile.filename);
    await downloadFile(primaryFile.url, newPath);
    if (local.fileName !== primaryFile.filename && fs.existsSync(local.fullPath)) {
      await fsp.unlink(local.fullPath);
    }
    const prevMeta = registry.mods[local.fileName] || {};
    delete registry.mods[local.fileName];
    registry.mods[primaryFile.filename] = {
      ...prevMeta,
      projectId: versionObj.project_id || prevMeta.projectId,
      versionId: versionObj.id,
      versionNumber: versionObj.version_number || '',
      installedAt: new Date().toISOString(),
    };
    updatedCount++;
  }
  await writeJsonFileAtomic(regPath, registry);
  return { updated: updatedCount, checked: hashToFile.size };
}

module.exports = {
  MAX_BUILDS,
  listBuilds,
  createBuild,
  updateBuild,
  removeBuild,
  selectBuild,
  getSelectedBuild,
  resolveInstanceName,
  listBuildMods,
  toggleBuildMod,
  removeBuildMod,
  updateBuildMods,
};