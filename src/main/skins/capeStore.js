'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { getAppPaths } = require('../core/paths');
const { normalizeUuid } = require('./skinStore');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function capePath(uuid) {
  return path.join(getAppPaths().root, 'capes', `${normalizeUuid(uuid)}.png`);
}

async function loadCape(uuid) {
  try {
    const p = capePath(uuid);
    if (!fs.existsSync(p)) return null;
    const buf = await fsp.readFile(p);
    if (buf.length < 32 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
    return buf;
  } catch {
    return null;
  }
}

async function saveCape(uuid, pngBuffer) {
  if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length < 32 || !pngBuffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Файл плаща должен быть корректным PNG-изображением (64x32 или 128x64).');
  }
  if (pngBuffer.length > 512 * 1024) {
    throw new Error('Размер плаща не должен превышать 512 КБ.');
  }
  const p = capePath(uuid);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, pngBuffer);
  return true;
}

async function removeCape(uuid) {
  try {
    await fsp.unlink(capePath(uuid));
  } catch {}
  return true;
}

module.exports = { loadCape, saveCape, removeCape };
