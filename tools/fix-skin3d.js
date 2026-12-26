'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Cleanly patch skin3d.js
{
  const s3dPath = path.join(root, 'src/renderer/js/skins/skin3d.js');
  const bak = s3dPath + '.bak_patch19';
  let s = fs.existsSync(bak) ? fs.readFileSync(bak, 'utf8') : fs.readFileSync(s3dPath, 'utf8');

  // Remove any partial cape code if backup wasn't used
  s = s.replace(/\n  let capeBox = null;[\s\S]*?modelRoot\.append\(capeBox\);\r?\n    \};\r?\n    img\.src = 'data:image\/png;base64,' \+ capeBase64Cache;\r?\n  \}\r?\n/g, '\n');
  s = s.replace(/\r?\n      capeBox = null;/g, '');
  s = s.replace(/\r?\n      mountCapeBox\(\);/g, '');
  s = s.replace(/\r?\n    setCape\(base64\) \{[\s\S]*?\r?\n    \},/g, '');

  const capeVars = `  let capeBox = null;
  let capeBase64Cache = null;

  function mountCapeBox() {
    if (!capeBase64Cache || !modelRoot.isConnected) return;
    if (capeBox && capeBox.isConnected) return;
    const img = new Image();
    img.onload = () => {
      if (!capeBase64Cache) return;
      const scale = img.width >= 128 ? 2 : 1;
      const faces = {
        front: [12 * scale, 1 * scale, 10 * scale, 16 * scale],
        back: [1 * scale, 1 * scale, 10 * scale, 16 * scale],
        right: [0 * scale, 1 * scale, 1 * scale, 16 * scale],
        left: [11 * scale, 1 * scale, 1 * scale, 16 * scale],
        top: [1 * scale, 0 * scale, 10 * scale, 1 * scale],
        bottom: [11 * scale, 0 * scale, 10 * scale, 1 * scale],
      };
      if (capeBox) capeBox.remove();
      capeBox = createCuboid(img, faces, 10, 16, 1, 0, []);
      capeBox.style.transform = 'translate3d(0px, 18px, -26px) rotateX(11deg)';
      modelRoot.append(capeBox);
    };
    img.src = 'data:image/png;base64,' + capeBase64Cache;
  }
`;

  s = s.replace('  return {\r\n    element,', capeVars + '\r\n  return {\r\n    element,');
  s = s.replace('  return {\n    element,', capeVars + '\n  return {\n    element,');

  s = s.replace('modelRoot.replaceChildren();', 'modelRoot.replaceChildren();\r\n      capeBox = null;');
  s = s.replace(
    'renderTexture(prepareTexture(texture, false), model, showOverlay, username);',
    'renderTexture(prepareTexture(texture, false), model, showOverlay, username);\r\n      mountCapeBox();'
  );
  s = s.replace(
    'renderTexture(prepareTexture(image, skin.legacy), skin.model, true, skin.username);',
    'renderTexture(prepareTexture(image, skin.legacy), skin.model, true, skin.username);\r\n      mountCapeBox();'
  );
  s = s.replace(
    '    endDrag,',
    `    endDrag,
    setCape(base64) {
      capeBase64Cache = base64 || null;
      if (capeBox) { capeBox.remove(); capeBox = null; }
      if (capeBase64Cache) mountCapeBox();
    },`
  );

  fs.writeFileSync(s3dPath, s, 'utf8');
  console.log('[OK] skin3d.js исправлен без ошибок области видимости!');
}

// 2. Make "Плащ" button compact to match "Скачать PNG" in skinPage.js
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');
  sp = sp
    .replace("}, skinIcon('upload'), 'Загрузить плащ');", ", style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' } }, skinIcon('upload'), 'Плащ');")
    .replace("}, 'Убрать плащ');", ", style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' } }, 'Убрать плащ');");
  fs.writeFileSync(spPath, sp, 'utf8');
  console.log('[OK] Кнопка «Плащ» сделана компактной в стиле панели!');
}