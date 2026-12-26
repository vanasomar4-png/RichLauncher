'use strict';
const fs = require('fs');
const path = require('path');
const root = 'D:\\RichLauncher_Base_130';

// 1. contentPage.js
{
  const f = path.join(root, 'src/renderer/js/pages/contentPage.js');
  let s = fs.readFileSync(f, 'utf8');
  if (!s.includes('screenshotsPage.js')) {
    s = s.replace("import { createWorldsPage } from './worldsPage.js';", "import { createWorldsPage } from './worldsPage.js';\r\nimport { createScreenshotsPage } from './screenshotsPage.js';");
    s = s.replace("{ value: 'worlds', label: 'Миры', create: createWorldsPage },", "{ value: 'worlds', label: 'Миры', create: createWorldsPage },\r\n  { value: 'screenshots', label: 'Скриншоты', create: createScreenshotsPage },");
    fs.writeFileSync(f, s, 'utf8');
  }
  console.log('[OK] contentPage.js');
}

// 2. customBuildsPage.js
{
  const f = path.join(root, 'src/renderer/js/pages/customBuildsPage.js');
  let s = fs.readFileSync(f, 'utf8');
  if (!s.includes('importBuild')) {
    s = s
      .replace("const createButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => toggleForm(true) }, icon('download'), 'Создать сборку');", "const importButton = h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: importBuild }, icon('download'), 'Импорт .zip');\r\n  const createButton = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: () => toggleForm(true) }, icon('download'), 'Создать сборку');")
      .replace("h('div', { class: 'settings-row' }, counter, createButton),", "h('div', { class: 'settings-row' }, counter, importButton, createButton),")
      .replace("function openFolder(build) {", `async function exportBuild(build) {
    try {
      toast('Упаковываю сборку в архив…', 'info', 3000);
      const res = await api.builds.exportBuild(build.id);
      if (res) toast(\`Сборка сохранена: \${res.filePath}\`, 'success', 6000);
    } catch (error) { toast(errorMessage(error), 'error', 7000); }
  }
  async function importBuild() {
    if (creating) return;
    creating = true; importButton.disabled = true; createButton.disabled = true;
    try {
      toast('Импортирую сборку и устанавливаю ядро…', 'info', 5000);
      const res = await api.builds.importBuild();
      if (res) { await applySettings(res.settings); toast(\`Сборка «\${res.build.name}» импортирована и выбрана!\`, 'success', 6000); }
    } catch (error) { toast(errorMessage(error), 'error', 8000); }
    finally { creating = false; importButton.disabled = false; createButton.disabled = false; render(); }
  }
  function openFolder(build) {`)
      .replace("h('button', { class: 'icon-button', type: 'button', title: 'Открыть папку сборки',", "h('button', { class: 'btn btn--secondary btn--compact', type: 'button', title: 'Поделиться сборкой (.zip)', onclick: () => exportBuild(build) }, 'Экспорт .zip'),\r\n            h('button', { class: 'icon-button', type: 'button', title: 'Открыть папку сборки',");
    fs.writeFileSync(f, s, 'utf8');
  }
  console.log('[OK] customBuildsPage.js');
}

// 3. settingsPage.js
{
  const f = path.join(root, 'src/renderer/js/pages/settingsPage.js');
  let s = fs.readFileSync(f, 'utf8');
  if (!s.includes('overlayToggle')) {
    s = s
      .replace("const hideToggle = createToggle({ label: 'Скрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ hideLauncherOnLaunch: value }) });", "const hideToggle = createToggle({ label: 'Скрывать лаунчер при запуске игры', checked: false, onChange: (value) => saveAndToast({ hideLauncherOnLaunch: value }) });\r\n  const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });")
      .replace("hideToggle.querySelector('input').checked = settings.hideLauncherOnLaunch;", "hideToggle.querySelector('input').checked = settings.hideLauncherOnLaunch;\r\n    overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);")
      .replace("row('Поведение', 'Прятать лаунчер в трей, пока идёт игра, и открывать снова после выхода из неё.', hideToggle),", "row('Поведение', 'Прятать лаунчер в трей, пока идёт игра, и открывать снова после выхода из неё.', hideToggle),\r\n      row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),");
    fs.writeFileSync(f, s, 'utf8');
  }
  console.log('[OK] settingsPage.js');
}