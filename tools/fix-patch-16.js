'use strict';
const fs = require('fs');

// 1. Add missing channels to src/shared/channels.js
const chPath = 'D:\\RichLauncher_Base_130\\src\\shared\\channels.js';
let ch = fs.readFileSync(chPath, 'utf8');
if (!ch.includes('exportRichSettings')) {
  ch = ch.replace(
    /pickJavaExecutable:\s*'app:pick-java',/,
    "pickJavaExecutable: 'app:pick-java',\r\n    masterOptionsStatus: 'app:master-options-status',\r\n    saveMasterOptions: 'app:save-master-options',\r\n    applyMasterOptions: 'app:apply-master-options',\r\n    exportRichSettings: 'app:export-richsettings',\r\n    importRichSettings: 'app:import-richsettings',"
  );
  fs.writeFileSync(chPath, ch, 'utf8');
  console.log('[OK] Каналы добавлены в channels.js');
}

// 2. Fix circular require in src/main/builds/buildsService.js
const bPath = 'D:\\RichLauncher_Base_130\\src\\main\\builds\\buildsService.js';
let bs = fs.readFileSync(bPath, 'utf8');
bs = bs.replace(/\r?\nconst \{ applyMasterOptionsToInstance \} = require\('\.\.\/settings\/optionsSyncService'\);/g, '');
bs = bs.replace(
  'await applyMasterOptionsToInstance(nextSettings.gameDirectory, build.id)',
  "await require('../settings/optionsSyncService').applyMasterOptionsToInstance(nextSettings.gameDirectory, build.id)"
);
fs.writeFileSync(bPath, bs, 'utf8');
console.log('[OK] Циклический импорт в buildsService.js устранён');