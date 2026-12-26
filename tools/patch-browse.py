import os, sys
src = r'D:\RichLauncher_Base_130\source\src'
rend = os.path.join(src, 'renderer', 'js')
css_dir = os.path.join(src, 'renderer', 'css')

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

# ============ MAIN ============
patch('main/content/contentService.js', 'getProjectDetails', [
    ("async function searchContent({ kind, query = '', gameVersion, sort = 'relevance', offset = 0, anyVersion = false } = {}) {\n  const facets = [[`project_type:${assertKind(kind)}`]];",
     "async function searchContent({ kind, query = '', gameVersion, sort = 'relevance', offset = 0, anyVersion = false, category = '' } = {}) {\n  const facets = [[`project_type:${assertKind(kind)}`]];\n  if (typeof category === 'string' && /^[a-z0-9-]{1,32}$/.test(category)) {\n    facets.push([`categories:${category}`]);\n  }"),
    ("async function pickVersion(projectId, gameVersion, anyVersion) {",
     """/** Everything the project page shows: description, gallery, links and facts (no versions list). */
async function getProjectDetails(projectId) {
  const id = assertProjectId(projectId);
  const [project, members] = await Promise.all([
    fetchJson(`${API}/project/${encodeURIComponent(id)}`),
    fetchJson(`${API}/project/${encodeURIComponent(id)}/members`).catch(() => []),
  ]);
  const owner = Array.isArray(members) ? (members.find((member) => member.role === 'Owner') ?? members[0]) : null;
  const https = (value) => (typeof value === 'string' && value.startsWith('https://') ? value : null);
  return {
    id: project.id,
    slug: project.slug,
    projectType: project.project_type,
    title: project.title,
    summary: project.description ?? '',
    body: String(project.body ?? '').slice(0, 40000),
    iconUrl: https(project.icon_url),
    author: owner?.user?.username ?? '',
    downloads: project.downloads ?? 0,
    followers: project.followers ?? 0,
    categories: [...(project.categories ?? []), ...(project.additional_categories ?? [])].slice(0, 10),
    loaders: project.loaders ?? [],
    gameVersions: project.game_versions ?? [],
    clientSide: project.client_side ?? 'unknown',
    serverSide: project.server_side ?? 'unknown',
    license: project.license?.name ?? project.license?.id ?? null,
    updated: project.updated ?? null,
    links: {
      source: https(project.source_url),
      issues: https(project.issues_url),
      wiki: https(project.wiki_url),
      discord: https(project.discord_url),
    },
    gallery: (project.gallery ?? [])
      .slice(0, 12)
      .map((item) => ({ url: https(item.url), title: item.title ?? '', description: item.description ?? '', featured: Boolean(item.featured) }))
      .filter((item) => item.url),
    page: `https://modrinth.com/${project.project_type}/${project.slug}`,
  };
}

async function pickVersion(projectId, gameVersion, anyVersion) {"""),
    ("module.exports = {\n  getContentContext,", "module.exports = {\n  getProjectDetails,\n  getContentContext,"),
])
patch('main/mods/modsService.js', 'category = ', [
    ("async function searchMods({ query = '', loader, gameVersion, sort = 'relevance', offset = 0 } = {}) {\n  const facets = [['project_type:mod']];",
     "async function searchMods({ query = '', loader, gameVersion, sort = 'relevance', offset = 0, category = '' } = {}) {\n  const facets = [['project_type:mod']];\n  if (typeof category === 'string' && /^[a-z0-9-]{1,32}$/.test(category)) {\n    facets.push([`categories:${category}`]);\n  }"),
])
patch('shared/channels.js', "project: 'content:project'", [
    ("    backupsDirectory: 'content:backups-directory',", "    backupsDirectory: 'content:backups-directory',\n    project: 'content:project',"),
])
patch('preload/preload.js', 'CHANNELS.content.project', [
    ("    backupsDirectory: () => invoke(CHANNELS.content.backupsDirectory),", "    backupsDirectory: () => invoke(CHANNELS.content.backupsDirectory),\n    project: (projectId) => invoke(CHANNELS.content.project, projectId),"),
])
patch('main/ipc/contentIpc.js', 'CHANNELS.content.project', [
    ("  handle(CHANNELS.content.search,", "  handle(CHANNELS.content.project, (_event, projectId) => contentService.getProjectDetails(projectId));\n  handle(CHANNELS.content.search,"),
])
patch('main/settings/settingsService.js', 'jvmPreset', [
    ("    gpuPreference: 'windows',\n", "    gpuPreference: 'windows',\n    jvmPreset: 'standard',\n"),
    ("  if (['windows', 'power', 'high'].includes(input.gpuPreference)) {\n    result.gpuPreference = input.gpuPreference;\n  }",
     "  if (['windows', 'power', 'high'].includes(input.gpuPreference)) {\n    result.gpuPreference = input.gpuPreference;\n  }\n  if (['standard', 'optimized'].includes(input.jvmPreset)) {\n    result.jvmPreset = input.jvmPreset;\n  }"),
])
patch('main/minecraft/gameLauncher.js', 'optimizedJvmFlags', [
    ("async function startGameProcess(", """/** Garbage collector settings that reduce stutter on a modest PC. Used only when the user turns them on. */
function optimizedJvmFlags(preset) {
  if (preset !== 'optimized') {
    return [];
  }
  return [
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:+UseG1GC',
    '-XX:MaxGCPauseMillis=50',
    '-XX:G1NewSizePercent=20',
    '-XX:G1ReservePercent=20',
    '-XX:G1HeapRegionSize=16M',
    '-XX:+ParallelRefProcEnabled',
    '-XX:+DisableExplicitGC',
    '-XX:+PerfDisableSharedMem',
  ];
}

async function startGameProcess("""),
    ("...splitUserArguments(settings.extraJvmArgs),", "...optimizedJvmFlags(settings.jvmPreset),\n      ...splitUserArguments(settings.extraJvmArgs),"),
])

# ============ RENDERER ============
write(os.path.join(rend, 'core', 'markdown.js'), r"""/**
 * A small and safe Markdown renderer for Modrinth descriptions. It builds DOM nodes (never innerHTML),
 * drops raw HTML, shows images only from Modrinth's CDN and sends links to the system browser.
 */
import { api } from '../services/api.js';

const IMAGE_HOSTS = new Set(['cdn.modrinth.com']);
const INLINE = /(`[^`\n]+`)|(\[!\[[^\]]*\]\([^)\s]+\)\]\([^)\s]+\))|(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))|(\[[^\]]+\]\([^)\s]+(?:\s+"[^"]*")?\))|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\n]+\*)|(~~[^~\n]+~~)/g;

function httpsUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

function link(text, rawUrl) {
  const url = httpsUrl(rawUrl);
  if (!url) {
    return document.createTextNode(text);
  }
  const anchor = element('a', 'md-link', text);
  anchor.href = url.toString();
  anchor.addEventListener('click', (event) => {
    event.preventDefault();
    api.app.openExternal(url.toString()).catch(() => {});
  });
  return anchor;
}

function image(alt, rawUrl) {
  const url = httpsUrl(rawUrl);
  if (!url || !IMAGE_HOSTS.has(url.hostname)) {
    return url ? link(alt || 'Картинка', rawUrl) : document.createTextNode('');
  }
  const picture = document.createElement('img');
  picture.className = 'md-image';
  picture.src = url.toString();
  picture.alt = alt;
  picture.loading = 'lazy';
  picture.referrerPolicy = 'no-referrer';
  picture.draggable = false;
  return picture;
}

function inline(text) {
  const nodes = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) {
      nodes.push(document.createTextNode(text.slice(last, match.index)));
    }
    const token = match[0];
    if (match[1]) {
      nodes.push(element('code', 'md-code', token.slice(1, -1)));
    } else if (match[2]) {
      const parts = /^\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)$/.exec(token);
      nodes.push(parts ? element('span', 'md-badge', link('', parts[3]), image(parts[1], parts[2])) : document.createTextNode(''));
      const last2 = nodes[nodes.length - 1];
      if (last2 instanceof HTMLElement && last2.firstChild && parts) {
        // make the whole badge clickable
        const anchor = link('', parts[3]);
        if (anchor instanceof HTMLAnchorElement) {
          anchor.append(image(parts[1], parts[2]));
          nodes[nodes.length - 1] = anchor;
        }
      }
    } else if (match[3]) {
      const parts = /^!\[([^\]]*)\]\(([^)\s]+)/.exec(token);
      nodes.push(parts ? image(parts[1], parts[2]) : document.createTextNode(''));
    } else if (match[4]) {
      const parts = /^\[([^\]]+)\]\(([^)\s]+)/.exec(token);
      nodes.push(parts ? link(parts[1], parts[2]) : document.createTextNode(token));
    } else if (match[5] || match[6]) {
      nodes.push(element('strong', '', token.slice(2, -2)));
    } else if (match[7]) {
      nodes.push(element('em', '', token.slice(1, -1)));
    } else if (match[8]) {
      nodes.push(element('s', '', token.slice(2, -2)));
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    nodes.push(document.createTextNode(text.slice(last)));
  }
  return nodes;
}

function prepare(source) {
  return String(source ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/<img[^>]*?src=["']([^"']+)["'][^>]*?>/gi, '\n![]($1)\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|ul|ol|center|details|summary|table|tr)>/gi, '\n')
    .replace(/<[^>\n]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;

/** Returns a DocumentFragment with the rendered description. */
export function renderMarkdown(source) {
  const fragment = document.createDocumentFragment();
  const lines = prepare(source).split('\n');
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
    } else if (trimmed.startsWith('```')) {
      const code = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        code.push(lines[index]);
        index += 1;
      }
      index += 1;
      fragment.append(element('pre', 'md-pre', element('code', '', code.join('\n'))));
    } else if (/^#{1,6}\s+/.test(trimmed)) {
      const level = trimmed.match(/^#+/)[0].length;
      fragment.append(element(level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4', 'md-heading', inline(trimmed.replace(/^#+\s+/, ''))));
      index += 1;
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      fragment.append(element('hr', 'md-hr'));
      index += 1;
    } else if (trimmed.startsWith('>')) {
      const quote = [];
      while (index < lines.length && lines[index].trim().startsWith('>')) {
        quote.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      fragment.append(element('blockquote', 'md-quote', inline(quote.join(' '))));
    } else if (LIST_ITEM.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const list = element(ordered ? 'ol' : 'ul', 'md-list');
      while (index < lines.length && LIST_ITEM.test(lines[index])) {
        list.append(element('li', '', inline(lines[index].match(LIST_ITEM)[2])));
        index += 1;
      }
      fragment.append(list);
    } else {
      const paragraph = [];
      while (index < lines.length && lines[index].trim() && !/^#{1,6}\s+/.test(lines[index].trim()) && !LIST_ITEM.test(lines[index]) && !lines[index].trim().startsWith('```') && !lines[index].trim().startsWith('>')) {
        paragraph.push(lines[index].trim());
        index += 1;
      }
      fragment.append(element('p', 'md-p', inline(paragraph.join(' '))));
    }
  }
  return fragment;
}
""")

write(os.path.join(rend, 'components', 'projectDetails.js'), r"""import { api } from '../services/api.js';
import { h, icon } from '../core/dom.js';
import { errorMessage } from '../core/format.js';
import { toast } from './toast.js';
import { renderMarkdown } from '../core/markdown.js';
import { createProjectIcon } from './projectIcon.js';

const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const SIDE_LABELS = { required: 'нужен', optional: 'по желанию', unsupported: 'не нужен', unknown: '—' };

/**
 * Project page like on Modrinth: description, gallery, facts and links, with an install button.
 * `install` is called on click and must resolve to true when the project ended up installed.
 */
export function openProjectDetails({ projectId, title, installed, install }) {
  const overlay = h('div', { class: 'detail-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const panel = h('div', { class: 'detail-panel surface' }, h('div', { class: 'skeleton', style: { height: '150px' } }), h('div', { class: 'skeleton', style: { height: '220px', marginTop: '14px' } }));
  overlay.append(panel);
  const previousFocus = document.activeElement;

  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    previousFocus?.focus?.();
  }
  function onKey(event) {
    if (event.key === 'Escape') {
      close();
    }
  }
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) {
      close();
    }
  });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);

  const closeButton = h('button', { class: 'icon-button detail-close', type: 'button', title: 'Закрыть', 'aria-label': 'Закрыть', onclick: close }, icon('close'));

  function openLink(url) {
    api.app.openExternal(url).catch((error) => toast(errorMessage(error), 'error'));
  }

  function chips(values, className = 'badge badge--muted') {
    return values.map((value) => h('span', { class: className }, value));
  }

  function buildGallery(gallery) {
    if (gallery.length === 0) {
      return null;
    }
    const main = h('img', { class: 'detail-gallery__main', src: gallery[0].url, alt: gallery[0].title, referrerpolicy: 'no-referrer' });
    const caption = h('p', { class: 'detail-gallery__caption' }, gallery[0].title);
    const thumbs = gallery.map((item, position) => {
      const thumb = h('img', { class: `detail-gallery__thumb${position === 0 ? ' detail-gallery__thumb--active' : ''}`, src: item.url, alt: item.title, loading: 'lazy', referrerpolicy: 'no-referrer', draggable: 'false' });
      thumb.addEventListener('click', () => {
        main.src = item.url;
        main.alt = item.title;
        caption.textContent = [item.title, item.description].filter(Boolean).join(' · ');
        for (const other of thumbs) {
          other.classList.toggle('detail-gallery__thumb--active', other === thumb);
        }
      });
      return thumb;
    });
    return h('div', { class: 'detail-gallery' }, main, caption, thumbs.length > 1 ? h('div', { class: 'detail-gallery__strip' }, thumbs) : null);
  }

  function buildContent(project) {
    let isInstalled = installed;
    const installButton = h(
      'button',
      {
        class: `btn ${isInstalled ? 'btn--secondary' : 'btn--primary'}`,
        type: 'button',
        disabled: isInstalled,
        onclick: async () => {
          installButton.disabled = true;
          installButton.textContent = 'Установка…';
          try {
            isInstalled = Boolean(await install());
          } catch (error) {
            toast(errorMessage(error), 'error');
          }
          installButton.textContent = isInstalled ? 'Установлено' : 'Установить';
          installButton.disabled = isInstalled;
        },
      },
      isInstalled ? 'Установлено' : [icon('download'), 'Установить'],
    );

    const facts = [
      `${compact.format(project.downloads)} скачиваний`,
      `${compact.format(project.followers)} подписчиков`,
      project.updated && !Number.isNaN(Date.parse(project.updated)) ? `обновлён ${dateFormat.format(new Date(project.updated))}` : null,
      project.license ? `лицензия: ${project.license}` : null,
    ].filter(Boolean);

    const links = [
      ['Страница на Modrinth', project.page],
      ['Исходный код', project.links.source],
      ['Сообщить об ошибке', project.links.issues],
      ['Вики', project.links.wiki],
      ['Discord', project.links.discord],
    ].filter(([, url]) => url);

    const versions = project.gameVersions;
    const shown = versions.length > 10 ? [...versions.slice(0, 5), '…', ...versions.slice(-4)] : versions;

    return [
      closeButton,
      h(
        'div',
        { class: 'detail-head' },
        createProjectIcon(project.iconUrl),
        h(
          'div',
          { class: 'detail-head__text' },
          h('h2', { class: 'detail-title' }, project.title),
          h('p', { class: 'detail-author' }, project.author ? `от ${project.author}` : ''),
          h('p', { class: 'detail-summary' }, project.summary),
        ),
        h('div', { class: 'detail-head__actions' }, installButton),
      ),
      h('div', { class: 'detail-facts' }, chips(facts)),
      buildGallery(project.gallery),
      h(
        'div',
        { class: 'detail-columns' },
        h('div', { class: 'detail-body md' }, renderMarkdown(project.body || project.summary)),
        h(
          'aside',
          { class: 'detail-side' },
          h('h4', { class: 'detail-side__title' }, 'Категории'),
          h('div', { class: 'detail-chips' }, chips(project.categories.length ? project.categories : ['—'])),
          project.loaders.length ? [h('h4', { class: 'detail-side__title' }, 'Загрузчики'), h('div', { class: 'detail-chips' }, chips(project.loaders))] : null,
          h('h4', { class: 'detail-side__title' }, 'Где нужен'),
          h('p', { class: 'detail-side__text' }, `Клиент: ${SIDE_LABELS[project.clientSide] ?? '—'}`),
          h('p', { class: 'detail-side__text' }, `Сервер: ${SIDE_LABELS[project.serverSide] ?? '—'}`),
          versions.length ? [h('h4', { class: 'detail-side__title' }, 'Версии Minecraft'), h('div', { class: 'detail-chips' }, chips(shown))] : null,
          links.length ? [h('h4', { class: 'detail-side__title' }, 'Ссылки'), h('div', { class: 'detail-links' }, links.map(([label, url]) => h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => openLink(url) }, label)))] : null,
        ),
      ),
    ];
  }

  api.content
    .project(projectId)
    .then((project) => {
      if (overlay.isConnected) {
        panel.replaceChildren(...buildContent(project).flat().filter(Boolean));
      }
    })
    .catch((error) => {
      panel.replaceChildren(closeButton, h('p', { class: 'detail-summary' }, `Не удалось загрузить страницу: ${errorMessage(error)}`));
    });
}
""")

write(os.path.join(rend, 'components', 'categoryChips.js'), r"""import { h } from '../core/dom.js';

/** Modrinth categories offered as quick filters, by kind of content. */
const SETS = {
  mod: [['', 'Все'], ['optimization', 'Оптимизация'], ['adventure', 'Приключения'], ['decoration', 'Декор'], ['magic', 'Магия'], ['technology', 'Технологии'], ['utility', 'Утилиты'], ['worldgen', 'Генерация мира'], ['mobs', 'Мобы'], ['food', 'Еда'], ['storage', 'Хранение'], ['library', 'Библиотеки']],
  resourcepack: [['', 'Все'], ['16x', '16x'], ['32x', '32x'], ['64x', '64x'], ['realistic', 'Реализм'], ['vanilla-like', 'Как в ваниле'], ['simplistic', 'Простые'], ['gui', 'Интерфейс'], ['audio', 'Звук'], ['combat', 'Бой'], ['cursed', 'Странные']],
  shader: [['', 'Все'], ['potato', 'Для слабых ПК'], ['low', 'Низкая нагрузка'], ['medium', 'Средняя'], ['high', 'Высокая'], ['realistic', 'Реализм'], ['cartoon', 'Мультяшные'], ['vanilla-like', 'Как в ваниле'], ['fantasy', 'Фэнтези']],
};

/** A row of category buttons. `onChange` runs after a click; `value()` is the selected category ('' = all). */
export function createCategoryChips(kind, onChange) {
  let selected = '';
  const element = h('div', { class: 'cat-row', role: 'group', 'aria-label': 'Категории' });
  function render() {
    element.replaceChildren(
      ...SETS[kind].map(([id, label]) =>
        h(
          'button',
          {
            class: `cat-chip${id === selected ? ' cat-chip--active' : ''}`,
            type: 'button',
            onclick: () => {
              selected = id;
              render();
              onChange();
            },
          },
          label,
        ),
      ),
    );
  }
  render();
  return { element, value: () => selected };
}
""")

# modsPage
patch('pages/modsPage.js', 'openProjectDetails', [
    ("import { errorMessage, versionTitle } from '../core/format.js';",
     "import { errorMessage, versionTitle } from '../core/format.js';\nimport { openProjectDetails } from '../components/projectDetails.js';\nimport { createCategoryChips } from '../components/categoryChips.js';"),
    ("  const catalogPanel = h(", "  const categories = createCategoryChips('mod', () => search());\n  const catalogPanel = h("),
    ("    catalogList,\n    loadMoreHost,\n  );\n  const installedList", "    categories.element,\n    catalogList,\n    loadMoreHost,\n  );\n  const installedList"),
    ("  function createModRow(hit, installedIds) {",
     """  function openDetails(hit) {
    openProjectDetails({
      projectId: hit.projectId,
      title: hit.title,
      installed: installedProjectIds().has(hit.projectId),
      install: async () => {
        await installMod(hit);
        return installedProjectIds().has(hit.projectId);
      },
    });
  }

  function createModRow(hit, installedIds) {"""),
    ("      h('div', { class: 'mod-row__actions' }, button),",
     "      h('div', { class: 'mod-row__actions' }, h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => openDetails(hit) }, 'Обзор'), button),"),
    ("api.mods.search({ query, loader, gameVersion: context.gameVersion, sort, offset: append ? hits.length : 0 })",
     "api.mods.search({ query, loader, gameVersion: context.gameVersion, sort, category: categories.value(), offset: append ? hits.length : 0 })"),
    ("lastSearchKey = JSON.stringify([context.versionId, context.gameVersion, loader, sort, query]);",
     "lastSearchKey = JSON.stringify([context.versionId, context.gameVersion, loader, sort, query, categories.value()]);"),
], base=rend)

# packsPage (resource packs and shaders)
patch('pages/packsPage.js', 'openProjectDetails', [
    ("import { createProjectIcon, formatSize } from '../components/projectIcon.js';",
     "import { createProjectIcon, formatSize } from '../components/projectIcon.js';\nimport { openProjectDetails } from '../components/projectDetails.js';\nimport { createCategoryChips } from '../components/categoryChips.js';"),
    ("  const catalogPanel = h(", "  const categories = createCategoryChips(kind, () => search());\n  const catalogPanel = h("),
    ("    catalogList,\n    loadMoreHost,\n  );", "    categories.element,\n    catalogList,\n    loadMoreHost,\n  );"),
    ("  function createRow(hit, installedIds) {",
     """  function openDetails(hit) {
    openProjectDetails({
      projectId: hit.projectId,
      title: hit.title,
      installed: installedProjectIds().has(hit.projectId),
      install: async () => {
        await installPack(hit);
        return installedProjectIds().has(hit.projectId);
      },
    });
  }

  function createRow(hit, installedIds) {"""),
    ("      h('div', { class: 'mod-row__actions' }, button),",
     "      h('div', { class: 'mod-row__actions' }, h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: () => openDetails(hit) }, 'Обзор'), button),"),
    ("api.content.search({ kind, query, gameVersion: context.gameVersion, sort, anyVersion, offset: append ? hits.length : 0 })",
     "api.content.search({ kind, query, gameVersion: context.gameVersion, sort, anyVersion, category: categories.value(), offset: append ? hits.length : 0 })"),
    ("lastSearchKey = JSON.stringify([context.gameVersion, sort, query, anyVersion]);",
     "lastSearchKey = JSON.stringify([context.gameVersion, sort, query, anyVersion, categories.value()]);"),
], base=rend)

# settings: optimisation card + GPU hint
patch('pages/settingsPage.js', 'jvmPresetControl', [
    ("  const gpuList = h('span', { class: 'settings-card__desc' }, 'Определяю видеокарты…');",
     """  const gpuList = h('span', { class: 'settings-card__desc' }, 'Определяю видеокарты…');
  const jvmPresetControl = createSegmented({
    options: [
      { value: 'standard', label: 'Обычная' },
      { value: 'optimized', label: 'Оптимизированная' },
    ],
    value: 'standard',
    onChange: (value) => saveAndToast({ jvmPreset: value }),
  });
  const optimizeButton = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: installOptimizationMods }, 'Установить моды оптимизации');

  /** Mods that raise FPS, picked by the loader of the selected build. */
  async function installOptimizationMods() {
    optimizeButton.disabled = true;
    optimizeButton.textContent = 'Устанавливаю…';
    try {
      const context = await api.mods.context();
      const loader = context.detectedLoader;
      if (!context.versionId || !loader) {
        toast('Выберите сборку с Fabric, Quilt, Forge или NeoForge на вкладке «Моды и ресурсы → Сборки».', 'error', 7000);
        return;
      }
      const common = ['ferrite-core', 'modernfix', 'entityculling', 'immediatelyfast'];
      const list = loader === 'fabric' || loader === 'quilt' ? ['sodium', 'lithium', ...common] : ['embeddium', ...common];
      const failed = [];
      for (const projectId of list) {
        try {
          await api.mods.install({ projectId, loader, gameVersion: context.gameVersion });
        } catch {
          failed.push(projectId);
        }
      }
      const done = list.length - failed.length;
      toast(failed.length === 0 ? `Установлено модов для скорости: ${done}` : `Установлено: ${done}. Не нашлось версии для Minecraft ${context.gameVersion}: ${failed.join(', ')}`, failed.length === 0 ? 'success' : 'info', 8000);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      optimizeButton.disabled = false;
      optimizeButton.textContent = 'Установить моды оптимизации';
    }
  }"""),
    ("    gpuControl.setValue(settings.gpuPreference);", "    gpuControl.setValue(settings.gpuPreference);\n    jvmPresetControl.setValue(settings.jvmPreset);"),
    ("Проверить: в игре нажмите F3, видеокарта указана справа.",
     "Проверить: в игре нажмите F3, видеокарта указана справа. Если монитор подключён к встроенной графике, Windows может вообще не отдать OpenGL дискретной карте: тогда включите монитор в видеокарту или отключите встроенную графику в BIOS."),
    ("    card(\n      'Резервные копии миров',",
     """    card(
      'Оптимизация игры',
      'Оптимизированный профиль меняет настройки сборщика мусора Java и убирает лишние подвисания. Кнопка ниже ставит в выбранную сборку моды, которые поднимают FPS: Sodium (или Embeddium), Lithium, FerriteCore, ModernFix и другие. Для слабого ПК ещё уменьшите дальность прорисовки до 6-8 чанков.',
      row('Профиль Java', '', jvmPresetControl.element),
      h('div', null, optimizeButton),
    ),
    card(
      'Резервные копии миров',"""),
], base=rend)

patch('components/assistant.js', "id: 'optimize'", [
    ("  {\n    id: 'builds',", """  {
    id: 'optimize',
    title: 'Как поднять FPS',
    keywords: ['оптимизац', 'фпс', 'fps', 'тормоз', 'лаг', 'ускор', 'слабый пк', 'слабом пк'],
    answer: [
      'Чтобы игра работала плавнее:',
      '• Настройки → Игра → «Оптимизация игры»: включите оптимизированный профиль Java.',
      '• Там же кнопка «Установить моды оптимизации»: Sodium, Lithium, FerriteCore, ModernFix и другие (нужна сборка с Fabric, Quilt, Forge или NeoForge).',
      '• В игре уменьшите дальность прорисовки до 6-8 чанков и выключите плавное освещение.',
    ],
    routes: ['settings'],
  },
  {
    id: 'builds',"""),
], base=rend)

css_path = os.path.join(css_dir, 'content.css')
crlf, text = read(css_path)
if 'detail-overlay' not in text:
    text = text.rstrip('\n') + '''

/* Category chips above the catalogs */
.cat-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 2px 0 12px;
}

.cat-chip {
  padding: 6px 12px;
  border: 1px solid var(--color-border-strong);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-soft);
  font-size: 12px;
  cursor: pointer;
  transition: background var(--duration-fast), color var(--duration-fast), border-color var(--duration-fast);
}

.cat-chip:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.cat-chip--active {
  border-color: var(--color-accent);
  background: rgba(var(--accent-rgb), 0.16);
  color: var(--color-accent);
}

/* Project page (like on Modrinth) */
.detail-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 36px 24px;
  overflow-y: auto;
  background: rgba(var(--bg-rgb), 0.78);
  backdrop-filter: blur(6px);
}

.detail-panel {
  position: relative;
  width: min(940px, 100%);
  padding: 22px 24px 28px;
  border-radius: var(--radius-lg);
}

.detail-close {
  position: absolute;
  top: 14px;
  right: 14px;
}

.detail-head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  padding-right: 44px;
}

.detail-head .mod-icon {
  width: 84px;
  height: 84px;
}

.detail-head__text {
  flex: 1;
  min-width: 0;
}

.detail-title {
  margin: 0;
  font-size: 24px;
}

.detail-author,
.detail-side__text {
  margin: 2px 0 0;
  color: var(--color-text-muted);
  font-size: 13px;
}

.detail-summary {
  margin: 8px 0 0;
  color: var(--color-text-soft);
  font-size: 14px;
  line-height: 1.45;
}

.detail-head__actions {
  flex: none;
}

.detail-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 14px 0;
}

.detail-gallery {
  margin: 10px 0 18px;
}

.detail-gallery__main {
  display: block;
  width: 100%;
  max-height: 420px;
  object-fit: contain;
  border-radius: var(--radius-md);
  background: rgba(var(--bg-rgb), 0.6);
}

.detail-gallery__caption {
  min-height: 18px;
  margin: 6px 2px 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.detail-gallery__strip {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  padding-bottom: 4px;
  overflow-x: auto;
}

.detail-gallery__thumb {
  flex: none;
  width: 110px;
  height: 64px;
  object-fit: cover;
  border: 2px solid transparent;
  border-radius: var(--radius-sm);
  opacity: 0.65;
  cursor: pointer;
}

.detail-gallery__thumb--active {
  border-color: var(--color-accent);
  opacity: 1;
}

.detail-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 230px;
  gap: 22px;
  align-items: start;
}

.detail-side {
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: rgba(var(--surface-rgb), 0.5);
}

.detail-side__title {
  margin: 12px 0 6px;
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.detail-side__title:first-child {
  margin-top: 0;
}

.detail-chips,
.detail-links {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.detail-links .btn {
  justify-content: flex-start;
}

/* Rendered Markdown */
.md {
  color: var(--color-text-soft);
  font-size: 14px;
  line-height: 1.55;
  user-select: text;
  overflow-wrap: anywhere;
}

.md-heading {
  margin: 18px 0 8px;
  color: var(--color-text);
}

.md-p {
  margin: 0 0 10px;
}

.md-image {
  max-width: 100%;
  margin: 6px 0;
  border-radius: var(--radius-sm);
}

.md-link {
  color: var(--color-accent);
  text-decoration: underline;
  cursor: pointer;
}

.md-code {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(var(--accent-rgb), 0.12);
  font-family: Consolas, monospace;
  font-size: 12.5px;
}

.md-pre {
  margin: 0 0 12px;
  padding: 12px;
  overflow-x: auto;
  border-radius: var(--radius-sm);
  background: rgba(var(--bg-rgb), 0.7);
  font-size: 12.5px;
}

.md-list {
  margin: 0 0 10px;
  padding-left: 22px;
}

.md-quote {
  margin: 0 0 10px;
  padding: 4px 12px;
  border-left: 3px solid var(--color-border-strong);
  color: var(--color-text-muted);
}

.md-hr {
  margin: 14px 0;
  border: 0;
  border-top: 1px solid var(--color-border);
}

@media (max-width: 760px) {
  .detail-columns {
    grid-template-columns: 1fr;
  }
}
'''
    write(css_path, text, crlf)
else:
    print('already patched content.css')
print('ALL DONE')
