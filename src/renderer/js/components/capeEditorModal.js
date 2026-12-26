import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';

const CAPE_W = 10;
const CAPE_H = 16;
const QUICK_COLORS = [
  '#0c1f18', '#7de6b8', '#ffffff', '#111827', '#ef4444', '#f59e0b',
  '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b', '#fde047',
];

export async function openCapeEditorModal({ onApplied } = {}) {
  const { accounts, selectedAccountId } = store.get();
  const acc = accounts.find((a) => a.id === selectedAccountId);
  if (!acc || acc.type !== 'offline') {
    toast('Редактор плаща доступен для офлайн-профилей.', 'info');
    return;
  }

  let tool = 'brush';
  let color = '#7de6b8';
  let drawing = false;

  // Offscreen 10x16 canvas for front face of cape
  const texCanvas = document.createElement('canvas');
  texCanvas.width = CAPE_W;
  texCanvas.height = CAPE_H;
  const texCtx = texCanvas.getContext('2d');
  texCtx.fillStyle = '#0c1f18';
  texCtx.fillRect(0, 0, CAPE_W, CAPE_H);

  // Load existing cape front face if present
  const existingB64 = await api.skins.getCape(acc.id).catch(() => null);
  if (existingB64) {
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const s = img.width >= 128 ? 2 : 1;
        texCtx.clearRect(0, 0, CAPE_W, CAPE_H);
        texCtx.drawImage(img, 1 * s, 1 * s, 10 * s, 16 * s, 0, 0, CAPE_W, CAPE_H);
        resolve();
      };
      img.onerror = resolve;
      img.src = 'data:image/png;base64,' + existingB64;
    });
  }

  // Visible magnified canvas (240x384, 24px per pixel)
  const viewCanvas = h('canvas', {
    width: 240,
    height: 384,
    style: {
      borderRadius: '12px',
      border: '1px solid var(--color-border-strong)',
      cursor: 'crosshair',
      imageRendering: 'pixelated',
      background: '#05080a',
    },
  });
  const vCtx = viewCanvas.getContext('2d');

  function buildFull64x32Base64() {
    const full = document.createElement('canvas');
    full.width = 64;
    full.height = 32;
    const fCtx = full.getContext('2d');
    // Fill base edges around cape UV
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 0, 0, 22, 17);
    // Front face (1,1) and inner back face (12,1)
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 1, 1, 10, 16);
    fCtx.drawImage(texCanvas, 0, 0, 10, 16, 12, 1, 10, 16);
    return full.toDataURL('image/png').split(',')[1];
  }

  function redraw() {
    vCtx.imageSmoothingEnabled = false;
    vCtx.clearRect(0, 0, 240, 384);
    vCtx.drawImage(texCanvas, 0, 0, CAPE_W, CAPE_H, 0, 0, 240, 384);
    // Pixel grid
    vCtx.strokeStyle = 'rgba(255,255,255,0.12)';
    vCtx.lineWidth = 1;
    for (let x = 1; x < CAPE_W; x++) {
      vCtx.beginPath(); vCtx.moveTo(x * 24, 0); vCtx.lineTo(x * 24, 384); vCtx.stroke();
    }
    for (let y = 1; y < CAPE_H; y++) {
      vCtx.beginPath(); vCtx.moveTo(0, y * 24); vCtx.lineTo(240, y * 24); vCtx.stroke();
    }
    onApplied?.(buildFull64x32Base64());
  }

  function floodFill(startX, startY, newHex) {
    const imgData = texCtx.getImageData(0, 0, CAPE_W, CAPE_H);
    const data = imgData.data;
    const idx0 = (startY * CAPE_W + startX) * 4;
    const target = [data[idx0], data[idx0 + 1], data[idx0 + 2], data[idx0 + 3]];
    const n = Number.parseInt(newHex.slice(1), 16);
    const fill = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
    if (target[0] === fill[0] && target[1] === fill[1] && target[2] === fill[2] && target[3] === fill[3]) return;
    const stack = [[startX, startY]];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= CAPE_W || y < 0 || y >= CAPE_H) continue;
      const i = (y * CAPE_W + x) * 4;
      if (data[i] !== target[0] || data[i + 1] !== target[1] || data[i + 2] !== target[2] || data[i + 3] !== target[3]) continue;
      data[i] = fill[0]; data[i + 1] = fill[1]; data[i + 2] = fill[2]; data[i + 3] = 255;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    texCtx.putImageData(imgData, 0, 0);
  }

  function applyToolAt(event) {
    const rect = viewCanvas.getBoundingClientRect();
    const px = Math.floor(((event.clientX - rect.left) / rect.width) * CAPE_W);
    const py = Math.floor(((event.clientY - rect.top) / rect.height) * CAPE_H);
    if (px < 0 || px >= CAPE_W || py < 0 || py >= CAPE_H) return;
    if (tool === 'picker') {
      const d = texCtx.getImageData(px, py, 1, 1).data;
      color = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      colorPicker.value = color;
      tool = 'brush';
      updateToolButtons();
      return;
    }
    if (tool === 'fill') {
      floodFill(px, py, color);
    } else {
      texCtx.fillStyle = color;
      texCtx.fillRect(px, py, 1, 1);
    }
    redraw();
  }

  viewCanvas.addEventListener('pointerdown', (e) => { drawing = true; applyToolAt(e); });
  viewCanvas.addEventListener('pointermove', (e) => { if (drawing && tool === 'brush') applyToolAt(e); });
  window.addEventListener('pointerup', () => { drawing = false; });

  const colorPicker = h('input', {
    type: 'color',
    value: color,
    style: { width: '42px', height: '32px', border: 'none', background: 'transparent', cursor: 'pointer' },
    oninput: () => { color = colorPicker.value; },
  });

  const toolBtns = [
    { id: 'brush', label: 'Кисть' },
    { id: 'fill', label: 'Заливка' },
    { id: 'picker', label: 'Пипетка' },
  ].map((t) =>
    h('button', {
      type: 'button',
      class: 'btn btn--secondary btn--compact',
      'data-t': t.id,
      onclick: () => { tool = t.id; updateToolButtons(); },
    }, t.label)
  );

  function updateToolButtons() {
    for (const b of toolBtns) {
      b.classList.toggle('btn--primary', b.dataset.t === tool);
      b.classList.toggle('btn--secondary', b.dataset.t !== tool);
    }
  }
  updateToolButtons();

  const swatches = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px' } },
    ...QUICK_COLORS.map((hex) =>
      h('button', {
        type: 'button',
        style: { width: '26px', height: '26px', borderRadius: '7px', background: hex, border: '1px solid rgba(255,255,255,0.2)', cursor: 'pointer' },
        onclick: () => { color = hex; colorPicker.value = hex; if (tool === 'picker') { tool = 'brush'; updateToolButtons(); } },
      })
    )
  );

  const modal = openModal({
    title: 'Редактор текстуры плаща (10×16)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'grid', gridTemplateColumns: '250px 1fr', gap: '20px', alignItems: 'start' } },
      viewCanvas,
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h('p', { class: 'settings-card__desc' }, 'Рисуйте прямо на полотне плаща — изменения сразу отображаются на 3D-модели персонажа.'),
        h('div', { style: { display: 'flex', gap: '6px' } }, ...toolBtns),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, colorPicker, h('span', { style: { fontSize: '13px' } }, 'Свой цвет')),
        swatches,
        h(
          'div',
          { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
          h('button', {
            type: 'button',
            class: 'btn btn--ghost btn--compact',
            onclick: () => { texCtx.fillStyle = color; texCtx.fillRect(0, 0, CAPE_W, CAPE_H); redraw(); },
          }, 'Залить всё'),
          h('button', {
            type: 'button',
            class: 'btn btn--primary btn--compact',
            onclick: async () => {
              const b64 = buildFull64x32Base64();
              try {
                await api.skins.saveCape(acc.id, b64);
                onApplied?.(b64);
                toast('Нарисованный плащ сохранён и надет!', 'success');
                modal.close();
              } catch (e) {
                toast(errorMessage(e), 'error');
              }
            },
          }, 'Сохранить плащ'),
        ),
      ),
    ),
  });
  redraw();
}
