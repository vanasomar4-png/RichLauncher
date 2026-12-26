import sys, os
src = r'D:\RichLauncher_Base_130\source\src'

def patch(rel, pairs):
    path = os.path.join(src, rel)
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

patch('renderer/js/core/appearance.js', [
    ("function rgbToHsl([red, green, blue]) {", "export function rgbToHsl([red, green, blue]) {"),
    ("function hslToRgb([hue, saturation, lightness]) {", "export function hslToRgb([hue, saturation, lightness]) {"),
    ("function applyColors(root, settings) {",
     """/** Hue (degrees) and relative saturation of the accent colour: the pictures are re-coloured with them. */
export function accentTone(settings) {
  const [hue, saturation] = rgbToHsl(hexToRgb(resolveAccent(settings)));
  return { hue, satScale: clamp(saturation / 0.7, 0.15, 1.2), isDefault: settings.accentPreset === 'emerald' };
}

function applyColors(root, settings) {"""),
])

patch('renderer/css/base.css', [(
    '.mc-icon--grass-block { --item: url("../../../assets/ui/items/grass-block.png"); }',
    '.mc-icon--grass-block { --item: var(--grass-item, url("../../../assets/ui/items/grass-block.png")); }',
)])

patch('renderer/js/app.js', [
    ("import { applyAppearance, applyBackgroundImage } from './core/appearance.js';",
     "import { applyAppearance, applyBackgroundImage } from './core/appearance.js';\nimport { applyThemedImages } from './core/themedImages.js';"),
    ("    applyAppearance(settings);\n", "    applyAppearance(settings);\n    applyThemedImages(settings);\n"),
])

patch('shared/channels.js', [(
    "    clearBackground: 'appearance:clear-background',",
    "    clearBackground: 'appearance:clear-background',\n    setIcon: 'appearance:set-icon',",
)])

patch('preload/preload.js', [(
    "    clearBackground: () => invoke(CHANNELS.appearance.clearBackground),",
    "    clearBackground: () => invoke(CHANNELS.appearance.clearBackground),\n    setIcon: (dataUrl) => invoke(CHANNELS.appearance.setIcon, dataUrl),",
)])

patch('main/tray.js', [
    ("function trayImage() {\n  const source = nativeImage.createFromPath(TRAY_ICON);\n",
     "function trayImage(source = nativeImage.createFromPath(TRAY_ICON)) {\n"),
    ("/** Creates the tray icon that lives as long as the launcher runs. */",
     """/**
 * Changes the launcher's icon while it runs: the taskbar button, the window and the tray.
 * `png` is a PNG buffer (the logo in the theme colour) or null for the original icon.
 */
function setBrandIcon(png) {
  const source = png ? nativeImage.createFromBuffer(png) : nativeImage.createFromPath(TRAY_ICON);
  if (source.isEmpty()) {
    return;
  }
  tray?.setImage(trayImage(source));
  for (const window of liveWindows()) {
    window.setIcon(source);
  }
}

/** Creates the tray icon that lives as long as the launcher runs. */"""),
    ("module.exports = { createTray, showLauncher, hideLauncherToTray, hideOnClose, isQuitting, setTrayPlaying };",
     "module.exports = { createTray, showLauncher, hideLauncherToTray, hideOnClose, isQuitting, setTrayPlaying, setBrandIcon };"),
])

patch('main/ipc/contentIpc.js', [
    ("const contentService = require('../content/contentService');",
     "const contentService = require('../content/contentService');\nconst { setBrandIcon } = require('../tray');\n\nconst MAX_ICON_DATA_URL = 4 * 1024 * 1024;"),
    ("  handle(CHANNELS.appearance.clearBackground, () => backgroundStore.clearBackground());",
     """  handle(CHANNELS.appearance.clearBackground, () => backgroundStore.clearBackground());
  handle(CHANNELS.appearance.setIcon, (_event, dataUrl) => {
    if (dataUrl === null) {
      setBrandIcon(null);
      return true;
    }
    const prefix = 'data:image/png;base64,';
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix) || dataUrl.length > MAX_ICON_DATA_URL) {
      throw new Error('Некорректная иконка.');
    }
    setBrandIcon(Buffer.from(dataUrl.slice(prefix.length), 'base64'));
    return true;
  });"""),
])
