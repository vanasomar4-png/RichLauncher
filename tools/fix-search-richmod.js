'use strict';
const fs = require('fs');

const msPath = 'D:\\RichLauncher_Base_130\\src\\main\\mods\\modsService.js';
let ms = fs.readFileSync(msPath, 'utf8');

if (!ms.includes('includeRichMod')) {
  ms = ms.replace(
    /return\s*\{\s*total:\s*data\.total_hits\s*\?\?\s*0,\s*offset:\s*data\.offset\s*\?\?\s*0,\s*pageSize:\s*PAGE_LIMIT,\s*hits:\s*\(data\.hits\s*\?\?\s*\[\]\)\.map\(toHit\),\s*\};/,
    `const hits = (data.hits ?? []).map(toHit);
  const includeRichMod = Number(offset || 0) === 0 && matchesRichModQuery(text);
  return {
    total: (data.total_hits ?? 0) + (includeRichMod ? 1 : 0),
    offset: data.offset ?? 0,
    pageSize: PAGE_LIMIT,
    hits: includeRichMod ? [buildRichModHit(), ...hits] : hits,
  };`
  );
  console.log('[OK] searchMods обновлён для вывода RichMod!');
}

if (!ms.includes('if (id === RICHMOD_ID)')) {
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
  ms = ms.replace('  const rootProject = await getProject(id);', installRichModBlock + '\r\n  const rootProject = await getProject(id);');
  console.log('[OK] installMod обновлён для установки RichMod-1.6.0.jar!');
}

fs.writeFileSync(msPath, ms, 'utf8');