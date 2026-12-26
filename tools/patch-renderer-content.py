import sys, os
base = r'D:\RichLauncher_Base_130\source\src\renderer'

def patch(rel, pairs):
    path = os.path.join(base, rel)
    raw = open(path, 'rb').read().decode('utf-8')
    crlf = '\r\n' in raw
    text = raw.replace('\r\n', '\n')
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f'{rel}: expected one match, got {text.count(old)} for {old[:70]!r}')
        text = text.replace(old, new)
    if crlf:
        text = text.replace('\n', '\r\n')
    open(path, 'wb').write(text.encode('utf-8'))
    print('patched', rel)

patch('index.html', [
    ('<link rel="stylesheet" href="css/assistant.css" />',
     '<link rel="stylesheet" href="css/assistant.css" />\n    <link rel="stylesheet" href="css/content.css" />'),
])

patch('js/app.js', [
    ("import { createModsPage } from './pages/modsPage.js';", "import { createContentPage } from './pages/contentPage.js';"),
    ("import { createAssistant } from './components/assistant.js';",
     "import { createAssistant } from './components/assistant.js';\nimport { applyAppearance, applyBackgroundImage } from './core/appearance.js';"),
    ("      mods: createModsPage,", "      mods: createContentPage,"),
    ("    (event) => {\n      const x = (event.clientX",
     "    (event) => {\n      if (store.get().settings?.parallax === false || document.documentElement.dataset.motion === 'off') {\n        return;\n      }\n      const x = (event.clientX"),
    ("/** The log button in the top bar appears only while a game is running. */",
     """/** Keeps the page in sync with the appearance settings: colours, scale, motion and the custom background. */
function setupAppearance() {
  let customBackgroundShown = false;
  store.subscribe(['settings'], (state) => {
    const settings = state.settings;
    if (!settings) {
      return;
    }
    applyAppearance(settings);
    if (settings.parallax === false) {
      const background = document.querySelector('.app-background');
      background.style.setProperty('--parallax-x', '0px');
      background.style.setProperty('--parallax-y', '0px');
    }
    if (settings.customBackground && !customBackgroundShown) {
      customBackgroundShown = true;
      api.appearance.getBackground().then(applyBackgroundImage).catch(() => {});
    } else if (!settings.customBackground && customBackgroundShown) {
      customBackgroundShown = false;
      applyBackgroundImage(null);
    }
  });
}

/** The log button in the top bar appears only while a game is running. */"""),
    ("  setupParallax();\n", "  setupAppearance();\n  setupParallax();\n"),
    ("  router.navigate('home');\n", "  router.navigate(store.get().settings?.startPage ?? 'home');\n"),
])

patch('js/layout/shell.js', [
    ("label: '\u041c\u043e\u0434\u044b' }", "label: '\u041c\u043e\u0434\u044b \u0438 \u0440\u0435\u0441\u0443\u0440\u0441\u044b' }"),
])

patch('js/components/tooltip.js', [
    ("function show(target) {\n  const text = target.dataset.tooltip;\n  if (!text) {",
     "function show(target) {\n  const text = target.dataset.tooltip;\n  if (!text || document.documentElement.dataset.tooltips === 'off') {"),
])

patch('js/state/actions.js', [
    ("  const before = store.get();\n  if (before.catalogStatus === 'loading') {",
     "  const before = store.get();\n  if (before.catalogStatus === 'loading' || before.settings?.autoCheckVersions === false) {"),
])

patch('js/components/assistant.js', [
    ("  mods: '\u041c\u043e\u0434\u044b',", "  mods: '\u041c\u043e\u0434\u044b \u0438 \u0440\u0435\u0441\u0443\u0440\u0441\u044b',"),
    ("  {\n    id: 'hello',",
     """  {
    id: 'packs',
    title: 'Ресурспаки и шейдеры',
    keywords: ['ресурспак', 'ресурс пак', 'текстур', 'resource', 'шейдер', 'shader', 'iris', 'ирис', 'optifine', 'оптифайн'],
    answer: [
      'Ресурспаки и шейдеры ставятся на вкладке «Моды и ресурсы»: переключатель сверху, разделы «Ресурспаки» и «Шейдеры».',
      '• Каталог берётся с Modrinth, файл скачивается в папку выбранной сборки.',
      '• Ресурспак включается в игре: Настройки → Ресурспаки.',
      '• Шейдерам нужен мод Iris (Fabric или Quilt) или OptiFine. Поставь Iris Shaders во вкладке «Моды», потом включи шейдер в настройках видео.',
    ],
    routes: ['mods'],
  },
  {
    id: 'worlds',
    title: 'Миры и бэкап',
    keywords: ['миры', ' мир ', 'мира', 'бэкап', 'бекап', 'резервн', 'сохранить мир', 'добавить мир', 'импорт', 'карту'],
    answer: [
      'Миры лежат на вкладке «Моды и ресурсы» → «Миры». Там видно все миры выбранной сборки.',
      '• «Сохранить в .zip» делает резервную копию или файл, который можно отправить другу.',
      '• «Добавить мир из .zip» кладёт чужой мир в сборку. Версия сборки должна подходить миру.',
      'Удаление мира необратимо, поэтому перед ним лучше сохранить копию.',
    ],
    routes: ['mods'],
  },
  {
    id: 'theme',
    title: 'Тема и внешний вид',
    keywords: [' тем', 'цвет', 'оформлен', ' фон', 'внешний вид', 'масштаб', 'скругл', 'акцент', 'анимац', 'темн'],
    answer: [
      'Оформление меняется в Настройки → «Внешний вид»:',
      '• цветовая тема (Изумруд, Океан, Закат и другие) или свой цвет;',
      '• своя картинка на фон, затемнение и размытие;',
      '• масштаб интерфейса, скругление углов, анимации и параллакс.',
      'Всё применяется сразу, а «Сбросить оформление» возвращает стандартный вид.',
    ],
    routes: ['settings'],
  },
  {
    id: 'hello',"""),
])
