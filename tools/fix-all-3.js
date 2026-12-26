'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

// 1. Add capeButton into skin-workbench__meta in skinPage.js
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  let sp = fs.readFileSync(spPath, 'utf8');
  sp = sp.replace(
    "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton)",
    "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton, capeButton)"
  );
  fs.writeFileSync(spPath, sp, 'utf8');
  console.log('[OK] Кнопка «Плащ» выведена в нижнюю панель редактора скина!');
}

// 2. Fix Modrinth API requests in modpackService.js using node:https with proper User-Agent
{
  const mpPath = path.join(root, 'src/main/mods/modpackService.js');
  let mp = fs.readFileSync(mpPath, 'utf8');
  const helper = `const https = require('node:https');

function modrinthGetJson(urlStr) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      urlStr,
      {
        headers: {
          'User-Agent': 'RichLauncher/1.6.0 (https://github.com)',
          'Accept': 'application/json',
        },
        timeout: 12000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(modrinthGetJson(res.headers.location));
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(\`Modrinth HTTP \${res.statusCode}\`));
          }
          try {
            resolve(JSON.parse(raw));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('timeout', () => { req.destroy(new Error('Таймаут запроса к Modrinth')); });
    req.on('error', reject);
  });
}
`;
  mp = mp.replace("const { fetchJson } = require('../core/http');", helper);
  mp = mp.replace(/await fetchJson\(/g, 'await modrinthGetJson(');
  fs.writeFileSync(mpPath, mp, 'utf8');
  console.log('[OK] Запросы Modrinth в modpackService.js переведены на https с User-Agent!');
}

// 3. Rewrite modpacksPage.js to match modsPage.js 1-to-1 (toolbar, input--select, build-list, list-row mod-card surface)
fs.writeFileSync(path.join(root, 'src/renderer/js/pages/modpacksPage.js'), `import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { assetUrl } from '../core/assets.js';
import { errorMessage } from '../core/format.js';
import { toast } from '../components/toast.js';
import { loadInitialData } from '../state/actions.js';

const SORTS = [
  { value: 'downloads', label: 'Больше скачиваний' },
  { value: 'relevance', label: 'По релевантности' },
  { value: 'follows', label: 'Самые любимые' },
  { value: 'newest', label: 'Новые' },
  { value: 'updated', label: 'Недавно обновлённые' },
];

const compactNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });

function createPackIcon(url) {
  const fallback = assetUrl('ui/items/crafting-table.png');
  const img = h('img', {
    class: \`mod-icon\${url ? '' : ' mod-icon--placeholder'}\`,
    src: url || fallback,
    alt: '',
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
    draggable: 'false',
  });
  img.addEventListener('error', () => {
    if (img.src !== fallback) {
      img.classList.add('mod-icon--placeholder');
      img.src = fallback;
    }
  });
  return img;
}

export function createModpacksPage() {
  let query = '';
  let sort = 'downloads';
  let hits = [];
  let searchTimer = null;
  const installing = new Set();

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Найти сборку: Fabulously Optimized, Cobblemon, Better MC…',
    'aria-label': 'Поиск готовых сборок',
    autocomplete: 'off',
    oninput: (event) => {
      query = event.target.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 350);
    },
  });

  const sortSelect = h(
    'select',
    {
      class: 'input input--select',
      'aria-label': 'Сортировка',
      onchange: (event) => {
        sort = event.target.value;
        runSearch();
      },
    },
    SORTS.map((entry) => h('option', { value: entry.value }, entry.label)),
  );

  const catalogList = h('div', { class: 'build-list' });

  function render() {
    if (!hits.length) {
      catalogList.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, 'Готовые сборки не найдены. Попробуйте изменить запрос.')));
      return;
    }
    catalogList.replaceChildren(
      ...hits.map((pack) => {
        const busy = installing.has(pack.id);
        return h(
          'article',
          { class: 'list-row mod-card surface' },
          createPackIcon(pack.iconUrl),
          h(
            'div',
            { class: 'mod-card__body' },
            h(
              'div',
              { class: 'mod-card__title-row' },
              h('h3', { class: 'mod-card__title' }, pack.title),
              h('span', { class: 'mod-card__author' }, \`от \${pack.author}\`),
            ),
            h('p', { class: 'mod-card__desc' }, pack.description),
            h(
              'div',
              { class: 'mod-card__meta' },
              h('span', { class: 'badge badge--muted' }, \`⬇ \${compactNumber.format(pack.downloads)}\`),
              ...(pack.versions.length ? [h('span', { class: 'badge' }, pack.versions.join(', '))] : []),
            ),
          ),
          h(
            'div',
            { class: 'mod-card__actions' },
            h(
              'button',
              {
                class: 'btn btn--primary btn--compact',
                type: 'button',
                disabled: busy,
                onclick: async () => {
                  installing.add(pack.id);
                  render();
                  toast(\`Скачиваем и создаём сборку «\${pack.title}»…\`, 'info', 5000);
                  try {
                    const created = await api.mods.installModpack({ projectId: pack.id, title: pack.title });
                    await loadInitialData();
                    toast(\`Сборка «\${created.build.name}» (\${created.build.gameVersion}) установлена и выбрана!\`, 'success', 6000);
                  } catch (e) {
                    toast(errorMessage(e), 'error', 7000);
                  } finally {
                    installing.delete(pack.id);
                    render();
                  }
                },
              },
              busy ? 'Установка…' : 'Установить',
            ),
          ),
        );
      })
    );
  }

  async function runSearch() {
    catalogList.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, 'Загружаем каталог сборок Modrinth…')));
    try {
      const res = await api.mods.searchModpacks({ query, sort });
      hits = res?.hits || [];
      render();
    } catch (e) {
      catalogList.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, errorMessage(e))));
    }
  }

  const element = h(
    'section',
    { class: 'page page--mods', 'aria-label': 'Готовые сборки Modrinth' },
    h(
      'div',
      { class: 'mods-panel' },
      h('div', { class: 'toolbar' }, h('div', { class: 'input-with-icon toolbar__search' }, icon('search'), searchInput), sortSelect),
      catalogList,
    ),
  );

  return {
    element,
    onShow: () => {
      if (!hits.length) runSearch();
    },
  };
}
`, 'utf8');
console.log('[OK] Страница Модпаки оформлена 1 в 1 как вкладка Моды!');