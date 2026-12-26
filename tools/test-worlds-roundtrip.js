const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const Module = require('node:module');
const electronPath = require.resolve('electron');
require.cache[electronPath] = { id: electronPath, filename: electronPath, loaded: true, exports: { app: { getPath: () => path.join(os.tmpdir(), 'rl-userdata') } } };
const svc = require('../src/main/content/contentService');
const settings = { selectedVersionId: 'fabric-loader-0.19.5-26.3', gameDirectory: path.join(process.env.APPDATA, '.richlauncher') };
(async () => {
  const before = (await svc.listWorlds(settings)).map((w) => w.folderName);
  const zip = path.join(os.tmpdir(), 'rl-world-roundtrip.zip');
  await svc.exportWorld(settings, before[0], zip);
  const imported = await svc.importWorld(settings, zip);
  console.log('imported as', imported.folderName);
  const after = await svc.listWorlds(settings);
  console.log('worlds now:', after.map((w) => `${w.folderName} (${w.name}, ${w.size} B)`));
  await svc.removeWorld(settings, imported.folderName);
  const final = (await svc.listWorlds(settings)).map((w) => w.folderName);
  console.log('after cleanup:', final, 'temp left:', fs.existsSync(path.join(os.tmpdir(), 'rl-userdata', 'temp')) ? fs.readdirSync(path.join(os.tmpdir(), 'rl-userdata', 'temp')) : 'none');
  fs.rmSync(zip, { force: true });
  try { await svc.removeWorld(settings, '..'); } catch (e) { console.log('traversal rejected:', e.message); }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
