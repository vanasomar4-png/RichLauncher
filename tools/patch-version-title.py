import re, sys
base = r'D:\RichLauncher_Base_130\source\src\renderer\js'

def patch(rel, pairs, append=None):
    path = base + '\\' + rel
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected exactly one match, got {text.count(old)} for: {old[:70]!r}')
        text = text.replace(old, new)
    if append:
        text = text.rstrip('\n') + '\n' + append
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('patched', rel)

# 1. Shared helper.
patch('core/format.js', [], append='''
export const LOADER_TITLES = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };

/**
 * Short name of a build for the UI: "1.21.1-Fabric" instead of "fabric-loader-0.16.5-1.21.1".
 * The folder name (id) stays as it is: worlds, mods and settings are stored under it.
 */
export function versionTitle(id, entry = null) {
  if (!id) {
    return '';
  }
  if (entry?.loader && entry.gameVersion) {
    return `${entry.gameVersion}-${LOADER_TITLES[entry.loader] ?? entry.loader}`;
  }
  let match = /^fabric-loader-[^-]+-(.+)$/.exec(id);
  if (match) {
    return `${match[1]}-Fabric`;
  }
  match = /^quilt-loader-[^-]+-(.+)$/.exec(id);
  if (match) {
    return `${match[1]}-Quilt`;
  }
  match = /^(.+)-forge-.+$/.exec(id);
  if (match) {
    return `${match[1]}-Forge`;
  }
  match = /^neoforge-(\\d+)\\.(\\d+)\\./.exec(id);
  if (match) {
    return `1.${match[1]}${match[2] === '0' ? '' : `.${match[2]}`}-NeoForge`;
  }
  return id;
}
''')

# 2. Home page: name, subtitle (the "Vanilla" bug) and the running status.
patch('pages/homePage.js', [
    ("import { errorMessage } from '../core/format.js';",
     "import { errorMessage, LOADER_TITLES, versionTitle } from '../core/format.js';"),
    ("nameElement.textContent = versionId ?? 'Сборка не выбрана';",
     "nameElement.textContent = versionId ? versionTitle(versionId, entry) : 'Сборка не выбрана';"),
    ("subtitleElement.textContent = entry ? `Vanilla · ${entry.type === 'release' ? 'релиз' : entry.type}`",
     "subtitleElement.textContent = entry ? `${entry.loader ? LOADER_TITLES[entry.loader] ?? entry.loader : 'Vanilla'} · ${entry.type === 'release' ? 'релиз' : entry.type}`"),
    ("text = `Игра запущена · ${state.game.versionId}`;",
     "text = `Игра запущена · ${versionTitle(state.game.versionId, state.catalog.find((item) => item.id === state.game.versionId))}`;"),
])

# 3. Builds list.
patch('pages/buildsPage.js', [
    ("import { errorMessage, formatReleaseDate, VERSION_TYPE_LABELS } from '../core/format.js';",
     "import { errorMessage, formatReleaseDate, VERSION_TYPE_LABELS, versionTitle } from '../core/format.js';"),
    ("h('div', { class: 'build-row__title' }, version.id, badges),",
     "h('div', { class: 'build-row__title' }, versionTitle(version.id, version), badges),"),
])
