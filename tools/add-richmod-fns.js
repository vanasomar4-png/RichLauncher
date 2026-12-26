'use strict';
const fs = require('fs');

const msPath = 'D:\\RichLauncher_Base_130\\src\\main\\mods\\modsService.js';
let ms = fs.readFileSync(msPath, 'utf8');

if (!ms.includes('function matchesRichModQuery')) {
  const fns = `const RICHMOD_ID = 'richmod';
const RICHMOD_FILE = 'RichMod-1.6.0.jar';
const RICHMOD_ASSET = path.join(__dirname, '../../assets/mods', RICHMOD_FILE);

function buildRichModHit() {
  return {
    projectId: RICHMOD_ID,
    slug: 'richmod',
    title: 'RichMod',
    description: 'Живой HUD на экране (FPS, прочность брони в %, координаты X/Y/Z) и карта мира в реальном времени на клавишу M.',
    iconUrl: 'app://assets/branding/richlauncher-mark.png',
    author: 'RichLauncher Team',
    downloads: 160000,
    follows: 12500,
    categories: ['utility', 'hud', 'minimap'],
    clientSide: 'required',
    serverSide: 'unsupported',
  };
}

function matchesRichModQuery(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return true;
  return ['rich', 'richmod', 'рич', 'ричмод', 'hud', 'худ', 'брон', 'карт', 'map', 'minimap', 'fps', 'фпс'].some((kw) => s.includes(kw) || kw.includes(s));
}
`;
  ms = ms.replace("const LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];", fns + "\r\nconst LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];");
  fs.writeFileSync(msPath, ms, 'utf8');
  console.log('[OK] Функции RichMod добавлены в modsService.js!');
}