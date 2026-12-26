'use strict';
const fs = require('fs');
const path = require('path');

const srcDir = 'D:\\RichLauncher_Theme_Studio';
const dstDir = 'D:\\RichLauncher_Base_130\\theme';

function copyRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

copyRecursive(srcDir, dstDir);
console.log('[OK] Редактор тем подключён в D:\\RichLauncher_Base_130\\theme');