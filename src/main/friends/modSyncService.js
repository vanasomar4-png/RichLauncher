'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createGameLayout } = require('../minecraft/gameLayout');
const { resolveInstanceName } = require('../builds/buildsService');
const { createLogger } = require('../core/logger');
const log = createLogger('modSync');

function sha1File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function getModsDir(settings) {
  if (!settings?.selectedVersionId) return null;
  const instanceName = await resolveInstanceName(settings);
  const instanceDir = createGameLayout(settings.gameDirectory).instanceDirectory(instanceName);
  return path.join(instanceDir, 'mods');
}

async function listLocalModsWithHashes(settings) {
  const modsDir = await getModsDir(settings);
  if (!modsDir || !fs.existsSync(modsDir)) return [];
  const entries = await fsp.readdir(modsDir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
    try {
      const sha1 = await sha1File(path.join(modsDir, entry.name));
      result.push({ fileName: entry.name, sha1 });
    } catch {}
  }
  return result;
}

async function downloadModBySha1(sha1, targetDir, fallbackName) {
  const metaRes = await fetch(`https://api.modrinth.com/v2/version_file/${sha1}?algorithm=sha1`, {
    headers: { 'User-Agent': 'RichLauncher/1.6' },
  });
  if (!metaRes.ok) return false;
  const versionData = await metaRes.json();
  const fileObj = (versionData.files || []).find((f) => f.hashes?.sha1 === sha1) || versionData.files?.[0];
  if (!fileObj?.url) return false;
  const fileRes = await fetch(fileObj.url, { headers: { 'User-Agent': 'RichLauncher/1.6' } });
  if (!fileRes.ok) return false;
  const buf = Buffer.from(await fileRes.arrayBuffer());
  const destName = fileObj.filename || fallbackName;
  await fsp.writeFile(path.join(targetDir, destName), buf);
  return true;
}

/** Syncs active mods folder with host friend's mod list (downloads missing from Modrinth, disables extra). */
async function syncModsWithFriend(settings, friendMods) {
  if (!Array.isArray(friendMods) || friendMods.length === 0) return { downloaded: 0, disabled: 0 };
  const modsDir = await getModsDir(settings);
  if (!modsDir) return { downloaded: 0, disabled: 0 };
  await fsp.mkdir(modsDir, { recursive: true });
  const localMods = await listLocalModsWithHashes(settings);
  const localByHash = new Map(localMods.map((m) => [m.sha1, m]));
  const friendHashes = new Set(friendMods.map((m) => m.sha1));
  let disabled = 0;
  for (const local of localMods) {
    if (!friendHashes.has(local.sha1)) {
      const src = path.join(modsDir, local.fileName);
      const dst = path.join(modsDir, `${local.fileName}.disabled`);
      await fsp.rename(src, dst).catch(() => {});
      disabled++;
    }
  }
  let downloaded = 0;
  for (const fMod of friendMods) {
    if (!localByHash.has(fMod.sha1)) {
      // Re-enable if already disabled locally
      const disabledPath = path.join(modsDir, `${fMod.fileName}.disabled`);
      if (fs.existsSync(disabledPath)) {
        await fsp.rename(disabledPath, path.join(modsDir, fMod.fileName)).catch(() => {});
        downloaded++;
        continue;
      }
      const ok = await downloadModBySha1(fMod.sha1, modsDir, fMod.fileName).catch(() => false);
      if (ok) downloaded++;
    }
  }
  if (downloaded > 0 || disabled > 0) {
    log.info(`Синхронизация модов с другом: скачано ${downloaded}, временно отключено ${disabled}`);
  }
  return { downloaded, disabled };
}

module.exports = { listLocalModsWithHashes, syncModsWithFriend };
