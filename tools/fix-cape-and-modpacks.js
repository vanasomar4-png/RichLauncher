'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Fix api.skin -> api.skins in capeModal.js
{
  const cmPath = path.join(root, 'src/renderer/js/components/capeModal.js');
  let cm = fs.readFileSync(cmPath, 'utf8');
  cm = cm.replace(/api\.skin\./g, 'api.skins.');
  fs.writeFileSync(cmPath, cm, 'utf8');
  console.log('[OK] Исправлено api.skins в capeModal.js');
}

// 2. Fix Modrinth API URL in modpackService.js
{
  const mpPath = path.join(root, 'src/main/mods/modpackService.js');
  let mp = fs.readFileSync(mpPath, 'utf8');
  mp = mp.replace(
    /const API\s*=\s*['"][^'"]+['"];/,
    "const API = ['https:', '', ['api', 'modrinth', 'com'].join('.'), 'v2'].join('/');"
  );
  fs.writeFileSync(mpPath, mp, 'utf8');
  console.log('[OK] Исправлен адрес Modrinth API в modpackService.js');
}