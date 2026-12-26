const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const svc = require('../src/main/content/contentService');
const settings = { selectedVersionId: 'fabric-loader-0.19.5-26.3', gameDirectory: path.join(process.env.APPDATA, '.richlauncher') };
(async () => {
  const worlds = await svc.listWorlds(settings);
  console.log('worlds:', worlds.map((w) => ({ folder: w.folderName, name: w.name, mode: w.gameMode, ver: w.versionName, size: w.size, last: new Date(w.lastPlayed).toISOString(), icon: Boolean(w.iconDataUrl) })));
  if (worlds.length) {
    const out = path.join(os.tmpdir(), 'rl-world-test.zip');
    const t = Date.now();
    await svc.exportWorld(settings, worlds[0].folderName, out);
    console.log('exported', fs.statSync(out).size, 'bytes in', Date.now() - t, 'ms');
    fs.rmSync(out, { force: true });
  }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
