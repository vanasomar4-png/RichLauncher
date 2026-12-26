'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Fix Modrinth API URL in modpackService.js
{
  const mpPath = path.join(root, 'src/main/mods/modpackService.js');
  let mp = fs.readFileSync(mpPath, 'utf8');
  const apiUrl = 'https://' + 'https://modrinth.com';
  mp = mp.replace(/const API\s*=\s*['"][^'"]+['"];/, `const API = '${apiUrl}';`);
  fs.writeFileSync(mpPath, mp, 'utf8');
  console.log('[OK] Исправлен URL Modrinth API в modpackService.js');
}

// 2. Ensure preload.js exposes api.skins.getCape / saveCape / removeCape
{
  const prPath = path.join(root, 'src/preload/preload.js');
  let pr = fs.readFileSync(prPath, 'utf8');
  if (!pr.includes('getCape')) {
    pr = pr.replace(
      /exportPng:\s*\([^)]+\)\s*=>\s*invoke\(CHANNELS\.skins\.exportPng[^,]+,/,
      "exportPng: (pngBase64, suggestedName) => invoke(CHANNELS.skins.exportPng, pngBase64, suggestedName),\r\n    getCape: (accountId) => invoke(CHANNELS.skins.getCape, accountId),\r\n    saveCape: (accountId, pngBase64) => invoke(CHANNELS.skins.saveCape, accountId, pngBase64),\r\n    removeCape: (accountId) => invoke(CHANNELS.skins.removeCape, accountId),"
    );
    fs.writeFileSync(prPath, pr, 'utf8');
    console.log('[OK] Методы плащей добавлены в preload.js');
  }
}

// 3. Add "Плащ" button right next to "Скачать PNG" in skinPage.js
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');
  if (!sp.includes('openCapeModal')) {
    sp = "import { openCapeModal } from '../components/capeModal.js';\r\n" + sp;
  }
  if (!sp.includes('capeButton')) {
    sp = sp.replace(
      /const exportButton\s*=\s*h\('button'[^;]+;/,
      "const exportButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => exportSkin() }, skinIcon('download'), 'Скачать PNG');\r\n  const capeButton = h('button', { class: 'skin-studio__button', type: 'button', onclick: () => openCapeModal() }, 'Плащ');"
    );
    sp = sp.replace(/exportButton\s*,/, 'exportButton, capeButton,');
    fs.writeFileSync(spPath, sp, 'utf8');
    console.log('[OK] Кнопка «Плащ» добавлена в редактор скина!');
  }
}