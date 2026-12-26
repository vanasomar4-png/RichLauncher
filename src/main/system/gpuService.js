'use strict';

const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createLogger } = require('../core/logger');

const execFileAsync = promisify(execFile);
const log = createLogger('gpu');
const PREFERENCES_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
/** The values Windows itself writes when a program is set to "Power saving" (1) or "High performance" (2). */
const VALUES = { power: 'GpuPreference=1;', high: 'GpuPreference=2;' };

/** Video cards installed in the computer (Windows only). */
async function listGpus() {
  if (process.platform !== 'win32') {
    return [];
  }
  const script = 'Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion | ConvertTo-Json -Compress';
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 15000,
  });
  const parsed = JSON.parse(stdout.trim() || '[]');
  return (Array.isArray(parsed) ? parsed : [parsed])
    .filter((gpu) => gpu && gpu.Name)
    .map((gpu) => ({
      name: String(gpu.Name),
      memoryMb: gpu.AdapterRAM > 0 ? Math.round(gpu.AdapterRAM / 1048576) : null,
      driver: gpu.DriverVersion ? String(gpu.DriverVersion) : null,
    }));
}

/**
 * Tells Windows which video card the game's Java should use: the same registry value that
 * Settings -> Display -> Graphics writes. "windows" leaves whatever the user set there.
 */
async function applyGpuPreference(javaPath, preference, onLog = () => {}) {
  const value = VALUES[preference];
  if (process.platform !== 'win32' || !value || !javaPath) {
    return false;
  }
  const directory = path.dirname(javaPath);
  const targets = [...new Set([javaPath, path.join(directory, 'java.exe'), path.join(directory, 'javaw.exe')])];
  for (const target of targets) {
    await execFileAsync('reg.exe', ['add', PREFERENCES_KEY, '/v', target, '/t', 'REG_SZ', '/d', value, '/f'], { windowsHide: true, timeout: 10000 });
  }
  log.info(`Видеокарта для Java: ${preference === 'high' ? 'дискретная' : 'встроенная'} (${javaPath})`);
  onLog(`Видеокарта для игры: ${preference === 'high' ? 'высокая производительность (дискретная)' : 'экономия энергии (встроенная)'}`);
  return true;
}

module.exports = { listGpus, applyGpuPreference };
