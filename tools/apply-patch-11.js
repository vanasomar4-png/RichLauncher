'use strict';
const fs = require('fs');
const path = require('path');

const root = 'D:\\RichLauncher_Base_130';

function backupAndWrite(relPath, transform) {
  const full = path.join(root, relPath);
  const src = fs.readFileSync(full, 'utf8');
  fs.writeFileSync(full + '.bak_patch11', src, 'utf8');
  const next = transform(src);
  if (next === src) {
    console.warn('[WARN] Не найдено место для замены в:', relPath);
  }
  fs.writeFileSync(full, next, 'utf8');
  console.log('[OK] Обновлён:', relPath);
}

// 1. Expose window.richaiAnalyzeCrash globally on init in assistant.js
backupAndWrite('src/renderer/js/components/assistant.js', (src) => {
  let out = src;
  // Remove misplaced definition inside try block if present
  out = out.replace(/window\.richaiAnalyzeCrash\s*=\s*\(exitCode,\s*tailLines\)\s*=>\s*\{[\s\S]*?\};\s*\n/m, '');
  // Register globally right before initial addBot greeting
  out = out.replace(
    "addBot('Привет! Я обновлённый RichAI.",
    `window.richaiAnalyzeCrash = (exitCode, tailLines) => {
    open();
    const codeText = exitCode ? \` с кодом \${exitCode}\` : '';
    ask(\`Проанализируй этот лог Minecraft\${codeText}. Вот последние строки из журнала:\\n\\\`\\\`\\\`\\n\${tailLines}\\n\\\`\\\`\\\`\\nОбъясни коротко на русском, есть ли тут ошибка или конфликт модов и как это исправить!\`);
  };

  addBot('Привет! Я обновлённый RichAI.`
  );
  return out;
});

// 2. Add "Только ошибки" filter + "Спросить RichAI" button to logModal.js
backupAndWrite('src/renderer/js/components/logModal.js', (src) => {
  let out = src;

  out = out.replace(
    "let renderedCount = 0;",
    "let renderedCount = 0;\r\n  let errorsOnly = false;"
  );

  out = out.replace(
    "const className = lineClass(line);\r\n      view.append(h('div', { class: className ? `log-view__line ${className}` : 'log-view__line' }, line || ' '));",
    `const className = lineClass(line);
      const isProblem = className.includes('--error') || className.includes('--warn');
      const row = h('div', {
        class: className ? \`log-view__line \${className}\` : 'log-view__line',
        'data-problem': isProblem ? '1' : '0',
      }, line || ' ');
      if (errorsOnly && !isProblem) row.hidden = true;
      view.append(row);`
  );

  out = out.replace(
    "const content = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', flex: '1', minHeight: '0' } }, view);",
    `function toggleErrorsOnly() {
    errorsOnly = !errorsOnly;
    filterBtn.textContent = errorsOnly ? 'Показать все строки' : 'Только ошибки и WARN';
    filterBtn.classList.toggle('btn--primary', errorsOnly);
    filterBtn.classList.toggle('btn--ghost', !errorsOnly);
    for (const child of view.children) {
      child.hidden = errorsOnly && child.dataset.problem !== '1';
    }
    view.scrollTop = view.scrollHeight;
  }

  function askRichAi() {
    const { logs } = store.get();
    if (!logs || logs.length === 0) {
      toast('Журнал пока пуст — нечего отправлять.', 'info');
      return;
    }
    const problemLines = logs.filter((l) => /\\b(ERROR|Exception|Caused by|FATAL|WARN)\\b/i.test(l));
    const sample = (problemLines.length >= 5 ? problemLines.slice(-45) : logs.slice(-45)).join('\\n').slice(-2600);
    modal.close?.();
    if (typeof window.richaiAnalyzeCrash === 'function') {
      window.richaiAnalyzeCrash(null, sample);
    } else {
      toast('Откройте чат RichAI в правом нижнем углу.', 'info');
    }
  }

  const filterBtn = h('button', { class: 'btn btn--ghost btn--compact', type: 'button', onclick: toggleErrorsOnly }, 'Только ошибки и WARN');
  const aiBtn = h('button', { class: 'btn btn--primary btn--compact', type: 'button', onclick: askRichAi }, 'Спросить у RichAI');
  const content = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', flex: '1', minHeight: '0' } }, view);`
  );

  out = out.replace(
    "h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => copyLogs() }, 'Копировать'),",
    "aiBtn,\r\n      filterBtn,\r\n      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => copyLogs() }, 'Копировать'),"
  );

  return out;
});

console.log('\nГотово! Фильтр ошибок и кнопка «Спросить у RichAI» добавлены в журнал игры.');