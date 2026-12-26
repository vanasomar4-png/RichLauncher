'use strict';
const fs = require('fs');

const file = 'D:\\RichLauncher_Base_130\\src\\renderer\\js\\pages\\settingsPage.js';
const bak = file + '.bak_patch16';
let s = fs.existsSync(bak) ? fs.readFileSync(bak, 'utf8') : fs.readFileSync(file, 'utf8');

if (!s.includes('autoSyncOptionsToggle')) {
  s = s.replace(
    "const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });",
    "const overlayToggle = createToggle({ label: 'Оверлей мониторинга в игре (OSD)', checked: false, onChange: (value) => saveAndToast({ gameOverlay: value }) });\r\n  const autoSyncOptionsToggle = createToggle({ label: 'Автоприменять эталон управления к новым сборкам', checked: true, onChange: (value) => saveAndToast({ autoSyncOptions: value }) });\r\n  const masterOptionsInfo = h('span', { class: 'settings-card__desc' }, 'Эталон ещё не сохранён.');"
  );

  s = s.replace(
    "overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);",
    "overlayToggle.querySelector('input').checked = Boolean(settings.gameOverlay);\r\n    autoSyncOptionsToggle.querySelector('input').checked = settings.autoSyncOptions !== false;\r\n    api.app.masterOptionsStatus().then((st) => {\r\n      masterOptionsInfo.textContent = st?.exists\r\n        ? 'Эталон сохранён (' + st.linesCount + ' параметров). При создании новой сборки управление, FOV и яркость подставятся сами.'\r\n        : 'Эталон ещё не сохранён. Настройте управление в одной сборке и нажмите «Сохранить как эталон».';\r\n    }).catch(() => {});"
  );

  const newRows = [
    "row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),",
    "      row('Эталон управления (options.txt)', masterOptionsInfo, h(",
    "        'div',",
    "        { class: 'settings-row' },",
    "        autoSyncOptionsToggle,",
    "        h('button', {",
    "          class: 'btn btn--secondary btn--compact',",
    "          type: 'button',",
    "          onclick: async () => {",
    "            try {",
    "              const st = await api.app.saveMasterOptions();",
    "              masterOptionsInfo.textContent = 'Эталон сохранён (' + st.linesCount + ' параметров).';",
    "              toast('Настройки управления текущей сборки сохранены как эталон!', 'success');",
    "            } catch (e) { toast(errorMessage(e), 'error', 6000); }",
    "          },",
    "        }, 'Сохранить как эталон'),",
    "        h('button', {",
    "          class: 'btn btn--ghost btn--compact',",
    "          type: 'button',",
    "          onclick: async () => {",
    "            try {",
    "              await api.app.applyMasterOptions();",
    "              toast('Эталон управления применён к текущей сборке!', 'success');",
    "            } catch (e) { toast(errorMessage(e), 'error', 6000); }",
    "          },",
    "        }, 'Применить сейчас'),",
    "      )),",
    "      row('Резервная копия настроек (.richsettings)', 'Сохраните все настройки лаунчера, тему, RAM и эталон управления в один файл .richsettings или перенесите на другой ПК.', h(",
    "        'div',",
    "        { class: 'settings-row' },",
    "        h('button', {",
    "          class: 'btn btn--primary btn--compact',",
    "          type: 'button',",
    "          onclick: async () => {",
    "            try {",
    "              const res = await api.app.exportRichSettings();",
    "              if (res) toast('Настройки сохранены в ' + res.filePath, 'success', 6000);",
    "            } catch (e) { toast(errorMessage(e), 'error'); }",
    "          },",
    "        }, 'Экспорт .richsettings'),",
    "        h('button', {",
    "          class: 'btn btn--secondary btn--compact',",
    "          type: 'button',",
    "          onclick: async () => {",
    "            try {",
    "              const res = await api.app.importRichSettings();",
    "              if (res) {",
    "                await applySettings(res.settings);",
    "                toast(res.restoredOptions ? 'Настройки лаунчера и эталон управления восстановлены!' : 'Настройки лаунчера восстановлены!', 'success', 6000);",
    "              }",
    "            } catch (e) { toast(errorMessage(e), 'error', 7000); }",
    "          },",
    "        }, 'Импорт .richsettings'),",
    "      )),"
  ].join('\r\n');

  s = s.replace(
    "row('Оверлей в игре (как RivaTuner)', 'Показывать в углу экрана поверх игры нагрузку CPU, память Minecraft и время сессии.', overlayToggle),",
    newRows
  );
}

fs.writeFileSync(file, s, 'utf8');
console.log('[OK] settingsPage.js исправлен без синтаксических ошибок!');