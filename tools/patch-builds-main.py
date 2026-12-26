import os, re, sys
src = r'D:\RichLauncher_Base_130\source\src'
main = os.path.join(src, 'main')

def read(path):
    raw = open(path, 'rb').read().decode('utf-8')
    return '\r\n' in raw, raw.replace('\r\n', '\n')

def write(path, text, crlf=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('wrote', os.path.relpath(path, src))

def patch(rel, pairs):
    path = os.path.join(src, rel)
    crlf, text = read(path)
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:90]!r}')
        text = text.replace(old, new)
    write(path, text, crlf)

# ---------------- buildsService ----------------
write(os.path.join(main, 'builds', 'buildsService.js'), r"""'use strict';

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

const log = createLogger('builds');
const MAX_BUILDS = 10;
const MAX_NAME_LENGTH = 24;
const BUILD_ID_PATTERN = /^build-[a-f0-9]{8}$/;
const queue = new SerialQueue();

const buildsFile = () => path.join(getAppPaths().root, 'custom-builds.json');

async function readBuilds() {
  const data = await readJsonFile(buildsFile(), null);
  const list = Array.isArray(data?.builds) ? data.builds : [];
  return list.filter((build) => build && BUILD_ID_PATTERN.test(build.id) && typeof build.name === 'string' && typeof build.versionId === 'string');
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
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!name) {
    throw new Error('Введите название сборки.');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`Название сборки не длиннее ${MAX_NAME_LENGTH} символов.`);
  }
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
    throw new Error('В названии нельзя использовать символы < > : " / \\ | ? *');
  }
  return name;
}

function assertGameVersion(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._ +-]{1,40}$/.test(value)) {
    throw new Error('Некорректная версия Minecraft.');
  }
  return value;
}

/** Creates a build: installs its Minecraft version and loader, makes its own game folder and selects it. */
function createBuild(settings, request = {}) {
  return queue.run(async () => {
    const name = cleanName(request.name);
    const loader = request.loader === 'vanilla' ? 'vanilla' : LOADERS.find((entry) => entry === request.loader);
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

    const build = {
      id: `build-${crypto.randomBytes(4).toString('hex')}`,
      name,
      versionId,
      gameVersion,
      loader,
      createdAt: new Date().toISOString(),
    };
    await fsp.mkdir(createGameLayout(settings.gameDirectory).instanceDirectory(build.id), { recursive: true });
    await writeBuilds([...builds, build]);
    const updated = await updateSettings({ selectedVersionId: versionId, selectedBuildId: build.id });
    log.info(`Сборка «${name}» создана: ${versionId}`);
    return { build, settings: updated };
  });
}

/** Deletes a build with its game folder (mods, worlds, options). World backups stay in the backups folder. */
function removeBuild(settings, id) {
  return queue.run(async () => {
    assertBuildId(id);
    const builds = await readBuilds();
    const build = builds.find((entry) => entry.id === id);
    if (!build) {
      throw new Error('Сборка не найдена.');
    }
    await fsp.rm(createGameLayout(settings.gameDirectory).instanceDirectory(id), { recursive: true, force: true });
    await writeBuilds(builds.filter((entry) => entry.id !== id));
    const updated = settings.selectedBuildId === id ? await updateSettings({ selectedBuildId: null }) : settings;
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

/** The selected custom build, or null when a plain version is selected. */
async function getSelectedBuild(settings) {
  if (!settings.selectedBuildId) {
    return null;
  }
  const build = (await readBuilds()).find((entry) => entry.id === settings.selectedBuildId);
  return build && build.versionId === settings.selectedVersionId ? build : null;
}

/** Name of the game folder under instances\: the build's id, or the version id for a plain version. */
async function resolveInstanceName(settings, versionId = settings.selectedVersionId) {
  const build = await getSelectedBuild(settings);
  return build && build.versionId === versionId ? build.id : versionId;
}

module.exports = { MAX_BUILDS, listBuilds, createBuild, removeBuild, selectBuild, getSelectedBuild, resolveInstanceName };
""")

# ---------------- world backups ----------------
write(os.path.join(main, 'builds', 'worldBackup.js'), r"""'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { getAppPaths } = require('../core/paths');
const { readJsonFile, writeJsonFileAtomic } = require('../core/jsonFile');
const { createLogger } = require('../core/logger');

const execFileAsync = promisify(execFile);
const log = createLogger('world-backup');
const STATE_FILE = '.state.json';

/** Windows ships bsdtar as tar.exe: it writes zip and streams, so big worlds do not fill the memory. */
function tarExecutable() {
  return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
}

const safeName = (name) => String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');

function backupsDirectory(instanceName) {
  return path.join(getAppPaths().root, 'backups', safeName(instanceName));
}

function stamp(date = new Date()) {
  const two = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}_${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}`;
}

/**
 * Saves every world of the game folder that changed since its last backup into a zip.
 * Runs before the game starts, so a world is never copied while the game writes to it.
 */
async function backupWorlds({ layout, settings, instanceName, onLog = () => {} }) {
  if (!settings.backupWorlds) {
    return { backedUp: 0 };
  }
  const savesDirectory = path.join(layout.instanceDirectory(instanceName), 'saves');
  let entries;
  try {
    entries = await fsp.readdir(savesDirectory, { withFileTypes: true });
  } catch {
    return { backedUp: 0 };
  }
  const root = backupsDirectory(instanceName);
  const statePath = path.join(root, STATE_FILE);
  const state = (await readJsonFile(statePath, null)) ?? {};
  const keep = Math.max(1, Math.min(20, Number(settings.backupKeep) || 5));
  let backedUp = 0;

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) {
      continue;
    }
    let levelStat;
    try {
      levelStat = await fsp.stat(path.join(savesDirectory, entry.name, 'level.dat'));
    } catch {
      continue; // not a world
    }
    const changedAt = Math.floor(levelStat.mtimeMs);
    if (state[entry.name] === changedAt) {
      continue; // nothing new since the last copy
    }
    const target = path.join(root, safeName(entry.name));
    const zipPath = path.join(target, `${stamp()}.zip`);
    try {
      await fsp.mkdir(target, { recursive: true });
      onLog(`Резервная копия мира «${entry.name}»…`);
      await execFileAsync(tarExecutable(), ['-a', '-c', '-f', zipPath, '-C', savesDirectory, entry.name], {
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        timeout: 15 * 60 * 1000,
      });
      state[entry.name] = changedAt;
      backedUp += 1;
      const zips = (await fsp.readdir(target)).filter((file) => file.endsWith('.zip')).sort().reverse();
      for (const old of zips.slice(keep)) {
        await fsp.rm(path.join(target, old), { force: true });
      }
    } catch (error) {
      log.warn(`Копия мира ${entry.name} не сделана: ${error.message}`);
      onLog(`Не удалось сохранить копию мира «${entry.name}»: ${error.message}`);
      await fsp.rm(zipPath, { force: true }).catch(() => {});
    }
  }
  if (backedUp > 0) {
    try {
      await fsp.mkdir(root, { recursive: true });
      await writeJsonFileAtomic(statePath, state);
    } catch {
      // The marker only avoids repeating a copy: losing it is harmless.
    }
    onLog(`Резервные копии миров готовы: ${backedUp}.`);
  }
  return { backedUp };
}

async function ensureBackupsDirectory(instanceName) {
  const directory = backupsDirectory(instanceName);
  await fsp.mkdir(directory, { recursive: true });
  return directory;
}

module.exports = { backupWorlds, backupsDirectory, ensureBackupsDirectory };
""")

# ---------------- IPC ----------------
write(os.path.join(main, 'ipc', 'buildsIpc.js'), r"""'use strict';

const { CHANNELS } = require('../../shared/channels');
const settingsService = require('../settings/settingsService');
const buildsService = require('../builds/buildsService');

/** Handlers for the custom builds (up to ten, each with its own game folder). */
function registerBuildsHandlers(handle) {
  handle(CHANNELS.builds.list, () => buildsService.listBuilds());
  handle(CHANNELS.builds.create, async (_event, request) => buildsService.createBuild(await settingsService.getSettings(), request ?? {}));
  handle(CHANNELS.builds.remove, async (_event, id) => buildsService.removeBuild(await settingsService.getSettings(), id));
  handle(CHANNELS.builds.select, (_event, id) => buildsService.selectBuild(id));
}

module.exports = { registerBuildsHandlers };
""")

patch('shared/channels.js', [
    ("  content: Object.freeze({\n    context: 'content:context',",
     "  builds: Object.freeze({\n    list: 'builds:list',\n    create: 'builds:create',\n    remove: 'builds:remove',\n    select: 'builds:select',\n  }),\n  content: Object.freeze({\n    context: 'content:context',\n    backupsDirectory: 'content:backups-directory',"),
])
patch('preload/preload.js', [
    ("  content: {\n    context: () => invoke(CHANNELS.content.context),",
     "  builds: {\n    list: () => invoke(CHANNELS.builds.list),\n    create: (request) => invoke(CHANNELS.builds.create, request),\n    remove: (id) => invoke(CHANNELS.builds.remove, id),\n    select: (id) => invoke(CHANNELS.builds.select, id),\n  },\n  content: {\n    context: () => invoke(CHANNELS.content.context),\n    backupsDirectory: () => invoke(CHANNELS.content.backupsDirectory),"),
])
patch('main/ipc/registerIpcHandlers.js', [
    ("const { registerContentHandlers } = require('./contentIpc');",
     "const { registerContentHandlers } = require('./contentIpc');\nconst { registerBuildsHandlers } = require('./buildsIpc');"),
    ("  registerContentHandlers(handle);\n}", "  registerContentHandlers(handle);\n  registerBuildsHandlers(handle);\n}"),
])
patch('main/ipc/contentIpc.js', [
    ("const contentService = require('../content/contentService');",
     "const contentService = require('../content/contentService');\nconst { resolveInstanceName } = require('../builds/buildsService');\nconst { ensureBackupsDirectory } = require('../builds/worldBackup');"),
    ("  handle(CHANNELS.content.search,",
     "  handle(CHANNELS.content.backupsDirectory, async () => {\n    const settings = await settingsService.getSettings();\n    return settings.selectedVersionId ? ensureBackupsDirectory(await resolveInstanceName(settings)) : null;\n  });\n  handle(CHANNELS.content.search,"),
])

# ---------------- settings ----------------
patch('main/settings/settingsService.js', [
    ("    selectedVersionId: null,\n", "    selectedVersionId: null,\n    selectedBuildId: null,\n    backupWorlds: true,\n    backupKeep: 5,\n"),
    ("  if (typeof input.selectedVersionId === 'string' || input.selectedVersionId === null) {\n    result.selectedVersionId = input.selectedVersionId;\n  }",
     "  if (typeof input.selectedVersionId === 'string' || input.selectedVersionId === null) {\n    result.selectedVersionId = input.selectedVersionId;\n  }\n"
     "  if (input.selectedBuildId === null || (typeof input.selectedBuildId === 'string' && /^build-[a-f0-9]{8}$/.test(input.selectedBuildId))) {\n    result.selectedBuildId = input.selectedBuildId;\n  }\n"
     "  if (typeof input.backupWorlds === 'boolean') {\n    result.backupWorlds = input.backupWorlds;\n  }\n"
     "  result.backupKeep = intInRange(input.backupKeep, 1, 20, result.backupKeep);"),
])

# ---------------- game: own folder per build + backup before launch ----------------
patch('main/minecraft/gameService.js', [
    ("const { getLaunchSession } = require('../accounts/accountService');",
     "const { getLaunchSession } = require('../accounts/accountService');\nconst { resolveInstanceName } = require('../builds/buildsService');\nconst { backupWorlds } = require('../builds/worldBackup');"),
    ("    settings = await updateSettings({ selectedVersionId: versionId });",
     "    // A version picked from the list means a plain version, not one of the custom builds.\n    settings = await updateSettings({ selectedVersionId: versionId, selectedBuildId: null });"),
    ("  const layout = createGameLayout(settings.gameDirectory);\n  if (!(await isComplete(layout, versionId))) {",
     "  const layout = createGameLayout(settings.gameDirectory);\n  const instanceName = await resolveInstanceName(settings, versionId);\n  if (!(await isComplete(layout, versionId))) {"),
    ("${layout.instanceDirectory(versionId)}", "${layout.instanceDirectory(instanceName)}"),
    ("  const skinAgent = await prepareSkinAgent({ session, layout, versionId, onLog: pushLogLine });",
     "  // Worlds are copied before the game starts: it is the only moment when nothing writes to them.\n  await backupWorlds({ layout, settings, instanceName, onLog: pushLogLine }).catch((error) => log.warn(`Резервное копирование не удалось: ${error.message}`));\n  const skinAgent = await prepareSkinAgent({ session, layout, versionId, onLog: pushLogLine });"),
    ("    child = await startGameProcess({\n      versionId,\n      layout,",
     "    child = await startGameProcess({\n      versionId,\n      instanceName,\n      layout,"),
])
patch('main/minecraft/gameLauncher.js', [
    ("async function startGameProcess({ versionId, layout, settings, session, runtime, agentArguments = [], extraEnv = {}, joinAddress = null, onLog }) {",
     "async function startGameProcess({ versionId, instanceName = null, layout, settings, session, runtime, agentArguments = [], extraEnv = {}, joinAddress = null, onLog }) {"),
    ("  const gameDirectory = layout.instanceDirectory(versionId);", "  const gameDirectory = layout.instanceDirectory(instanceName ?? versionId);"),
    ("prepareLegacyHome({ layout, versionId, mainClass, gameArguments: game });", "prepareLegacyHome({ layout, versionId, instanceName: instanceName ?? versionId, mainClass, gameArguments: game });"),
])
patch('main/minecraft/legacyGameHome.js', [
    ("async function prepareLegacyHome({ layout, versionId, mainClass, gameArguments }) {", "async function prepareLegacyHome({ layout, versionId, instanceName = versionId, mainClass, gameArguments }) {"),
    ("  const home = layout.legacyHomeDirectory(versionId);", "  const home = layout.legacyHomeDirectory(instanceName);"),
    ("ensureLink(linkPath, layout.instanceDirectory(versionId))", "ensureLink(linkPath, layout.instanceDirectory(instanceName))"),
])

# ---------------- mods and content use the build's own folder ----------------
patch('main/mods/modsService.js', [
    ("const { createGameLayout }", "const { resolveInstanceName } = require('../builds/buildsService');\nconst { createGameLayout }"),
    ("    gameVersion: descriptor?.inheritsFrom ?? versionId,\n    detectedLoader: detectLoader(descriptor, versionId),\n    modsDirectory: modsDirectoryFor(layout, versionId),",
     "    instanceName,\n    gameVersion: descriptor?.inheritsFrom ?? versionId,\n    detectedLoader: detectLoader(descriptor, versionId),\n    modsDirectory: modsDirectoryFor(layout, instanceName),"),
    ("  const descriptor = await readJsonFile(layout.versionJsonPath(versionId), null);\n  return {\n    versionId,",
     "  const descriptor = await readJsonFile(layout.versionJsonPath(versionId), null);\n  const instanceName = await resolveInstanceName(settings, versionId);\n  return {\n    versionId,"),
    ("    versionId: build.versionId,\n    modsDirectory: build.modsDirectory,", "    versionId: build.versionId,\n    instanceName: build.instanceName,\n    modsDirectory: build.modsDirectory,"),
    ("    registry: await readRegistry(layout, build.versionId),", "    registry: await readRegistry(layout, build.instanceName),"),
    ("  await updateRegistry(context.layout, context.versionId, (mods) => {", "  await updateRegistry(context.layout, context.instanceName, (mods) => {"),
    ("  const registry = await readRegistry(createGameLayout(settings.gameDirectory), build.versionId);", "  const registry = await readRegistry(createGameLayout(settings.gameDirectory), build.instanceName);"),
    ("  await updateRegistry(createGameLayout(settings.gameDirectory), build.versionId, (mods) => {", "  await updateRegistry(createGameLayout(settings.gameDirectory), build.instanceName, (mods) => {"),
])
patch('main/content/contentService.js', [
    ("createGameLayout(settings.gameDirectory).instanceDirectory(versionId);", "createGameLayout(settings.gameDirectory).instanceDirectory(build.instanceName ?? versionId);"),
])
print('MAIN SIDE DONE')
