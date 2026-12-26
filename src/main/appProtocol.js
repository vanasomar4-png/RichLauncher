'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createLogger } = require('./core/logger');

const APP_SCHEME = 'app';
const PROJECT_ROOT = path.join(__dirname, '..', '..');
/** Only these project folders may be served to the renderer. */
const SERVED_FOLDERS = ['src/renderer', 'src/assets', 'assets'];
const log = createLogger('protocol');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

/** URL of a renderer page or asset, for example appUrl('src/renderer/index.html'). */
function appUrl(relativePath) {
  return `${APP_SCHEME}://app/${relativePath}`;
}

/**
 * Serves project files as app://app/<path> directly via fs (works inside app.asar in packaged .exe).
 */
function registerAppProtocol(protocol) {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    let relativePath;
    try {
      relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      return new Response('Not found', { status: 404 });
    }

    let absolutePath = path.join(PROJECT_ROOT, relativePath);
    // Fallback: if "assets/..." is requested inside packaged app where files live under "src/assets/..."
    if (!fs.existsSync(absolutePath) && relativePath.startsWith('assets/')) {
      const altPath = path.join(PROJECT_ROOT, 'src', relativePath);
      if (fs.existsSync(altPath)) {
        absolutePath = altPath;
        relativePath = `src/${relativePath}`;
      }
    }

    const normalized = path.relative(PROJECT_ROOT, absolutePath).split(path.sep).join('/');
    const allowed = SERVED_FOLDERS.some((folder) => normalized.startsWith(`${folder}/`));
    if (!allowed) {
      log.warn(`Запрещённый путь: ${relativePath}`);
      return new Response('Not found', { status: 404 });
    }

    try {
      const data = await fsp.readFile(absolutePath);
      const ext = path.extname(absolutePath).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

module.exports = { registerAppProtocol, appUrl, APP_SCHEME };