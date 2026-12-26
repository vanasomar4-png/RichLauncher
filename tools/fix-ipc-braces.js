'use strict';
const fs = require('fs');

for (const rel of ['src\\main\\ipc\\skinIpc.js', 'src\\main\\ipc\\modsIpc.js']) {
  const full = 'D:\\RichLauncher_Base_130\\' + rel;
  let s = fs.readFileSync(full, 'utf8');
  s = s.replace(/\}\s*\r?\n\}\s*\r?\nmodule\.exports/g, '}\r\n\r\nmodule.exports');
  fs.writeFileSync(full, s, 'utf8');
  console.log('[OK] Исправлены скобки в:', rel);
}