import { api } from '../services/api.js';
import { assetUrl } from './assets.js';
import { accentTone, hslToRgb, rgbToHsl } from './appearance.js';

/**
 * Re-colours the green pictures of the launcher to the accent colour of the theme:
 * the grass block, the launcher logo and wordmark and the window / tray icon.
 * The pictures are redrawn on a canvas: hue and saturation change, lightness and alpha stay.
 */

const GRASS_URLS = { big: assetUrl('icons/grass-block.png'), item: assetUrl('ui/items/grass-block.png') };
const MARK_URL = assetUrl('branding/richlauncher-mark.png');
const WORDMARK_URL = assetUrl('branding/wordmark-transparent.png');
const ROBOT_URL = assetUrl('ui/items/ai-robot.png');
/** Typical hue of the grass in the pictures and of the mint logo. */
const GRASS_HUE = 105;
const BRAND_HUE = 154;
const ROBOT_HUE = 145;

const cache = new Map();
let lastKey = null;
/** Re-coloured grass pictures while a theme is active, otherwise null. */
let grass = null;
let retintScheduled = false;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

/** Returns the picture at `url` as a data: URL with its green parts turned to the accent hue. */
async function recolor(url, mode, tone) {
  const key = `${url}|${mode}|${Math.round(tone.hue)}|${tone.satScale.toFixed(2)}`;
  if (cache.has(key)) {
    return cache.get(key);
  }
  const image = await loadImage(url);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const picture = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = picture.data;
  const baseHue = { grass: GRASS_HUE, robot: ROBOT_HUE, brand: BRAND_HUE }[mode];
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] === 0) {
      continue;
    }
    const [hue, saturation, lightness] = rgbToHsl([pixels[index], pixels[index + 1], pixels[index + 2]]);
    // Grass and robot: only the green pixels (the dirt stays brown, the antenna yellow). Logo: every colour.
    const affected = mode === 'brand' ? saturation > 0.08 : hue >= 55 && hue <= 180 && saturation > 0.15;
    if (!affected) {
      continue;
    }
    const [red, green, blue] = hslToRgb([(hue + tone.hue - baseHue + 360) % 360, Math.min(1, saturation * tone.satScale), lightness]);
    pixels[index] = red;
    pixels[index + 1] = green;
    pixels[index + 2] = blue;
  }
  context.putImageData(picture, 0, 0);
  const result = canvas.toDataURL('image/png');
  cache.set(key, result);
  return result;
}

/** Puts the themed (or, with no theme, the original) grass picture into every grass <img> on the page. */
function retintGrassImages() {
  retintScheduled = false;
  for (const image of document.querySelectorAll('img')) {
    const original = image.dataset.grassOriginal;
    if (original) { if (image.src !== original && (!grass || image.src !== grass[image.dataset.grassSize])) { delete image.dataset.grassOriginal; delete image.dataset.grassSize; continue; }
      if (!grass) {
        image.src = original;
        delete image.dataset.grassOriginal;
        delete image.dataset.grassSize;
      } else if (image.src !== grass[image.dataset.grassSize]) {
        image.src = grass[image.dataset.grassSize];
      }
      continue;
    }
    if (!grass) {
      continue;
    }
    for (const [size, url] of Object.entries(GRASS_URLS)) {
      if (image.src === url) {
        image.dataset.grassOriginal = url;
        image.dataset.grassSize = size;
        image.src = grass[size];
      }
    }
  }
}

function scheduleRetint() {
  if (!retintScheduled) {
    retintScheduled = true;
    requestAnimationFrame(retintGrassImages);
  }
}

// Build lists and the play bar create grass pictures later: catch them as they appear.
new MutationObserver((mutations) => {
  if (!grass) return;
  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType === 1 && (node.tagName === 'IMG' || node.querySelector?.('img'))) {
        scheduleRetint();
        return;
      }
    }
  }
}).observe(document.body || document.documentElement, { childList: true, subtree: true });

function setSource(id, url) {
  const element = document.getElementById(id);
  if (element) {
    element.src = url;
  }
}

/** Applies the images of the current theme. Does nothing when the accent colour did not change. */
export async function applyThemedImages(settings) {
  const tone = accentTone(settings);
  const key = tone.isDefault ? 'default' : `${Math.round(tone.hue)}:${tone.satScale.toFixed(2)}`;
  if (key === lastKey) {
    return;
  }
  const first = lastKey === null;
  lastKey = key;
  const root = document.documentElement;

  if (tone.isDefault) {
    grass = null;
    root.style.removeProperty('--grass-item');
    root.style.removeProperty('--robot-item');
    setSource('brand-logo', MARK_URL); try { const c = JSON.parse(localStorage.getItem('rl_theme_cache_v1') || '{}'); delete c.logo; delete c.wordmark; delete c.grassBig; localStorage.setItem('rl_theme_cache_v1', JSON.stringify(c)); } catch {}
    setSource('brand-wordmark', WORDMARK_URL);
    retintGrassImages();
    if (!first) {
      api.appearance.setIcon(null).catch(() => {});
    }
    return;
  }

  try {
    const [big, item, mark, wordmark, robot] = await Promise.all([
      recolor(GRASS_URLS.big, 'grass', tone),
      recolor(GRASS_URLS.item, 'grass', tone),
      recolor(MARK_URL, 'brand', tone),
      recolor(WORDMARK_URL, 'brand', tone),
      recolor(ROBOT_URL, 'robot', tone),
    ]);
    if (lastKey !== key) {
      return;
    }
    grass = { big, item };
    root.style.setProperty('--grass-item', `url("${item}")`);
    root.style.setProperty('--robot-item', `url("${robot}")`);
    setSource('brand-logo', mark); try { const c = JSON.parse(localStorage.getItem('rl_theme_cache_v1') || '{}'); c.logo = mark; c.wordmark = wordmark; c.grassBig = big; localStorage.setItem('rl_theme_cache_v1', JSON.stringify(c)); } catch {}
    setSource('brand-wordmark', wordmark);
    retintGrassImages();
    // The window and tray icon live in the main process: it gets the re-coloured picture.
    api.appearance.setIcon(mark).catch(() => {});
  } catch {
    // The pictures stay as they were; the colours of the theme still apply.
  }
}
