import os, sys
src = r'D:\RichLauncher_Base_130\source\src'
rend = os.path.join(src, 'renderer', 'js')

def read(path):
    raw = open(path, 'rb').read().decode('utf-8')
    return '\r\n' in raw, raw.replace('\r\n', '\n')

def write(path, text, crlf=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('wrote', os.path.relpath(path, src))

def patch(rel, marker, pairs, base=src):
    """Applies the replacements once: a file that already has the marker is left alone."""
    path = os.path.join(base, rel)
    crlf, text = read(path)
    if marker in text:
        print('already patched', rel)
        return
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:90]!r}')
        text = text.replace(old, new)
    write(path, text, crlf)

# ================= MAIN: GPU choice =================
write(os.path.join(src, 'main', 'system', 'gpuService.js'), r"""'use strict';

const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createLogger } = require('../core/logger');

const execFileAsync = promisify(execFile);
const log = createLogger('gpu');
const PREFERENCES_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
/** The values Windows itself writes when a program is set to "Power saving" (1) or "High performance" (2). */
const VALUES = { power: 'GpuPreference=1;', high: 'GpuPreference=2;' };

/** Video cards installed in the computer (Windows only). */
async function listGpus() {
  if (process.platform !== 'win32') {
    return [];
  }
  const script = 'Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion | ConvertTo-Json -Compress';
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 15000,
  });
  const parsed = JSON.parse(stdout.trim() || '[]');
  return (Array.isArray(parsed) ? parsed : [parsed])
    .filter((gpu) => gpu && gpu.Name)
    .map((gpu) => ({
      name: String(gpu.Name),
      memoryMb: gpu.AdapterRAM > 0 ? Math.round(gpu.AdapterRAM / 1048576) : null,
      driver: gpu.DriverVersion ? String(gpu.DriverVersion) : null,
    }));
}

/**
 * Tells Windows which video card the game's Java should use: the same registry value that
 * Settings -> Display -> Graphics writes. "windows" leaves whatever the user set there.
 */
async function applyGpuPreference(javaPath, preference, onLog = () => {}) {
  const value = VALUES[preference];
  if (process.platform !== 'win32' || !value || !javaPath) {
    return false;
  }
  const directory = path.dirname(javaPath);
  const targets = [...new Set([javaPath, path.join(directory, 'java.exe'), path.join(directory, 'javaw.exe')])];
  for (const target of targets) {
    await execFileAsync('reg.exe', ['add', PREFERENCES_KEY, '/v', target, '/t', 'REG_SZ', '/d', value, '/f'], { windowsHide: true, timeout: 10000 });
  }
  log.info(`Видеокарта для Java: ${preference === 'high' ? 'дискретная' : 'встроенная'} (${javaPath})`);
  onLog(`Видеокарта для игры: ${preference === 'high' ? 'высокая производительность (дискретная)' : 'экономия энергии (встроенная)'}`);
  return true;
}

module.exports = { listGpus, applyGpuPreference };
""")

patch('main/settings/settingsService.js', "gpuPreference", [
    ("    selectedBuildId: null,\n", "    selectedBuildId: null,\n    gpuPreference: 'windows',\n"),
    ("  result.backupKeep = intInRange(input.backupKeep, 1, 20, result.backupKeep);",
     "  result.backupKeep = intInRange(input.backupKeep, 1, 20, result.backupKeep);\n  if (['windows', 'power', 'high'].includes(input.gpuPreference)) {\n    result.gpuPreference = input.gpuPreference;\n  }"),
])
patch('main/minecraft/gameLauncher.js', "applyGpuPreference", [
    ("const { createLogger }", "const { applyGpuPreference } = require('../system/gpuService');\nconst { createLogger }"),
    ("  const child = spawn(runtime.path, args, { cwd: gameDirectory, windowsHide: true, env });",
     "  // Which video card runs the game (Windows keeps one choice per program).\n  await applyGpuPreference(runtime.path, settings.gpuPreference, onLog).catch((error) => log.warn(`Не удалось выбрать видеокарту: ${error.message}`));\n  const child = spawn(runtime.path, args, { cwd: gameDirectory, windowsHide: true, env });"),
])
patch('shared/channels.js', "gpus: 'system:gpus'", [
    ("  builds: Object.freeze({", "  system: Object.freeze({\n    gpus: 'system:gpus',\n  }),\n  builds: Object.freeze({"),
])
patch('preload/preload.js', "CHANNELS.system.gpus", [
    ("  builds: {\n    list:", "  system: {\n    gpus: () => invoke(CHANNELS.system.gpus),\n  },\n  builds: {\n    list:"),
])
patch('main/ipc/contentIpc.js', "CHANNELS.system.gpus", [
    ("const contentService = require('../content/contentService');", "const contentService = require('../content/contentService');\nconst { listGpus } = require('../system/gpuService');"),
    ("  handle(CHANNELS.content.search,", "  handle(CHANNELS.system.gpus, () => listGpus());\n  handle(CHANNELS.content.search,"),
])

# ================= RENDERER =================
patch('state/actions.js', 'export async function refreshBuilds', [
    ("export async function stopGame() {", """/** Re-reads the list of custom builds (the "Builds" section of Mods and resources). */
export async function refreshBuilds() {
  try {
    store.set({ builds: await api.builds.list() });
  } catch {
    store.set({ builds: [] });
  }
}

export async function stopGame() {"""),
], base=rend)
patch('app.js', 'refreshBuilds', [
    ("import { applyGameState, applyTaskEvent, appendLogLine, loadInitialData, startCatalogAutoRefresh } from './state/actions.js';",
     "import { applyGameState, applyTaskEvent, appendLogLine, loadInitialData, refreshBuilds, startCatalogAutoRefresh } from './state/actions.js';"),
    ("  router.navigate(store.get().settings?.startPage ?? 'home');", "  await refreshBuilds();\n  router.navigate(store.get().settings?.startPage ?? 'home');"),
], base=rend)

# plain versions from the list never use a build's folder
patch('pages/buildsPage.js', 'selectedBuildId: null', [
    ("await saveSettings({ selectedVersionId: versionId });", "await saveSettings({ selectedVersionId: versionId, selectedBuildId: null });"),
    ("onclick: () => playVersion(version.id) }", "onclick: async () => { await saveSettings({ selectedVersionId: version.id, selectedBuildId: null }); playVersion(version.id); } }"),
], base=rend)

patch('pages/homePage.js', 'selectedBuildName', [
    ("nameElement.textContent = versionId ? versionTitle(versionId, entry) :", "nameElement.textContent = versionId ? (selectedBuildName(settings, versionId) ?? versionTitle(versionId, entry)) :"),
    ("subtitleElement.textContent = entry ? ", "subtitleElement.textContent = entry ? (selectedBuildName(settings, versionId) ? 'Сборка · ' : '') + "),
    ("store.subscribe(['settings', 'catalog', 'installedIds', 'tasks', 'game', 'launching', 'accounts'], refresh);",
     "store.subscribe(['settings', 'catalog', 'installedIds', 'tasks', 'game', 'launching', 'accounts', 'builds'], refresh);"),
], base=rend)
crlf, text = read(os.path.join(rend, 'pages', 'homePage.js'))
if 'function selectedBuildName' not in text:
    text = text.rstrip('\n') + '''

/** Name of the selected custom build, or null when a plain version is selected. */
function selectedBuildName(settings, versionId) {
  const build = (store.get().builds ?? []).find((entry) => entry.id === settings?.selectedBuildId && entry.versionId === versionId);
  return build ? build.name : null;
}
'''
    write(os.path.join(rend, 'pages', 'homePage.js'), text, crlf)

write(os.path.join(rend, 'pages', 'customBuildsPage.js'), r"""import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { errorMessage, versionTitle } from '../core/format.js';
import { store } from '../state/appStore.js';
import { loadCatalog, playVersion, refreshBuilds, refreshInstalled } from '../state/actions.js';
import { toast } from '../components/toast.js';
import { createSegmented } from '../components/controls.js';
import { confirmDialog } from '../components/modal.js';
import { createProjectIcon } from '../components/projectIcon.js';

const MAX_BUILDS = 10;
const LOADERS = [
  { value: 'vanilla', label: 'Vanilla' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'quilt', label: 'Quilt' },
  { value: 'forge', label: 'Forge' },
  { value: 'neoforge', label: 'NeoForge' },
];
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

/** "Builds": up to ten own builds, each with its own mods, worlds and resources (like profiles in TLauncher). */
export function createCustomBuildsPage() {
  let formOpen = false;
  let creating = false;
  let loader = 'fabric';
  const supported = new Map(); // loader -> Set of Minecraft versions it supports

  const counter = h('span', { class: 'badge badge--muted' });
  const createButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => toggleForm(true) }, icon('download'), 'Создать сборку');
  const list = h('div', { class: 'build-list' });

  const nameInput = h('input', { class: 'input', type: 'text', maxlength: '24', placeholder: 'Название сборки (до 24 символов)', 'aria-label': 'Название сборки', autocomplete: 'off' });
  const versionSelect = h('select', { class: 'input input--select', 'aria-label': 'Версия Minecraft' });
  const loaderControl = createSegmented({ options: LOADERS, value: loader, onChange: (value) => { loader = value; fillVersions(); } });
  const formNote = h('p', { class: 'settings-card__desc' }, 'Лаунчер скачает версию и загрузчик и создаст отдельную папку: моды, миры и ресурсы этой сборки не смешиваются с другими.');
  const submitButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: create }, 'Создать');
  const cancelButton = h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => toggleForm(false) }, 'Отмена');
  const form = h(
    'div',
    { class: 'surface settings-card', hidden: true },
    h('div', { class: 'settings-card__title' }, 'Новая сборка'),
    nameInput,
    h('div', { class: 'settings-row' }, h('span', { class: 'settings-card__desc' }, 'Загрузчик'), loaderControl.element),
    h('div', { class: 'settings-row' }, h('span', { class: 'settings-card__desc' }, 'Версия Minecraft'), versionSelect),
    formNote,
    h('div', { class: 'settings-row' }, submitButton, cancelButton),
  );

  const element = h(
    'section',
    { class: 'content-view', 'aria-label': 'Сборки' },
    h(
      'header',
      { class: 'page-header' },
      h('div', null, h('h2', { class: 'page-title page-title--small' }, 'Сборки'), h('p', { class: 'page-subtitle' }, 'Свои сборки (до 10): у каждой свои моды, миры, ресурспаки и настройки. Выбирайте сборку или обычную версию, например просто Fabric.')),
      h('div', { class: 'settings-row' }, counter, createButton),
    ),
    form,
    list,
  );

  function builds() {
    return store.get().builds ?? [];
  }

  function releases() {
    return (store.get().catalog ?? []).filter((entry) => !entry.loader && entry.type === 'release').slice(0, 80);
  }

  async function fillVersions() {
    let ids = releases().map((entry) => entry.id);
    if (loader !== 'vanilla') {
      if (!supported.has(loader)) {
        try {
          supported.set(loader, new Set(await api.versions.loaderGameVersions(loader)));
        } catch (error) {
          toast(errorMessage(error), 'error');
          supported.set(loader, new Set());
        }
      }
      ids = ids.filter((id) => supported.get(loader).has(id));
    }
    const previous = versionSelect.value;
    versionSelect.replaceChildren(...ids.map((id) => h('option', { value: id }, id)));
    if (ids.includes(previous)) {
      versionSelect.value = previous;
    }
    submitButton.disabled = ids.length === 0 || creating;
  }

  function toggleForm(open) {
    formOpen = open;
    form.hidden = !open;
    if (open) {
      fillVersions();
      nameInput.focus();
    }
    render();
  }

  async function applySettings(settings) {
    if (settings) {
      store.set({ settings });
    }
    await Promise.all([refreshBuilds(), refreshInstalled(), loadCatalog()]);
  }

  async function create() {
    if (creating) {
      return;
    }
    creating = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Устанавливаю… это может занять несколько минут';
    try {
      const { build, settings } = await api.builds.create({ name: nameInput.value, loader, gameVersion: versionSelect.value });
      await applySettings(settings);
      toast(`Сборка «${build.name}» создана и выбрана`, 'success', 6000);
      nameInput.value = '';
      toggleForm(false);
    } catch (error) {
      toast(errorMessage(error), 'error', 8000);
    } finally {
      creating = false;
      submitButton.textContent = 'Создать';
      submitButton.disabled = false;
      render();
    }
  }

  async function select(build) {
    try {
      await applySettings(await api.builds.select(build.id));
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
      message: 'Будут удалены её папка, моды, миры и настройки. Резервные копии миров останутся в папке резервных копий.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      const { settings } = await api.builds.remove(build.id);
      await applySettings(settings);
      toast(`Сборка «${build.name}» удалена`, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  function openFolder(build) {
    const root = store.get().settings?.gameDirectory;
    if (root) {
      api.app.openFolder(`${root}\\instances\\${build.id}`).catch((error) => toast(errorMessage(error), 'error'));
    }
  }

  function render() {
    const all = builds();
    const selectedId = store.get().settings?.selectedBuildId;
    counter.textContent = `${all.length} / ${MAX_BUILDS}`;
    const full = all.length >= MAX_BUILDS;
    createButton.disabled = full || creating;
    createButton.title = full ? `Достигнут лимит: ${MAX_BUILDS} сборок` : '';
    if (all.length === 0) {
      list.replaceChildren(h('div', { class: 'empty-state' }, icon('cube'), h('p', null, 'Своих сборок пока нет. Нажмите «Создать сборку»: придумайте название, выберите версию и загрузчик.')));
      return;
    }
    list.replaceChildren(
      ...all.map((build) => {
        const selected = build.id === selectedId;
        const title = versionTitle(build.versionId, { loader: build.loader === 'vanilla' ? null : build.loader, gameVersion: build.gameVersion });
        const created = Number.isNaN(Date.parse(build.createdAt)) ? '' : ` · создана ${dateFormat.format(new Date(build.createdAt))}`;
        return h(
          'article',
          { class: 'list-row mod-row surface' },
          createProjectIcon(null, 'crafting-table'),
          h(
            'div',
            { class: 'mod-row__meta' },
            h('div', { class: 'mod-row__title' }, h('span', { class: 'mod-row__name' }, build.name), selected ? h('span', { class: 'badge badge--ok' }, 'Выбрана') : null),
            h('p', { class: 'mod-row__desc' }, `${title}${created}`),
          ),
          h(
            'div',
            { class: 'mod-row__actions' },
            selected ? null : h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => select(build) }, 'Выбрать'),
            h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => play(build) }, 'Играть'),
            h('button', { class: 'icon-button', type: 'button', title: 'Открыть папку сборки', 'aria-label': 'Открыть папку сборки', onclick: () => openFolder(build) }, icon('folder')),
            h('button', { class: 'icon-button', type: 'button', title: 'Удалить сборку', 'aria-label': `Удалить сборку ${build.name}`, onclick: () => remove(build) }, icon('close')),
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
""")

patch('pages/contentPage.js', 'createCustomBuildsPage', [
    ("import { createModsPage } from './modsPage.js';", "import { createModsPage } from './modsPage.js';\nimport { createCustomBuildsPage } from './customBuildsPage.js';"),
    ("const SECTIONS = [\n", "const SECTIONS = [\n  { value: 'builds', label: 'Сборки', create: createCustomBuildsPage },\n"),
], base=rend)

patch('pages/worldsPage.js', 'backupsDirectory', [
    ("          'Папка saves',\n        ),\n",
     "          'Папка saves',\n        ),\n        h(\n          'button',\n          { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => api.content.backupsDirectory().then((directory) => directory && api.app.openFolder(directory)).catch((error) => toast(errorMessage(error), 'error')) },\n          icon('folder'),\n          'Папка копий',\n        ),\n"),
], base=rend)

# settings: backups and the video card
patch('pages/settingsPage.js', 'gpuControl', [
    ("  ramSlider.addEventListener('input', () => renderRam(Number(ramSlider.value)));",
     """  const backupToggle = createToggle({ label: 'Копии миров при запуске игры', checked: true, onChange: (value) => saveAndToast({ backupWorlds: value }) });
  const backupKeepSelect = h(
    'select',
    { class: 'input input--select', 'aria-label': 'Сколько копий хранить', onchange: (event) => saveAndToast({ backupKeep: Number(event.target.value) }) },
    [1, 3, 5, 10, 20].map((count) => h('option', { value: String(count) }, String(count))),
  );
  const gpuControl = createSegmented({
    options: [
      { value: 'windows', label: 'Как в Windows' },
      { value: 'power', label: 'Встроенная' },
      { value: 'high', label: 'Дискретная' },
    ],
    value: 'windows',
    onChange: (value) => saveAndToast({ gpuPreference: value }),
  });
  const gpuList = h('span', { class: 'settings-card__desc' }, 'Определяю видеокарты…');
  api.system
    .gpus()
    .then((gpus) => {
      gpuList.textContent = gpus.length > 0 ? `Найдено: ${gpus.map((gpu) => gpu.name).join(' · ')}` : 'Видеокарты не определены.';
    })
    .catch(() => {
      gpuList.textContent = 'Не удалось определить видеокарты.';
    });

  ramSlider.addEventListener('input', () => renderRam(Number(ramSlider.value)));"""),
    ("    fullscreenToggle.querySelector('input').checked = settings.gameFullscreen;",
     "    fullscreenToggle.querySelector('input').checked = settings.gameFullscreen;\n    backupToggle.querySelector('input').checked = settings.backupWorlds;\n    backupKeepSelect.value = String(settings.backupKeep);\n    gpuControl.setValue(settings.gpuPreference);"),
    ("    card('Дополнительные аргументы JVM',",
     """    card(
      'Видеокарта для игры',
      'Лаунчер сообщает Windows, какую видеокарту использовать для игры: это то же самое, что «Параметры Windows → Дисплей → Графика». «Встроенная» экономит энергию, «Дискретная» даёт максимум FPS. «Как в Windows» ничего не меняет. Применяется при запуске игры. Проверить: в игре нажмите F3, видеокарта указана справа.',
      row('Видеокарта', '', gpuControl.element),
      gpuList,
    ),
    card(
      'Резервные копии миров',
      'Перед запуском игры лаунчер сохраняет в zip только те миры, которые изменились с прошлой копии. Восстановить мир можно кнопкой «Добавить мир из .zip» на вкладке «Миры».',
      row('Делать копии при запуске', '', backupToggle),
      row('Сколько копий хранить для каждого мира', '', backupKeepSelect),
    ),
    card('Дополнительные аргументы JVM',"""),
], base=rend)

patch('components/assistant.js', "id: 'builds'", [
    ("  {\n    id: 'worlds',", """  {
    id: 'builds',
    title: 'Свои сборки',
    keywords: ['сборк', 'профил', 'создать сборку', 'tlauncher', 'тлаунчер', 'несколько сборок'],
    answer: [
      'Свои сборки создаются на вкладке «Моды и ресурсы» → «Сборки»: нажмите «Создать сборку», придумайте название, выберите версию Minecraft и загрузчик.',
      '• Можно создать до 10 сборок: у каждой свои моды, миры, ресурспаки и настройки.',
      '• Играть можно как со своей сборкой, так и с обычной версией, например просто Fabric.',
      '• Перед запуском лаунчер сохраняет копии миров, их настройки в Настройки → Игра.',
    ],
    routes: ['mods'],
  },
  {
    id: 'worlds',"""),
], base=rend)
print('ALL DONE')
