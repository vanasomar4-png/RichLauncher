'use strict';
const fs = require('fs');
const path = require('path');

const spPath = 'D:\\RichLauncher_Base_130\\src\\renderer\\js\\pages\\skinPage.js';
const bak = spPath + '.bak_patch19';
let sp = fs.existsSync(bak) ? fs.readFileSync(bak, 'utf8') : fs.readFileSync(spPath, 'utf8');

const capeControls = `  const capeFileInput = h('input', {
    type: 'file',
    accept: '.png,image/png',
    hidden: true,
    onchange: async () => {
      const f = capeFileInput.files?.[0];
      capeFileInput.value = '';
      if (!f) return;
      const { accounts, selectedAccountId } = store.get();
      const acc = accounts.find((a) => a.id === selectedAccountId);
      if (!acc || acc.type !== 'offline') {
        toast('Свои плащи доступны для офлайн-профилей.', 'info');
        return;
      }
      const reader = new FileReader();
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
      reader.readAsDataURL(f);
    },
  });
  const capeButton = h('button', {
    class: 'skin-studio__button',
    type: 'button',
    style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' },
    onclick: () => capeFileInput.click(),
  }, skinIcon('upload'), 'Плащ');
  const removeCapeButton = h('button', {
    class: 'skin-studio__button',
    type: 'button',
    style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' },
    hidden: true,
    onclick: async () => {
      const { accounts, selectedAccountId } = store.get();
      const acc = accounts.find((a) => a.id === selectedAccountId);
      if (!acc) return;
      await api.skins.removeCape(acc.id).catch(() => {});
      viewer.setCape(null);
      removeCapeButton.hidden = true;
      toast('Плащ убран', 'info');
    },
  }, 'Убрать плащ');`;

sp = sp.replace(
  "const exportButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => exportSkin() }, skinIcon('download'), 'Скачать PNG');",
  "const exportButton = h('button', { class: 'skin-studio__button skin-studio__export', type: 'button', onclick: () => exportSkin() }, skinIcon('download'), 'Скачать PNG');\r\n" + capeControls
);

sp = sp.replace(
  "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton)",
  "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton, capeFileInput, capeButton, removeCapeButton)"
);

sp = sp.replace(
  "onShow() { visible = true; loadForAccount(); sizeSurface(); schedule3d(); },",
  `onShow() {
      visible = true;
      loadForAccount();
      sizeSurface();
      schedule3d();
      const { accounts, selectedAccountId } = store.get();
      const acc = accounts.find((a) => a.id === selectedAccountId);
      if (acc && acc.type === 'offline') {
        api.skins.getCape(acc.id).then((b64) => {
          viewer.setCape(b64 || null);
          removeCapeButton.hidden = !b64;
        }).catch(() => {});
      } else {
        viewer.setCape(null);
        removeCapeButton.hidden = true;
      }
    },`
);

fs.writeFileSync(spPath, sp, 'utf8');
console.log('[OK] skinPage.js полностью восстановлен и обновлён!');