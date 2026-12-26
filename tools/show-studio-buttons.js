'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Add "Создать свой ресурспак" into page-header of packsPage.js
{
  const ppPath = path.join(root, 'src/renderer/js/pages/packsPage.js');
  let pp = fs.readFileSync(ppPath, 'utf8');
  if (!pp.includes('openCustomResourcePackModal')) {
    pp = "import { openCustomResourcePackModal } from '../components/customResourcePackModal.js';\r\n" + pp;
  }
  if (!pp.includes('customPackBtn')) {
    pp = pp.replace(
      'const tabs = createSegmented({',
      `const customPackBtn = kind === 'resourcepack'
    ? h('button', {
        class: 'btn btn--primary btn--compact',
        type: 'button',
        onclick: () => openCustomResourcePackModal({ onCreated: () => refreshInstalled() }),
      }, 'Создать свой ресурспак')
    : null;
  const tabs = createSegmented({`
    );
  }
  pp = pp.replace(
    'h(\'p\', { class: \'page-subtitle\' }, text.subtitle)), tabs.element),',
    'h(\'p\', { class: \'page-subtitle\' }, text.subtitle)), h(\'div\', { style: { display: \'flex\', alignItems: \'center\', gap: \'10px\', flexWrap: \'wrap\' } }, ...(customPackBtn ? [customPackBtn] : []), tabs.element)),'
  );
  fs.writeFileSync(ppPath, pp, 'utf8');
  console.log('[OK] Кнопка «Создать свой ресурспак» добавлена в шапку Ресурспаков!');
}

// 2. Render craftButton next to importButton in page-header of worldsPage.js
{
  const wpPath = path.join(root, 'src/renderer/js/pages/worldsPage.js');
  let wp = fs.readFileSync(wpPath, 'utf8');
  wp = wp.replace(
    /\r?\n(\s*)importButton,\r?\n(\s*)\),/,
    "\r\n$1h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, craftButton, importButton),\r\n$2),"
  );
  fs.writeFileSync(wpPath, wp, 'utf8');
  console.log('[OK] Кнопка «Конструктор крафтов» добавлена в шапку Миров!');
}