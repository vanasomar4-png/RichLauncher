'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Fix api.skins in capeEditorModal.js
{
  const cePath = path.join(root, 'src/renderer/js/components/capeEditorModal.js');
  let ce = fs.readFileSync(cePath, 'utf8');
  ce = ce.replace(/api\.skin\./g, 'api.skins.');
  fs.writeFileSync(cePath, ce, 'utf8');
  console.log('[OK] Исправлено api.skins в capeEditorModal.js');
}

// 2. Add "Создать свой ресурспак" button in packsPage.js
{
  const ppPath = path.join(root, 'src/renderer/js/pages/packsPage.js');
  let pp = fs.readFileSync(ppPath, 'utf8');
  if (!pp.includes('openCustomResourcePackModal')) {
    pp = "import { openCustomResourcePackModal } from '../components/customResourcePackModal.js';\r\n" + pp;
  }
  if (!pp.includes('Создать свой ресурспак')) {
    pp = pp.replace(
      "  const tabs = createSegmented({",
      `  const customPackBtn = kind === 'resourcepack'
    ? h('button', {
        class: 'btn btn--primary btn--compact',
        type: 'button',
        style: { marginLeft: 'auto' },
        onclick: () => openCustomResourcePackModal({ onCreated: () => refreshInstalled() }),
      }, 'Создать свой ресурспак')
    : null;
  const tabs = createSegmented({`
    );
    pp = pp.replace(
      "tabs.element,",
      "h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } }, tabs.element, ...(customPackBtn ? [customPackBtn] : [])),"
    );
    fs.writeFileSync(ppPath, pp, 'utf8');
    console.log('[OK] Кнопка «Создать свой ресурспак» добавлена в Ресурспаки!');
  }
}

// 3. Add "Конструктор крафтов" button in worldsPage.js
{
  const wpPath = path.join(root, 'src/renderer/js/pages/worldsPage.js');
  let wp = fs.readFileSync(wpPath, 'utf8');
  if (!wp.includes('openCraftEditorModal')) {
    wp = "import { openCraftEditorModal } from '../components/craftEditorModal.js';\r\n" + wp;
  }
  if (!wp.includes('Конструктор крафтов')) {
    wp = wp.replace(
      "const importButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: importWorld }, icon('download'), 'Добавить мир из .zip');",
      `const craftButton = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => openCraftEditorModal({ worlds }) }, 'Конструктор крафтов');
  const importButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: importWorld }, icon('download'), 'Добавить мир из .zip');`
    );
    wp = wp.replace(
      /(\s*)importButton,\r?\n(\s*)\),/,
      "$1h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, craftButton, importButton),\r\n$2),"
    );
    fs.writeFileSync(wpPath, wp, 'utf8');
    console.log('[OK] Кнопка «Конструктор крафтов» добавлена в Миры!');
  }
}