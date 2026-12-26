const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const root = path.join(os.tmpdir(), 'rl-builds-test');
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(root, { recursive: true });
const electronPath = require.resolve('electron');
require.cache[electronPath] = { id: electronPath, filename: electronPath, loaded: true, exports: {
  app: { getPath: () => path.join(root, 'userData'), isPackaged: false, getVersion: () => '1.0.0' },
  BrowserWindow: { getAllWindows: () => [] },
  Tray: class {}, Menu: { buildFromTemplate: () => ({}) }, nativeImage: { createFromPath: () => ({}) }, shell: {}, ipcMain: { handle() {} }, dialog: {},
} };

(async () => {
  const { createGameLayout } = require('../src/main/minecraft/gameLayout');
  const { backupWorlds, backupsDirectory } = require('../src/main/builds/worldBackup');
  const layout = createGameLayout(path.join(root, 'game'));
  const instance = 'build-abcdef12';
  const saves = path.join(layout.instanceDirectory(instance), 'saves');
  const world = path.join(saves, 'My World');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  fs.writeFileSync(path.join(world, 'level.dat'), 'x');
  fs.writeFileSync(path.join(world, 'region', 'r.0.0.mca'), Buffer.alloc(200000, 7));
  fs.mkdirSync(path.join(saves, 'not-a-world'));
  const settings = { backupWorlds: true, backupKeep: 2 };
  const logs = [];
  const log = (line) => logs.push(line);

  const first = await backupWorlds({ layout, settings, instanceName: instance, onLog: log });
  const second = await backupWorlds({ layout, settings, instanceName: instance, onLog: log });
  console.log('first run:', first, ' second run (unchanged world):', second);

  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1100));
    fs.writeFileSync(path.join(world, 'level.dat'), 'y' + i);
    await backupWorlds({ layout, settings, instanceName: instance, onLog: log });
  }
  const dir = path.join(backupsDirectory(instance), 'My World');
  console.log('zips kept (limit 2):', fs.readdirSync(dir));
  console.log('log lines:', logs);

  const off = await backupWorlds({ layout, settings: { backupWorlds: false }, instanceName: instance, onLog: log });
  console.log('disabled ->', off);

  // builds service: list / select / instance name
  const { listBuilds, resolveInstanceName } = require('../src/main/builds/buildsService');
  const buildsFile = path.join(root, 'userData', 'custom-builds.json');
  fs.mkdirSync(path.dirname(buildsFile), { recursive: true });
  fs.writeFileSync(buildsFile, JSON.stringify({ builds: [{ id: instance, name: 'Test', versionId: 'fabric-loader-0.19.5-26.3', gameVersion: '26.3', loader: 'fabric', createdAt: 'x' }, { id: 'bad', name: 'x', versionId: 'y' }] }));
  console.log('builds:', (await listBuilds()).map((b) => b.name));
  const withBuild = { selectedVersionId: 'fabric-loader-0.19.5-26.3', selectedBuildId: instance };
  console.log('instance (build selected):', await resolveInstanceName(withBuild));
  console.log('instance (other version requested):', await resolveInstanceName(withBuild, '1.21.1'));
  console.log('instance (plain):', await resolveInstanceName({ selectedVersionId: '1.21.1', selectedBuildId: null }));
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
