'use strict';
const fs = require('fs');

function dedupLines(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const lines = src.split(/\r?\n/);
  const seenRequires = new Set();
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('const ') && trimmed.includes('require(')) {
      if (seenRequires.has(trimmed)) continue;
      seenRequires.add(trimmed);
    }
    out.push(line);
  }
  fs.writeFileSync(filePath, out.join('\r\n'), 'utf8');
  console.log('[OK] Очищены дубликаты в:', filePath);
}

dedupLines('D:\\RichLauncher_Base_130\\src\\main\\ipc\\contentIpc.js');
dedupLines('D:\\RichLauncher_Base_130\\src\\main\\ipc\\buildsIpc.js');