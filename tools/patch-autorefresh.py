import sys
base = r'D:\RichLauncher_Base_130\source\src\renderer\js'

def patch(rel, pairs):
    path = base + '\\' + rel
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:60]!r}')
        text = text.replace(old, new)
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('patched', rel)

patch('state/actions.js', [
    ("import { errorMessage } from '../core/format.js';",
     "import { errorMessage, VERSION_TYPE_LABELS } from '../core/format.js';"),
    ("/** Opens a build's own folder (worlds, screenshots, resource packs live there). */",
     '''const CATALOG_REFRESH_MS = 10 * 60 * 1000;
const CATALOG_FOCUS_REFRESH_MS = 2 * 60 * 1000;
let lastCatalogRefresh = Date.now();

/**
 * Quietly re-reads Mojang's version list: no loading state, errors are ignored.
 * When versions that were not in the list before appear (and their type is enabled in the
 * Builds filters), a notification announces the newest one.
 */
export async function refreshCatalogQuietly() {
  const before = store.get();
  if (before.catalogStatus === 'loading') {
    return;
  }
  lastCatalogRefresh = Date.now();
  try {
    const { versions } = await api.versions.catalog({ force: true });
    const known = new Set(before.catalog.map((version) => version.id));
    store.set({ catalog: versions, catalogStatus: 'ready', catalogError: '' });
    if (known.size === 0) {
      return;
    }
    const filters = store.get().settings?.versionFilters ?? {};
    const fresh = versions.filter((version) => !version.loader && !known.has(version.id) && filters[version.type]);
    if (fresh.length > 0) {
      const newest = fresh[0];
      const more = fresh.length > 1 ? ` и ещё ${fresh.length - 1}` : '';
      toast(`Вышла новая версия Minecraft: ${newest.id} (${VERSION_TYPE_LABELS[newest.type] ?? newest.type})${more}`, 'success', 9000);
    }
  } catch {
    // The list is refreshed again later; nothing to show the user.
  }
}

/** Refreshes the version list every few minutes and when the window comes back into focus. */
export function startCatalogAutoRefresh() {
  setInterval(refreshCatalogQuietly, CATALOG_REFRESH_MS);
  window.addEventListener('focus', () => {
    if (Date.now() - lastCatalogRefresh > CATALOG_FOCUS_REFRESH_MS) {
      refreshCatalogQuietly();
    }
  });
}

/** Opens a build's own folder (worlds, screenshots, resource packs live there). */'''),
])

patch('app.js', [
    ("import { applyGameState, applyTaskEvent, appendLogLine, loadInitialData } from './state/actions.js';",
     "import { applyGameState, applyTaskEvent, appendLogLine, loadInitialData, startCatalogAutoRefresh } from './state/actions.js';"),
    ("  router.navigate('home');\n}",
     "  router.navigate('home');\n  startCatalogAutoRefresh();\n}"),
])
