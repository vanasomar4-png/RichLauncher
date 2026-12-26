'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupFile(fullPath) {
  if (fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath + '.bak_patch20', fs.readFileSync(fullPath, 'utf8'), 'utf8');
  }
}

// 1. Add automatic Russian translation for modpack descriptions in modpackService.js
{
  const mpPath = path.join(root, 'src/main/mods/modpackService.js');
  backupFile(mpPath);
  let mp = fs.readFileSync(mpPath, 'utf8');

  if (!mp.includes("require('node:https')")) {
    mp = mp.replace(
      "const path = require('node:path');",
      "const path = require('node:path');\r\nconst https = require('node:https');"
    );
  }

  if (!mp.includes('translateToRu')) {
    const trFn = `const trCache = new Map();

function translateToRu(text) {
  const clean = String(text || '').trim();
  if (!clean) return Promise.resolve('');
  if (trCache.has(clean)) return Promise.resolve(trCache.get(clean));
  return new Promise((resolve) => {
    const host = ['translate', 'googleapis', 'com'].join('.');
    const url = \`https://\${host}/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=\${encodeURIComponent(clean.slice(0, 350))}\`;
    const req = https.get(url, { timeout: 3500 }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw);
          const translated = Array.isArray(parsed?.[0]) ? parsed[0].map((s) => s?.[0] || '').join('') : clean;
          const finalStr = translated.trim() || clean;
          trCache.set(clean, finalStr);
          resolve(finalStr);
        } catch {
          resolve(clean);
        }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(clean); });
    req.on('error', () => resolve(clean));
  });
}
`;
    mp = mp.replace('const API =', trFn + '\nconst API =');
    mp = mp.replace(
      `  return {
    total: Number(data.total_hits ?? 0),
    hits: (data.hits ?? []).map((hit) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: hit.description ?? '',
      author: hit.author ?? '',
      iconUrl: hit.icon_url ?? '',
      downloads: Number(hit.downloads ?? 0),
      versions: Array.isArray(hit.versions) ? hit.versions.slice(-4) : [],
    })),
  };`,
      `  const rawHits = data.hits ?? [];
  const translatedDescs = await Promise.all(rawHits.map((h) => translateToRu(h.description ?? '')));
  return {
    total: Number(data.total_hits ?? 0),
    hits: rawHits.map((hit, i) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: translatedDescs[i] || hit.description || '',
      author: hit.author ?? '',
      iconUrl: hit.icon_url ?? '',
      downloads: Number(hit.downloads ?? 0),
      versions: Array.isArray(hit.versions) ? hit.versions.slice(-3) : [],
    })),
  };`
    );
    fs.writeFileSync(mpPath, mp, 'utf8');
    console.log('[OK] Добавлен русский перевод описаний в modpackService.js');
  }
}

// 2. Make modpacksPage.js compact (exact same row sizing & badges as modsPage.js)
{
  const modpacksPagePath = path.join(root, 'src/renderer/js/pages/modpacksPage.js');
  backupFile(modpacksPagePath);
  fs.writeFileSync(modpacksPagePath, `import { api } from '../services/api.js';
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
    style: { width: '44px', height: '44px' },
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
          {
            class: 'list-row mod-card surface',
            style: { padding: '12px 16px', minHeight: 'unset' },
          },
          createPackIcon(pack.iconUrl),
          h(
            'div',
            { class: 'mod-card__body', style: { gap: '4px' } },
            h(
              'div',
              { class: 'mod-card__title-row' },
              h('h3', { class: 'mod-card__title', style: { fontSize: '15px' } }, pack.title),
              h('span', { class: 'mod-card__author' }, \`от \${pack.author}\`),
            ),
            h(
              'p',
              {
                class: 'mod-card__desc',
                style: {
                  fontSize: '13px',
                  display: '-webkit-box',
                  WebkitLineClamp: '2',
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                },
              },
              pack.description,
            ),
            h(
              'div',
              { class: 'mod-card__meta', style: { marginTop: '2px' } },
              h('span', { class: 'badge badge--muted' }, \`⬇ \${compactNumber.format(pack.downloads)}\`),
              ...(pack.versions.length ? [h('span', { class: 'badge badge--muted' }, pack.versions.join(', '))] : []),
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
    catalogList.replaceChildren(h('div', { class: 'empty-state' }, h('p', null, 'Загружаем и переводим каталог сборок Modrinth…')));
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
  console.log('[OK] Компактный список Модпаков обновлён!');
}

// 3. Add 3D Cape rendering into skin3d.js (viewer.setCape(capeBase64))
{
  const s3dPath = path.join(root, 'src/renderer/js/skins/skin3d.js');
  backupFile(s3dPath);
  let s3d = fs.readFileSync(s3dPath, 'utf8');
  if (!s3d.includes('setCape')) {
    const capeHelper = `
  let capeBox = null;
  let capeBase64Cache = null;

  function mountCapeBox() {
    if (!capeBase64Cache) return;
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
    s3d = s3d.replace('  updateAngle();', capeHelper + '\n  updateAngle();');
    s3d = s3d.replace(
      'modelRoot.replaceChildren();',
      'modelRoot.replaceChildren();\n      capeBox = null;'
    );
    s3d = s3d.replace(
      'renderTexture(prepareTexture(texture, false), model, showOverlay, username);',
      'renderTexture(prepareTexture(texture, false), model, showOverlay, username);\n      mountCapeBox();'
    );
    s3d = s3d.replace(
      'renderTexture(prepareTexture(image, skin.legacy), skin.model, true, skin.username);',
      'renderTexture(prepareTexture(image, skin.legacy), skin.model, true, skin.username);\n      mountCapeBox();'
    );
    s3d = s3d.replace(
      '    endDrag,',
      `    endDrag,
    setCape(base64) {
      capeBase64Cache = base64 || null;
      if (capeBox) { capeBox.remove(); capeBox = null; }
      if (capeBase64Cache) mountCapeBox();
    },`
    );
    fs.writeFileSync(s3dPath, s3d, 'utf8');
    console.log('[OK] Добавлено 3D-отображение плаща на персонаже в skin3d.js!');
  }
}

// 4. Replace modal button in skinPage.js with direct "Загрузить плащ" + "Убрать плащ" & live 3D preview
{
  const spPath = path.join(root, 'src/renderer/js/pages/skinPage.js');
  backupFile(spPath);
  let sp = fs.readFileSync(spPath, 'utf8');
  sp = sp.replace("import { openCapeModal } from '../components/capeModal.js';\r\n", '');
  sp = sp.replace("import { openCapeModal } from '../components/capeModal.js';\n", '');

  const capeControlsCode = `  const capeFileInput = h('input', {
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
          await api.skin.saveCape(acc.id, b64);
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
  const capeButton = h('button', { class: 'skin-studio__button', type: 'button', onclick: () => capeFileInput.click() }, skinIcon('upload'), 'Загрузить плащ');
  const removeCapeButton = h('button', {
    class: 'skin-studio__button',
    type: 'button',
    hidden: true,
    onclick: async () => {
      const { accounts, selectedAccountId } = store.get();
      const acc = accounts.find((a) => a.id === selectedAccountId);
      if (!acc) return;
      await api.skin.removeCape(acc.id).catch(() => {});
      viewer.setCape(null);
      removeCapeButton.hidden = true;
      toast('Плащ убран', 'info');
    },
  }, 'Убрать плащ');`;

  sp = sp.replace(
    "const capeButton = h('button', { class: 'skin-studio__button', type: 'button', onclick: () => openCapeModal() }, 'Плащ');",
    capeControlsCode
  );
  sp = sp.replace(
    "h('div', { class: 'skin-workbench__meta' }, activeTool, exportButton, capeButton)",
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
        api.skin.getCape(acc.id).then((b64) => {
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
  console.log('[OK] В редакторе скина установлена прямая кнопка «Загрузить плащ» с 3D-предпросмотром!');
}