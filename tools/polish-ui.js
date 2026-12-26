'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Make "Плащ" and "Убрать плащ" buttons exact same size as "Скачать PNG" (skin-studio__export)
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');
  sp = sp
    .replace(
      "class: 'skin-studio__button',\r\n    type: 'button',\r\n    style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' },\r\n    onclick: () => capeFileInput.click(),",
      "class: 'skin-studio__button skin-studio__export',\r\n    type: 'button',\r\n    onclick: () => capeFileInput.click(),"
    )
    .replace(
      "class: 'skin-studio__button',\r\n    type: 'button',\r\n    style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap' },\r\n    hidden: true,",
      "class: 'skin-studio__button skin-studio__export',\r\n    type: 'button',\r\n    hidden: true,"
    );
  fs.writeFileSync(spPath, sp, 'utf8');
  console.log('[OK] Кнопки плаща выровнены 1 в 1 под «Скачать PNG»!');
}

// 2. Fix card grid & background height in modpacksPage.js so every row is compact and aligned
{
  const mpPath = path.join(root, 'src/renderer/js/pages/modpacksPage.js');
  let mp = fs.readFileSync(mpPath, 'utf8');
  mp = mp.replace(
    `          'article',
          {
            class: 'list-row mod-card surface',
            style: { padding: '12px 16px', minHeight: 'unset' },
          },`,
    `          'article',
          {
            class: 'list-row mod-card surface',
            style: {
              display: 'grid',
              gridTemplateColumns: '48px minmax(0, 1fr) auto',
              alignItems: 'center',
              gap: '14px',
              padding: '12px 16px',
              height: 'auto',
              minHeight: '76px',
            },
          },`
  );
  mp = mp.replace(
    `              'p',
              {
                class: 'mod-card__desc',
                style: {
                  fontSize: '13px',
                  display: '-webkit-box',
                  WebkitLineClamp: '2',
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                },
              },`,
    `              'p',
              {
                class: 'mod-card__desc',
                style: {
                  fontSize: '12.5px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  margin: '0',
                },
              },`
  );
  fs.writeFileSync(mpPath, mp, 'utf8');
  console.log('[OK] Карточки и фон в Модпаках выровнены!');
}