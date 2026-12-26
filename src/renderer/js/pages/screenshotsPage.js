import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { errorMessage, versionTitle } from '../core/format.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/modal.js';
import { formatSize } from '../components/projectIcon.js';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function createScreenshotsPage() {
  let context = null;
  let directory = null;
  let items = [];
  let status = 'idle';

  const buildBar = h('div', { class: 'mods-build surface' });
  const grid = h('div', {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
      gap: '14px',
    },
  });
  const refreshBtn = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: refresh }, 'Обновить');

  const element = h(
    'section',
    { class: 'content-view', 'aria-label': 'Скриншоты' },
    h(
      'header',
      { class: 'page-header' },
      h(
        'div',
        null,
        h('h2', { class: 'page-title page-title--small' }, 'Скриншоты'),
        h('p', { class: 'page-subtitle' }, 'Снимки экрана из выбранной сборки (клавиша F2 в игре). Нажмите на картинку для просмотра.'),
      ),
      refreshBtn,
    ),
    buildBar,
    grid,
  );

  function openLightbox(shot) {
    const overlay = h(
      'div',
      {
        style: {
          position: 'fixed',
          inset: '0',
          zIndex: '9999',
          background: 'rgba(8, 12, 16, 0.88)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          gap: '14px',
        },
        onclick: (e) => {
          if (e.target === overlay) overlay.remove();
        },
      },
      h('img', {
        src: shot.previewDataUrl,
        alt: shot.fileName,
        style: {
          maxWidth: '90vw',
          maxHeight: '78vh',
          borderRadius: '14px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        },
      }),
      h(
        'div',
        { class: 'settings-row' },
        h('span', { class: 'badge badge--muted' }, `${shot.fileName} (${shot.width}×${shot.height})`),
        h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => exportShot(shot) }, 'Сохранить как…'),
        h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => overlay.remove() }, 'Закрыть'),
      ),
    );
    document.body.append(overlay);
  }

  function renderBuildBar() {
    if (!context?.versionId) {
      buildBar.replaceChildren(
        h('div', { class: 'mods-build__info' }, h('span', { class: 'mods-build__label' }, 'Сборка'), h('strong', null, 'не выбрана')),
      );
      return;
    }
    buildBar.replaceChildren(
      h(
        'div',
        { class: 'mods-build__info' },
        h('span', { class: 'mods-build__label' }, 'Сборка'),
        h('strong', null, versionTitle(context.versionId, { loader: context.detectedLoader, gameVersion: context.gameVersion })),
        h('span', { class: 'badge badge--muted' }, `Всего: ${items.length}`),
      ),
      h(
        'div',
        { class: 'mods-build__controls' },
        h(
          'button',
          {
            class: 'btn btn--secondary btn--compact',
            type: 'button',
            onclick: () => directory && api.app.openFolder(directory).catch((e) => toast(errorMessage(e), 'error')),
          },
          icon('folder'),
          'Папка screenshots',
        ),
      ),
    );
  }

  function renderGrid() {
    if (!context?.versionId) {
      grid.replaceChildren(h('div', { class: 'empty-state' }, icon('cube'), h('p', null, 'Выберите сборку, чтобы увидеть её скриншоты.')));
      return;
    }
    if (status === 'loading' && items.length === 0) {
      grid.replaceChildren(...Array.from({ length: 4 }, () => h('div', { class: 'skeleton', style: { height: '190px' } })));
      return;
    }
    if (items.length === 0) {
      grid.replaceChildren(h('div', { class: 'empty-state' }, icon('cube'), h('p', null, 'Скриншотов пока нет. Нажмите F2 во время игры в Minecraft, и они появятся здесь.')));
      return;
    }
    grid.replaceChildren(
      ...items.map((shot) =>
        h(
          'article',
          { class: 'surface', style: { padding: '10px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('img', {
            src: shot.previewDataUrl,
            alt: shot.fileName,
            style: { width: '100%', height: '135px', objectFit: 'cover', borderRadius: '10px', cursor: 'pointer' },
            onclick: () => openLightbox(shot),
          }),
          h('div', { style: { fontSize: '13px', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, shot.fileName),
          h('div', { style: { fontSize: '12px', opacity: '0.75' } }, `${shot.width}×${shot.height} · ${formatSize(shot.sizeBytes)} · ${dateFormat.format(new Date(shot.createdAt))}`),
          h(
            'div',
            { class: 'settings-row', style: { marginTop: 'auto', justifyContent: 'space-between' } },
            h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => exportShot(shot) }, 'Сохранить'),
            h('button', { class: 'icon-button', type: 'button', title: 'Удалить', onclick: () => removeShot(shot) }, icon('close')),
          ),
        ),
      ),
    );
  }

  async function exportShot(shot) {
    try {
      const res = await api.content.exportScreenshot(shot.fileName);
      if (res) toast(`Скриншот сохранён: ${res.filePath}`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function removeShot(shot) {
    const ok = await confirmDialog({
      title: 'Удалить скриншот?',
      message: `Файл ${shot.fileName} будет удалён безвозвратно.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.content.removeScreenshot(shot.fileName);
      toast('Скриншот удалён', 'success');
      await refresh();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function refresh() {
    status = 'loading';
    renderGrid();
    try {
      const res = await api.content.screenshots();
      directory = res.directory;
      items = res.items || [];
    } catch (e) {
      items = [];
      toast(errorMessage(e), 'error');
    }
    status = 'ready';
    renderBuildBar();
    renderGrid();
  }

  return {
    element,
    async onShow() {
      try {
        context = await api.content.context();
      } catch (e) {
        toast(errorMessage(e), 'error');
        return;
      }
      renderBuildBar();
      await refresh();
    },
  };
}
