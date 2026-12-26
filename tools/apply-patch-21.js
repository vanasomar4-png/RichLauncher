'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Fix 360-degree cape visibility and position in skin3d.js
{
  const s3dPath = path.join(root, 'src/renderer/js/skins/skin3d.js');
  let s = fs.readFileSync(s3dPath, 'utf8');
  s = s.replace(
    `      const faces = {
        front: [12 * scale, 1 * scale, 10 * scale, 16 * scale],
        back: [1 * scale, 1 * scale, 10 * scale, 16 * scale],
        right: [0 * scale, 1 * scale, 1 * scale, 16 * scale],
        left: [11 * scale, 1 * scale, 1 * scale, 16 * scale],
        top: [1 * scale, 0 * scale, 10 * scale, 1 * scale],
        bottom: [11 * scale, 0 * scale, 10 * scale, 1 * scale],
      };
      if (capeBox) capeBox.remove();
      capeBox = createCuboid(img, faces, 10, 16, 1, 0, []);
      capeBox.style.transform = 'translate3d(0px, -16px, -36px) rotateX(-12deg)';`,
    `      const faces = {
        front: [1 * scale, 1 * scale, 10 * scale, 16 * scale],
        back: [1 * scale, 1 * scale, 10 * scale, 16 * scale],
        right: [0 * scale, 1 * scale, 1 * scale, 16 * scale],
        left: [11 * scale, 1 * scale, 1 * scale, 16 * scale],
        top: [1 * scale, 0 * scale, 10 * scale, 1 * scale],
        bottom: [11 * scale, 0 * scale, 10 * scale, 1 * scale],
      };
      if (capeBox) capeBox.remove();
      capeBox = createCuboid(img, faces, 10, 16, 1, 0, []);
      capeBox.style.transform = 'translate3d(0px, -12px, -42px) rotateX(-13deg)';`
  );
  fs.writeFileSync(s3dPath, s, 'utf8');
  console.log('[OK] 3D-плащ теперь виден со всех сторон на 360°!');
}

// 2. Show cape on the 3D character in the lobby (homePage.js)
{
  const hpPath = path.join(root, 'src/renderer/js/pages/homePage.js');
  let hp = fs.readFileSync(hpPath, 'utf8');
  if (!hp.includes('viewer.setCape')) {
    hp = hp.replace(
      "await viewer.setSkin(current);\r\n      if (token !== requestToken) return;",
      `await viewer.setSkin(current);
      if (token !== requestToken) return;
      const capeB64 = account && account.type === 'offline' ? await api.skins.getCape(account.id).catch(() => null) : null;
      if (token !== requestToken) return;
      viewer.setCape(capeB64 || null);`
    );
    fs.writeFileSync(hpPath, hp, 'utf8');
    console.log('[OK] Плащ добавлен на 3D-модель персонажа в лобби (homePage.js)!');
  }
}

// 3. Auto-center non-standard cape images on a 64x32 black canvas in skinPage.js
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');

  const oldReader = `      const reader = new FileReader();
      reader.onload = async () => {
        const b64 = String(reader.result || '').split(',')[1];
        try {
          await api.skins.saveCape(acc.id, b64);
          viewer.setCape(b64);
          removeCapeButton.hidden = false;
          toast('Плащ загружен! Поверните персонажа, чтобы посмотреть со спины.', 'success');
        } catch (e) {
          toast(errorMessage(e), 'error');
        }
      };
      reader.readAsDataURL(f);`;

  const newReader = `      const reader = new FileReader();
      reader.onload = async () => {
        const rawDataUrl = String(reader.result || '');
        const img = new Image();
        img.onload = async () => {
          let finalDataUrl = rawDataUrl;
          let autoCentered = false;
          const isValidCapeSize = (img.width === 64 && img.height === 32) || (img.width === 128 && img.height === 64);
          if (!isValidCapeSize) {
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = 32;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, 64, 32);
            const scale = Math.min(64 / img.width, 32 / img.height);
            const drawW = Math.max(1, Math.round(img.width * scale));
            const drawH = Math.max(1, Math.round(img.height * scale));
            const dx = Math.floor((64 - drawW) / 2);
            const dy = Math.floor((32 - drawH) / 2);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, dx, dy, drawW, drawH);
            finalDataUrl = c.toDataURL('image/png');
            autoCentered = true;
          }
          const b64 = finalDataUrl.split(',')[1];
          try {
            await api.skins.saveCape(acc.id, b64);
            viewer.setCape(b64);
            removeCapeButton.hidden = false;
            toast(
              autoCentered
                ? 'Размер плаща подправлен: заполнен чёрным 64×32 с картинкой по центру!'
                : 'Плащ загружен! Поверните персонажа, чтобы посмотреть со спины.',
              'success',
            );
          } catch (e) {
            toast(errorMessage(e), 'error');
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(f);`;

  if (sp.includes('const rawDataUrl') === false) {
    sp = sp.replace(oldReader, newReader);
    fs.writeFileSync(spPath, sp, 'utf8');
    console.log('[OK] Автозаполнение чёрным 64×32 с центрированием добавлено в skinPage.js!');
  }
}