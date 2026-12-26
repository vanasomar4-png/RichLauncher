'use strict';
const fs = require('fs');
const path = require('path');

const msPath = 'D:\\RichLauncher_Base_130\\src\\main\\mods\\modsService.js';
let ms = fs.readFileSync(msPath, 'utf8');

const richModMeta = `const RICHMOD_ID = 'richmod';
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

if (!ms.includes('RICHMOD_ID')) {
  ms = ms.replace(
    "const LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];",
    richModMeta + "\r\nconst LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];"
  );

  ms = ms.replace(
    `  return {
    total: data.total_hits ?? 0,
    offset: data.offset ?? 0,
    pageSize: PAGE_LIMIT,
    hits: (data.hits ?? []).map(toHit),
  };`,
    `  const hits = (data.hits ?? []).map(toHit);
  const includeRichMod = Number(offset || 0) === 0 && matchesRichModQuery(text);
  return {
    total: (data.total_hits ?? 0) + (includeRichMod ? 1 : 0),
    offset: data.offset ?? 0,
    pageSize: PAGE_LIMIT,
    hits: includeRichMod ? [buildRichModHit(), ...hits] : hits,
  };`
  );

  const installRichModBlock = `  if (id === RICHMOD_ID) {
    const build = await getContext(settings);
    if (!build.versionId) {
      throw new Error('Сначала выберите сборку на вкладке «Сборки».');
    }
    const layout = createGameLayout(settings.gameDirectory);
    await fsp.mkdir(build.modsDirectory, { recursive: true });
    await fsp.copyFile(RICHMOD_ASSET, path.join(build.modsDirectory, RICHMOD_FILE));
    await updateRegistry(layout, build.instanceName, (mods) => {
      mods[RICHMOD_FILE] = {
        projectId: RICHMOD_ID,
        slug: 'richmod',
        title: 'RichMod',
        iconUrl: 'app://assets/branding/richlauncher-mark.png',
        versionNumber: '1.6.0',
        loader,
        gameVersion,
        installedAt: new Date().toISOString(),
      };
    });
    log.info(\`Установлен фирменный мод RichMod 1.6.0 в \${build.versionId}\`);
    return {
      installed: [{ projectId: RICHMOD_ID, title: 'RichMod', fileName: RICHMOD_FILE, versionNumber: '1.6.0' }],
      warnings: [],
    };
  }
`;

  ms = ms.replace(
    '  const rootProject = await getProject(id);',
    installRichModBlock + '\r\n  const rootProject = await getProject(id);'
  );

  fs.writeFileSync(msPath, ms, 'utf8');
  console.log('[OK] RichMod успешно подключён в поиск и установку модов!');
} else {
  console.log('[INFO] RichMod уже подключён.');
}