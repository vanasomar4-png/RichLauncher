'use strict';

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
