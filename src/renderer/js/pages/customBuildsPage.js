import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { assetUrl } from '../core/assets.js';
import { errorMessage, versionTitle } from '../core/format.js';
import { store } from '../state/appStore.js';
import { loadCatalog, playVersion, refreshBuilds, refreshInstalled } from '../state/actions.js';
import { toast } from '../components/toast.js';
import { createSegmented } from '../components/controls.js';
import { confirmDialog, openModal } from '../components/modal.js';

const MAX_BUILDS = 50;
const LOADERS = [
  { value: 'vanilla', label: 'Vanilla' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'quilt', label: 'Quilt' },
  { value: 'forge', label: 'Forge' },
  { value: 'neoforge', label: 'NeoForge' },
];
const PRESET_ICONS = [
  { id: 'preset:crafting-table', label: 'Верстак', path: 'ui/items/crafting-table.png' },
  { id: 'preset:grass-block', label: 'Блок травы', path: 'ui/items/grass-block.png' },
  { id: 'preset:chest', label: 'Сундук', path: 'ui/items/chest.png' },
  { id: 'preset:compass', label: 'Компас', path: 'ui/items/compass.png' },
  { id: 'preset:lava-bucket', label: 'Лава', path: 'ui/items/lava-bucket.png' },
  { id: 'preset:ai-robot', label: 'Нейро', path: 'ui/items/ai-robot.png' },
];
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function resolveBuildIconSrc(iconValue) {
  if (!iconValue || typeof iconValue !== 'string') {
    return assetUrl('ui/items/crafting-table.png');
  }
  if (iconValue.startsWith('data:image/')) {
    return iconValue;
  }
  const found = PRESET_ICONS.find((p) => p.id === iconValue);
  return assetUrl(found ? found.path : 'ui/items/crafting-table.png');
}

function createBuildAvatar(iconValue, large = false) {
  const img = h('img', {
    class: large ? 'richbuild-avatar richbuild-avatar--lg' : 'richbuild-avatar',
    src: resolveBuildIconSrc(iconValue),
    alt: '',
    draggable: 'false',
  });
  img.addEventListener('error', () => {
    img.src = assetUrl('ui/items/crafting-table.png');
  });
  return img;
}

function formatSize(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export function createCustomBuildsPage() {
  let creating = false;
  let searchQuery = '';
  const supported = new Map();

  const counter = h('span', { class: 'badge badge--muted' });
  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Поиск по названию или версии…',
    'aria-label': 'Поиск сборок',
    autocomplete: 'off',
    oninput: (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      render();
    },
  });

  const importButton = h(
    'button',
    { class: 'btn btn--secondary btn--compact', type: 'button', onclick: importBuild },
    icon('download'),
    'Импорт .richpack',
  );
  const createButton = h(
    'button',
    { class: 'btn btn--primary btn--compact', type: 'button', onclick: openCreateModal },
    icon('cube'),
    'Создать сборку',
  );
  const list = h('div', { class: 'richbuild-grid' });

  const element = h(
    'section',
    { class: 'content-view', 'aria-label': 'Сборки' },
    h(
      'header',
      { class: 'page-header' },
      h(
        'div',
        null,
        h('h2', { class: 'page-title page-title--small' }, 'Мои сборки'),
        h(
          'p',
          { class: 'page-subtitle' },
          'Изолированные профили со своими модами, мирами и обложками. Нажмите на карточку сборки, чтобы управлять модами, настройками и .richpack.',
        ),
      ),
      h('div', { class: 'settings-row' }, counter, importButton, createButton),
    ),
    h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'input-with-icon toolbar__search' }, icon('search'), searchInput),
    ),
    list,
  );

  function builds() {
    return store.get().builds ?? [];
  }

  function releases() {
    return (store.get().catalog ?? [])
      .filter((entry) => !entry.loader && entry.type === 'release')
      .slice(0, 80);
  }

  async function applySettings(settings) {
    if (settings) {
      store.set({ settings });
    }
    await Promise.all([refreshBuilds(), refreshInstalled(), loadCatalog()]);
  }

  function renderIconPicker(currentIcon, onChange) {
    const preview = createBuildAvatar(currentIcon, true);
    let selectedValue = currentIcon || 'preset:crafting-table';

    const presetButtons = PRESET_ICONS.map((preset) => {
      const btn = h(
        'button',
        {
          class: `richbuild-preset${selectedValue === preset.id ? ' is-active' : ''}`,
          type: 'button',
          title: preset.label,
          onclick: () => {
            selectedValue = preset.id;
            delete preview.dataset.grassOriginal; delete preview.dataset.grassSize; preview.src = resolveBuildIconSrc(selectedValue);
            presetButtons.forEach((b) => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            onChange(selectedValue);
          },
        },
        h('img', { src: assetUrl(preset.path), alt: preset.label }),
      );
      return btn;
    });

    const uploadBtn = h(
      'button',
      {
        class: 'btn btn--secondary btn--compact',
        type: 'button',
        onclick: async () => {
          try {
            const dataUrl = await api.builds.pickIcon();
            if (dataUrl) {
              selectedValue = dataUrl;
              delete preview.dataset.grassOriginal; delete preview.dataset.grassSize; preview.src = dataUrl;
              presetButtons.forEach((b) => b.classList.remove('is-active'));
              onChange(selectedValue);
            }
          } catch (err) {
            toast(errorMessage(err), 'error');
          }
        },
      },
      'Загрузить картинку…',
    );

    return h(
      'div',
      { class: 'richbuild-icon-picker' },
      preview,
      h(
        'div',
        { class: 'richbuild-icon-picker__controls' },
        h('div', { class: 'richbuild-presets' }, ...presetButtons),
        uploadBtn,
      ),
    );
  }

  function openCreateModal() {
    if (creating) return;
    let selectedLoader = 'fabric';
    let selectedIcon = 'preset:crafting-table';

    const nameInput = h('input', {
      class: 'input',
      type: 'text',
      maxlength: '32',
      placeholder: 'Например: Выживание 1.21 или FPS Boost',
      autocomplete: 'off',
    });
    const descInput = h('input', {
      class: 'input',
      type: 'text',
      maxlength: '140',
      placeholder: 'Короткое описание сборки (необязательно)',
      autocomplete: 'off',
    });
    const versionSelect = h('select', { class: 'input input--select' });

    const submitBtn = h(
      'button',
      { class: 'btn btn--primary btn--compact', type: 'button' },
      'Создать сборку',
    );
    const cancelBtn = h(
      'button',
      { class: 'btn btn--ghost btn--compact', type: 'button' },
      'Отмена',
    );

    async function fillVersions() {
      versionSelect.disabled = true;
      submitBtn.disabled = true;
      let ids = releases().map((entry) => entry.id);
      if (selectedLoader !== 'vanilla') {
        if (!supported.has(selectedLoader)) {
          try {
            supported.set(
              selectedLoader,
              new Set(await api.versions.loaderGameVersions(selectedLoader)),
            );
          } catch (error) {
            toast(errorMessage(error), 'error');
            supported.set(selectedLoader, new Set());
          }
        }
        ids = ids.filter((id) => supported.get(selectedLoader).has(id));
      }
      const prev = versionSelect.value;
      versionSelect.replaceChildren(...ids.map((id) => h('option', { value: id }, id)));
      if (ids.includes(prev)) versionSelect.value = prev;
      versionSelect.disabled = false;
      submitBtn.disabled = ids.length === 0;
    }

    const loaderSeg = createSegmented({
      options: LOADERS,
      value: selectedLoader,
      onChange: (val) => {
        selectedLoader = val;
        fillVersions();
      },
    });

    const modal = openModal({
      title: 'Создание новой сборки',
      wide: true,
      content: h(
        'div',
        { class: 'richbuild-modal-form' },
        h(
          'div',
          { class: 'richbuild-field' },
          h('label', { class: 'richbuild-label' }, 'Обложка сборки'),
          renderIconPicker(selectedIcon, (v) => {
            selectedIcon = v;
          }),
        ),
        h(
          'div',
          { class: 'richbuild-field' },
          h('label', { class: 'richbuild-label' }, 'Название сборки'),
          nameInput,
        ),
        h(
          'div',
          { class: 'richbuild-field' },
          h('label', { class: 'richbuild-label' }, 'Описание'),
          descInput,
        ),
        h(
          'div',
          { class: 'richbuild-field' },
          h('label', { class: 'richbuild-label' }, 'Загрузчик модов'),
          loaderSeg.element,
        ),
        h(
          'div',
          { class: 'richbuild-field' },
          h('label', { class: 'richbuild-label' }, 'Версия Minecraft'),
          versionSelect,
        ),
      ),
      footer: [cancelBtn, submitBtn],
    });

    cancelBtn.onclick = () => modal.close();
    submitBtn.onclick = async () => {
      if (creating) return;
      creating = true;
      submitBtn.disabled = true;
      cancelBtn.disabled = true;
      submitBtn.textContent = 'Устанавливаю ядро…';
      try {
        const { build, settings } = await api.builds.create({
          name: nameInput.value,
          description: descInput.value,
          icon: selectedIcon,
          loader: selectedLoader,
          gameVersion: versionSelect.value,
        });
        await applySettings(settings);
        toast(`Сборка «${build.name}» создана и выбрана!`, 'success', 5000);
        modal.close();
      } catch (error) {
        toast(errorMessage(error), 'error', 8000);
        submitBtn.disabled = false;
        cancelBtn.disabled = false;
        submitBtn.textContent = 'Создать сборку';
      } finally {
        creating = false;
      }
    };

    fillVersions();
  }

  function openBuildManager(build) {
    let currentTab = 'mods';
    let mods = [];
    let loadingMods = true;
    let updatingMods = false;
    const tabHost = h('div', { class: 'richbuild-tab-body' });

    const tabs = createSegmented({
      options: [
        { value: 'mods', label: 'Моды сборки' },
        { value: 'settings', label: 'Настройки и обложка' },
        { value: 'export', label: 'Экспорт .richpack' },
      ],
      value: currentTab,
      onChange: (val) => {
        currentTab = val;
        renderTab();
      },
    });

    const modal = openModal({
      title: `Сборка: ${build.name}`,
      wide: true,
      content: h(
        'div',
        { class: 'richbuild-manager' },
        h(
          'div',
          { class: 'richbuild-manager__head surface' },
          createBuildAvatar(build.icon, true),
          h(
            'div',
            { class: 'richbuild-manager__info' },
            h('div', { class: 'richbuild-manager__title' }, build.name),
            h(
              'div',
              { class: 'richbuild-manager__sub' },
              versionTitle(build.versionId, {
                loader: build.loader === 'vanilla' ? null : build.loader,
                gameVersion: build.gameVersion,
              }),
            ),
            build.description
              ? h('div', { class: 'richbuild-manager__desc' }, build.description)
              : null,
          ),
          h(
            'div',
            { class: 'settings-row' },
            h(
              'button',
              {
                class: 'btn btn--secondary btn--compact',
                type: 'button',
                onclick: () => openFolder(build),
              },
              icon('folder'),
              'Папка',
            ),
            h(
              'button',
              {
                class: 'btn btn--primary btn--compact',
                type: 'button',
                onclick: () => {
                  modal.close();
                  play(build);
                },
              },
              icon('play'),
              'Играть',
            ),
          ),
        ),
        tabs.element,
        tabHost,
      ),
    });

    async function loadModsList() {
      loadingMods = true;
      renderTab();
      try {
        mods = await api.builds.modsList(build.id);
      } catch (err) {
        toast(errorMessage(err), 'error');
        mods = [];
      } finally {
        loadingMods = false;
        if (currentTab === 'mods') renderTab();
      }
    }

    async function checkAndUpdateMods() {
      if (updatingMods) return;
      updatingMods = true;
      renderTab();
      try {
        toast('Проверяю обновления модов на Modrinth…', 'info', 3500);
        const res = await api.builds.modsUpdate(build.id);
        if (res.updated > 0) {
          toast(`Обновлено модов: ${res.updated} из ${res.checked}!`, 'success', 6000);
        } else {
          toast(
            `Проверено модов: ${res.checked}. Все моды уже актуальной версии!`,
            'success',
            5000,
          );
        }
        await loadModsList();
      } catch (err) {
        toast(errorMessage(err), 'error', 7000);
      } finally {
        updatingMods = false;
        if (currentTab === 'mods') renderTab();
      }
    }

    function renderModsTab() {
      if (build.loader === 'vanilla') {
        tabHost.replaceChildren(
          h(
            'div',
            { class: 'empty-state' },
            icon('cube'),
            h('p', null, 'Это Vanilla-сборка без загрузчика модов.'),
          ),
        );
        return;
      }

      const updateBtn = h(
        'button',
        {
          class: 'btn btn--primary btn--compact',
          type: 'button',
          disabled: updatingMods || loadingMods || mods.length === 0,
          onclick: checkAndUpdateMods,
        },
        icon('download'),
        updatingMods ? 'Обновляю моды…' : 'Обновить все моды',
      );

      const headerBar = h(
        'div',
        { class: 'settings-row', style: { justifyContent: 'space-between', marginBottom: '12px' } },
        h(
          'span',
          { class: 'text-muted', style: { fontSize: '13px' } },
          loadingMods ? 'Загрузка списка…' : `Установлено модов: ${mods.length}`,
        ),
        updateBtn,
      );

      if (loadingMods) {
        tabHost.replaceChildren(headerBar, h('div', { class: 'skeleton', style: { height: '64px' } }));
        return;
      }

      if (mods.length === 0) {
        tabHost.replaceChildren(
          headerBar,
          h(
            'div',
            { class: 'empty-state' },
            icon('cube'),
            h(
              'p',
              null,
              'В этой сборке пока нет модов. Выберите её и скачайте моды во вкладке «Моды» или положите .jar в папку сборки.',
            ),
          ),
        );
        return;
      }

      const rows = mods.map((mod) =>
        h(
          'div',
          { class: `list-row mod-row surface${mod.enabled ? '' : ' is-disabled'}` },
          h('img', {
            class: 'mod-icon',
            src: mod.iconUrl || assetUrl('ui/items/chest.png'),
            alt: '',
            style: { width: '40px', height: '40px' },
          }),
          h(
            'div',
            { class: 'mod-row__meta' },
            h(
              'div',
              { class: 'mod-row__title' },
              h('span', { class: 'mod-row__name', style: { fontSize: '14px' } }, mod.title),
              !mod.enabled ? h('span', { class: 'badge badge--muted' }, 'Отключён') : null,
            ),
            h(
              'div',
              { class: 'build-row__sub' },
              `${mod.fileName} · ${formatSize(mod.size)}${mod.versionNumber ? ` · v${mod.versionNumber}` : ''}`,
            ),
          ),
          h(
            'div',
            { class: 'settings-row' },
            h(
              'button',
              {
                class: 'btn btn--ghost btn--compact',
                type: 'button',
                onclick: async () => {
                  mods = await api.builds.modsToggle(build.id, mod.fileName);
                  renderTab();
                },
              },
              mod.enabled ? 'Выключить' : 'Включить',
            ),
            h(
              'button',
              {
                class: 'icon-button',
                type: 'button',
                title: 'Удалить мод',
                onclick: async () => {
                  mods = await api.builds.modsRemove(build.id, mod.fileName);
                  toast(`Мод ${mod.title} удалён`, 'success');
                  renderTab();
                },
              },
              icon('close'),
            ),
          ),
        ),
      );

      tabHost.replaceChildren(
        headerBar,
        h('div', { class: 'build-list', style: { maxHeight: '320px', overflowY: 'auto' } }, ...rows),
      );
    }

    function renderSettingsTab() {
      let editName = build.name;
      let editDesc = build.description || '';
      let editIcon = build.icon || 'preset:crafting-table';

      const nameField = h('input', {
        class: 'input',
        type: 'text',
        maxlength: '32',
        value: editName,
        oninput: (e) => {
          editName = e.target.value;
        },
      });
      const descField = h('input', {
        class: 'input',
        type: 'text',
        maxlength: '140',
        value: editDesc,
        placeholder: 'Описание сборки',
        oninput: (e) => {
          editDesc = e.target.value;
        },
      });

      const saveBtn = h(
        'button',
        {
          class: 'btn btn--primary btn--compact',
          type: 'button',
          onclick: async () => {
            try {
              const updated = await api.builds.update(build.id, {
                name: editName,
                description: editDesc,
                icon: editIcon,
              });
              Object.assign(build, updated);
              await refreshBuilds();
              toast('Настройки сборки сохранены!', 'success');
              modal.close();
            } catch (err) {
              toast(errorMessage(err), 'error');
            }
          },
        },
        'Сохранить изменения',
      );

      const deleteBtn = h(
        'button',
        {
          class: 'btn btn--secondary btn--danger btn--compact',
          type: 'button',
          onclick: async () => {
            modal.close();
            await remove(build);
          },
        },
        'Удалить сборку',
      );

      tabHost.replaceChildren(
        h(
          'div',
          { class: 'richbuild-modal-form' },
          h(
            'div',
            { class: 'richbuild-field' },
            h('label', { class: 'richbuild-label' }, 'Обложка сборки'),
            renderIconPicker(editIcon, (v) => {
              editIcon = v;
            }),
          ),
          h(
            'div',
            { class: 'richbuild-field' },
            h('label', { class: 'richbuild-label' }, 'Название'),
            nameField,
          ),
          h(
            'div',
            { class: 'richbuild-field' },
            h('label', { class: 'richbuild-label' }, 'Описание'),
            descField,
          ),
          h(
            'div',
            { class: 'settings-row', style: { justifyContent: 'space-between', marginTop: '8px' } },
            deleteBtn,
            saveBtn,
          ),
        ),
      );
    }

    function renderExportTab() {
      const checks = {
        mods: true,
        config: true,
        resourcepacks: true,
        shaderpacks: true,
        includeOptions: true,
      };

      const makeCheck = (key, label, hint) => {
        const cb = h('input', {
          type: 'checkbox',
          checked: checks[key],
          onchange: (e) => {
            checks[key] = e.target.checked;
          },
        });
        return h(
          'label',
          { class: 'richbuild-check surface' },
          cb,
          h(
            'div',
            null,
            h('div', { style: { fontWeight: '600', fontSize: '14px' } }, label),
            h('div', { class: 'build-row__sub' }, hint),
          ),
        );
      };

      const exportNowBtn = h(
        'button',
        {
          class: 'btn btn--primary btn--compact',
          type: 'button',
          onclick: async () => {
            const dirs = ['mods', 'config', 'resourcepacks', 'shaderpacks'].filter((k) => checks[k]);
            try {
              toast('Создаю файл .richpack…', 'info', 3000);
              const res = await api.builds.exportBuild(build.id, {
                dirs,
                includeOptions: checks.includeOptions,
              });
              if (res) {
                toast(`Сборка экспортирована: ${res.filePath}`, 'success', 6000);
              }
            } catch (err) {
              toast(errorMessage(err), 'error', 7000);
            }
          },
        },
        icon('download'),
        'Сохранить как .richpack',
      );

      tabHost.replaceChildren(
        h(
          'div',
          { class: 'richbuild-modal-form' },
          h(
            'p',
            { class: 'settings-card__desc' },
            'Выберите, что включить в файл .richpack. Обложка, название и версия ядра сохранятся автоматически.',
          ),
          makeCheck('mods', 'Моды (mods)', 'Все установленные .jar модификации'),
          makeCheck('config', 'Конфиги (config)', 'Настройки модов и горячие клавиши'),
          makeCheck('resourcepacks', 'Ресурспаки (resourcepacks)', 'Текстуры и звуки'),
          makeCheck('shaderpacks', 'Шейдеры (shaderpacks)', 'Пакеты шейдеров'),
          makeCheck('includeOptions', 'Настройки игры и серверы', 'Файлы options.txt и servers.dat'),
          h(
            'div',
            { class: 'settings-row', style: { justifyContent: 'flex-end', marginTop: '8px' } },
            exportNowBtn,
          ),
        ),
      );
    }

    function renderTab() {
      if (currentTab === 'mods') renderModsTab();
      else if (currentTab === 'settings') renderSettingsTab();
      else renderExportTab();
    }

    loadModsList();
  }

  async function select(build) {
    try {
      await applySettings(await api.builds.select(build.id));
      toast(`Выбрана сборка «${build.name}»`, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function play(build) {
    if (store.get().settings?.selectedBuildId !== build.id) {
      await select(build);
    }
    playVersion(build.versionId);
  }

  async function remove(build) {
    const confirmed = await confirmDialog({
      title: `Удалить сборку «${build.name}»?`,
      message:
        'Будут удалены её папка, моды, миры и настройки. Резервные копии миров останутся в папке резервных копий.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!confirmed) return;
    try {
      const { settings } = await api.builds.remove(build.id);
      await applySettings(settings);
      toast(`Сборка «${build.name}» удалена`, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  async function importBuild() {
    if (creating) return;
    creating = true;
    importButton.disabled = true;
    createButton.disabled = true;
    try {
      toast('Импортирую .richpack и устанавливаю ядро…', 'info', 5000);
      const res = await api.builds.importBuild();
      if (res) {
        await applySettings(res.settings);
        toast(`Сборка «${res.build.name}» импортирована и выбрана!`, 'success', 6000);
      }
    } catch (error) {
      toast(errorMessage(error), 'error', 8000);
    } finally {
      creating = false;
      importButton.disabled = false;
      createButton.disabled = false;
      render();
    }
  }

  function openFolder(build) {
    const root = store.get().settings?.gameDirectory;
    if (root) {
      const folderPath = `${String(root).replace(/[\\/]+$/, '')}\\instances\\${build.id}`;
      api.app.openFolder(folderPath).catch((error) => toast(errorMessage(error), 'error'));
    }
  }

  function render() {
    const all = builds();
    const selectedId = store.get().settings?.selectedBuildId;
    counter.textContent = `${all.length} / ${MAX_BUILDS}`;
    createButton.disabled = all.length >= MAX_BUILDS || creating;

    const filtered = searchQuery
      ? all.filter(
          (b) =>
            b.name.toLowerCase().includes(searchQuery) ||
            b.gameVersion.toLowerCase().includes(searchQuery) ||
            (b.loader || '').toLowerCase().includes(searchQuery),
        )
      : all;

    if (all.length === 0) {
      list.replaceChildren(
        h(
          'div',
          { class: 'empty-state surface' },
          icon('cube'),
          h('p', null, 'Своих сборок пока нет.'),
          h(
            'p',
            { class: 'text-muted', style: { fontSize: '13px' } },
            'Нажмите «Создать сборку» или импортируйте готовый файл .richpack.',
          ),
        ),
      );
      return;
    }

    if (filtered.length === 0) {
      list.replaceChildren(
        h(
          'div',
          { class: 'empty-state' },
          icon('search'),
          h('p', null, 'Ничего не найдено по запросу.'),
        ),
      );
      return;
    }

    list.replaceChildren(
      ...filtered.map((build) => {
        const selected = build.id === selectedId;
        const loaderBadge = (build.loader || 'vanilla').toUpperCase();
        const created = Number.isNaN(Date.parse(build.createdAt))
          ? ''
          : dateFormat.format(new Date(build.createdAt));

        return h(
          'article',
          {
            class: `richbuild-card surface${selected ? ' richbuild-card--selected' : ''}`,
            onclick: (e) => {
              if (e.target.closest('button')) return;
              openBuildManager(build);
            },
          },
          h(
            'div',
            { class: 'richbuild-card__top' },
            createBuildAvatar(build.icon, false),
            h(
              'div',
              { class: 'richbuild-card__meta' },
              h(
                'div',
                { class: 'richbuild-card__title' },
                h('span', { class: 'richbuild-card__name' }, build.name),
                selected ? h('span', { class: 'badge badge--ok' }, 'Активна') : null,
              ),
              h(
                'div',
                { class: 'richbuild-card__badges' },
                h('span', { class: 'badge' }, `${loaderBadge} ${build.gameVersion}`),
                created
                  ? h('span', { class: 'text-muted', style: { fontSize: '12px' } }, created)
                  : null,
              ),
            ),
          ),
          build.description ? h('p', { class: 'richbuild-card__desc' }, build.description) : null,
          h(
            'div',
            { class: 'richbuild-card__footer' },
            h(
              'button',
              { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => play(build) },
              icon('play'),
              'Играть',
            ),
            selected
              ? null
              : h(
                  'button',
                  { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => select(build) },
                  'Выбрать',
                ),
            h(
              'button',
              {
                class: 'btn btn--secondary btn--compact',
                type: 'button',
                onclick: () => openBuildManager(build),
              },
              'Управление',
            ),
          ),
        );
      }),
    );
  }

  store.subscribe(['builds', 'settings'], render);
  render();

  return {
    element,
    async onShow() {
      await refreshBuilds();
      render();
    },
  };
}