import { api } from '../services/api.js';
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
    class: `mod-icon${url ? '' : ' mod-icon--placeholder'}`,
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
            style: {
              display: 'grid',
              gridTemplateColumns: '48px minmax(0, 1fr) auto',
              alignItems: 'center',
              gap: '14px',
              padding: '12px 16px',
              height: 'auto',
              minHeight: '76px',
            },
          },
          createPackIcon(pack.iconUrl),
          h(
            'div',
            { class: 'mod-card__body', style: { gap: '4px' } },
            h(
              'div',
              { class: 'mod-card__title-row' },
              h('h3', { class: 'mod-card__title', style: { fontSize: '15px' } }, pack.title),
              h('span', { class: 'mod-card__author' }, `от ${pack.author}`),
            ),
            h(
              'p',
              {
                class: 'mod-card__desc',
                style: {
                  fontSize: '12.5px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  margin: '0',
                },
              },
              pack.description,
            ),
            h(
              'div',
              { class: 'mod-card__meta', style: { marginTop: '2px' } },
              h('span', { class: 'badge badge--muted' }, `⬇ ${compactNumber.format(pack.downloads)}`),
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
                  toast(`Скачиваем и создаём сборку «${pack.title}»…`, 'info', 5000);
                  try {
                    const created = await api.mods.installModpack({ projectId: pack.id, title: pack.title });
                    await loadInitialData();
                    toast(`Сборка «${created.build.name}» (${created.build.gameVersion}) установлена и выбрана!`, 'success', 6000);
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
