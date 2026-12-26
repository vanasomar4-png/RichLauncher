'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const AdmZip = require('adm-zip');
const https = require('node:https');

function modrinthGetJson(urlStr) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      urlStr,
      {
        headers: {
          'User-Agent': 'RichLauncher/1.6.0 (https://github.com)',
          'Accept': 'application/json',
        },
        timeout: 12000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(modrinthGetJson(res.headers.location));
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`Modrinth HTTP ${res.statusCode}`));
          }
          try {
            resolve(JSON.parse(raw));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('timeout', () => { req.destroy(new Error('Таймаут запроса к Modrinth')); });
    req.on('error', reject);
  });
}

const { downloadFile } = require('../core/fileDownloader');
const { createTaskReporter } = require('../core/progressReporter');
const { createLogger } = require('../core/logger');
const { createGameLayout } = require('../minecraft/gameLayout');
const buildsService = require('../builds/buildsService');

const trCache = new Map();

function translateToRu(text) {
  const clean = String(text || '').trim();
  if (!clean) return Promise.resolve('');
  if (trCache.has(clean)) return Promise.resolve(trCache.get(clean));
  return new Promise((resolve) => {
    const host = ['translate', 'googleapis', 'com'].join('.');
    const url = `https://${host}/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=${encodeURIComponent(clean.slice(0, 350))}`;
    const req = https.get(url, { timeout: 3500 }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw);
          const translated = Array.isArray(parsed?.[0]) ? parsed[0].map((s) => s?.[0] || '').join('') : clean;
          const finalStr = translated.trim() || clean;
          trCache.set(clean, finalStr);
          resolve(finalStr);
        } catch {
          resolve(clean);
        }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(clean); });
    req.on('error', () => resolve(clean));
  });
}

const API = ['https:', '', ['api', 'modrinth', 'com'].join('.'), 'v2'].join('/');
const log = createLogger('modpacks');

async function searchModpacks({ query = '', sort = 'downloads', offset = 0 } = {}) {
  const params = new URLSearchParams({
    facets: JSON.stringify([['project_type:modpack']]),
    index: ['relevance', 'downloads', 'follows', 'newest', 'updated'].includes(sort) ? sort : 'downloads',
    offset: String(Math.max(0, Number(offset) || 0)),
    limit: '20',
  });
  if (String(query).trim()) {
    params.set('query', String(query).trim());
  }
  const data = await modrinthGetJson(`${API}/search?${params.toString()}`);
  const rawHits = data.hits ?? [];
  const translatedDescs = await Promise.all(rawHits.map((h) => translateToRu(h.description ?? '')));
  return {
    total: Number(data.total_hits ?? 0),
    hits: rawHits.map((hit, i) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: translatedDescs[i] || hit.description || '',
      author: hit.author ?? '',
      iconUrl: hit.icon_url ?? '',
      downloads: Number(hit.downloads ?? 0),
      versions: Array.isArray(hit.versions) ? hit.versions.slice(-3) : [],
    })),
  };
}

function detectLoaderFromDependencies(deps = {}) {
  if (deps['neoforge']) return 'neoforge';
  if (deps['fabric-loader']) return 'fabric';
  if (deps['quilt-loader']) return 'quilt';
  if (deps['forge']) return 'forge';
  return 'vanilla';
}

/** Downloads the latest .mrpack of a Modrinth modpack, creates an isolated build, downloads all mods and extracts overrides. */
async function installModpack(settings, { projectId, title }) {
  const report = createTaskReporter({
    id: `modpack:${projectId}`,
    title: `Установка сборки «${title}»`,
  });
  const tmpZip = path.join(os.tmpdir(), `rl-mrpack-${projectId}-${Date.now()}.mrpack`);
  try {
    report({ stage: 'Поиск версии сборки…', progress: 0.05 });
    const versions = await modrinthGetJson(`${API}/project/${encodeURIComponent(projectId)}/version`);
    const latest = Array.isArray(versions) ? versions[0] : null;
    const primaryFile = latest?.files?.find((f) => f.primary) || latest?.files?.[0];
    if (!primaryFile?.url) {
      throw new Error('Не найден установочный файл .mrpack для этой сборки.');
    }

    report({ stage: 'Скачивание .mrpack…', progress: 0.15 });
    await downloadFile(primaryFile.url, tmpZip, { expectedSha1: primaryFile.hashes?.sha1 });

    const zip = new AdmZip(tmpZip);
    const indexEntry = zip.getEntry('modrinth.index.json');
    if (!indexEntry) {
      throw new Error('Внутри .mrpack отсутствует modrinth.index.json.');
    }
    const index = JSON.parse(indexEntry.getData().toString('utf8'));
    const gameVersion = String(index.dependencies?.minecraft || '').trim();
    if (!gameVersion) {
      throw new Error('В сборке не указана версия Minecraft.');
    }
    const loader = detectLoaderFromDependencies(index.dependencies);

    // Ensure unique build name
    const existing = await buildsService.listBuilds();
    const usedNames = new Set(existing.map((b) => b.name.toLowerCase()));
    const cleanBase = String(index.name || title || 'Modpack').replace(/[<>:"/\\|?*]/g, '').trim().slice(0, 22) || 'Modpack';
    let finalName = cleanBase;
    let n = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = `${cleanBase.slice(0, 19)} ${n++}`;
    }

    report({ stage: `Создание сборки (${gameVersion} ${loader})…`, progress: 0.25 });
    const created = await buildsService.createBuild(settings, {
      name: finalName,
      gameVersion,
      loader,
    });
    const instanceDir = createGameLayout(created.settings.gameDirectory).instanceDirectory(created.build.id);

    // Download all client files declared in modrinth.index.json
    const files = (index.files || []).filter((f) => f.env?.client !== 'unsupported' && Array.isArray(f.downloads) && f.downloads[0]);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const rel = String(f.path || '').replace(/\\/g, '/');
      if (!rel || rel.includes('..') || path.isAbsolute(rel)) continue;
      const dest = path.join(instanceDir, rel);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      const pct = 0.25 + (0.65 * (i + 1)) / Math.max(1, files.length);
      report({ stage: `Скачивание модов (${i + 1}/${files.length}): ${path.basename(rel)}`, progress: pct });
      await downloadFile(f.downloads[0], dest, { expectedSha1: f.hashes?.sha1 }).catch((err) => {
        log.warn(`Пропущен файл ${rel}: ${err.message}`);
      });
    }

    // Extract overrides/ and client-overrides/
    report({ stage: 'Распаковка конфигов и overrides…', progress: 0.93 });
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const norm = entry.entryName.replace(/\\/g, '/');
      let relTarget = null;
      if (norm.startsWith('overrides/')) relTarget = norm.slice('overrides/'.length);
      else if (norm.startsWith('client-overrides/')) relTarget = norm.slice('client-overrides/'.length);
      if (!relTarget || relTarget.includes('..') || path.isAbsolute(relTarget)) continue;
      const dest = path.join(instanceDir, relTarget);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, entry.getData());
    }

    report({ stage: 'Готово!', progress: 1, done: true });
    log.info(`Установлен модпак «${finalName}» (${files.length} файлов)`);
    return created;
  } finally {
    await fsp.unlink(tmpZip).catch(() => {});
  }
}

module.exports = { searchModpacks, installModpack };
