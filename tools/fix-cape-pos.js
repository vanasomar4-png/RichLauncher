'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Move 3D cape behind the back & tilt it outward so it never clips into legs
{
  const s3dPath = path.join(root, 'src/renderer/js/skins/skin3d.js');
  let s = fs.readFileSync(s3dPath, 'utf8');
  s = s.replace(
    "capeBox.style.transform = 'translate3d(0px, 18px, -26px) rotateX(11deg)';",
    "capeBox.style.transform = 'translate3d(0px, -16px, -36px) rotateX(-12deg)';"
  );
  fs.writeFileSync(s3dPath, s, 'utf8');
  console.log('[OK] 3D-плащ отодвинут за спину и отклонён назад — больше не заходит в ноги!');
}

// 2. Make "Плащ" and "Убрать плащ" buttons exact same class & compact size as "Скачать PNG"
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');
  sp = sp.replace(
    /const capeButton = h\('button', \{[\s\S]*?\}, skinIcon\('upload'\), 'Плащ'\);/,
    "const capeButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => capeFileInput.click() }, skinIcon('upload'), 'Плащ');"
  );
  sp = sp.replace(
    /const removeCapeButton = h\('button', \{[\s\S]*?\}, 'Убрать плащ'\);/,
    "const removeCapeButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', hidden: true, onclick: async () => { const { accounts, selectedAccountId } = store.get(); const acc = accounts.find((a) => a.id === selectedAccountId); if (!acc) return; await api.skins.removeCape(acc.id).catch(() => {}); viewer.setCape(null); removeCapeButton.hidden = true; toast('Плащ убран', 'info'); } }, 'Убрать плащ');"
  );
  fs.writeFileSync(spPath, sp, 'utf8');
  console.log('[OK] Кнопки «Плащ» и «Убрать плащ» выровнены под «Скачать PNG»!');
}