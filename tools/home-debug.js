const lines = [];
const log = (text) => lines.push(text);
try {
  const assets = await import('./js/core/assets.js');
  log('assetUrl sample: ' + assets.assetUrl('branding/richlauncher-mark.png'));
  const logo = document.getElementById('brand-logo');
  log('brand-logo src: ' + (logo && logo.getAttribute('src')));
  log('sidebar nav children: ' + document.getElementById('sidebar-nav').children.length);
  const head = await fetch(assets.assetUrl('branding/richlauncher-mark.png'));
  log('fetch mark: ' + head.status);
} catch (error) {
  log('ERROR: ' + (error.stack || error));
}
for (const file of ['./js/layout/shell.js', './js/core/themedImages.js', './js/core/appearance.js', './js/pages/homePage.js', './js/pages/settingsPage.js', './js/pages/contentPage.js', './js/app.js']) {
  try {
    await import(file);
    log('import ok: ' + file);
  } catch (error) {
    log('IMPORT FAIL ' + file + ': ' + (error.stack || error).toString().split('\n').slice(0, 3).join(' | '));
  }
}
const box = document.createElement('pre');
box.style.cssText = 'position:fixed;z-index:99999;top:70px;left:110px;right:20px;color:#fff;background:#10301a;padding:12px;font-size:12px;white-space:pre-wrap';
box.textContent = lines.join('\n');
document.body.append(box);
await new Promise((resolve) => setTimeout(resolve, 600));
