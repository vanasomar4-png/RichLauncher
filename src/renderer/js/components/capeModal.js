import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';
import { store } from '../state/appStore.js';

const PRESET_CAPES = [
  { id: 'mint', name: 'Мятный RichLauncher', top: '#0c1f18', bottom: '#17382b', stripe: '#7de6b8', emblem: '#a8f0d0' },
  { id: 'nether', name: 'Багровый Незер', top: '#2b0909', bottom: '#4a1010', stripe: '#ff5e5e', emblem: '#ffd479' },
  { id: 'ender', name: 'Око Эндера', top: '#130824', bottom: '#231042', stripe: '#c084fc', emblem: '#f0abfc' },
  { id: 'cyber', name: 'Киберпанк Неон', top: '#071526', bottom: '#0e2847', stripe: '#38bdf8', emblem: '#7dd3fc' },
  { id: 'emerald', name: 'Изумрудный', top: '#062115', bottom: '#0d3d27', stripe: '#34d399', emblem: '#a7f3d0' },
  { id: 'gold', name: 'Золотой дракон', top: '#241a06', bottom: '#3d2c0b', stripe: '#fbbf24', emblem: '#fef08a' },
];

/** Generates a valid 64x32 Minecraft cape PNG data URL on an offscreen canvas. */
function renderPresetCapePng(preset) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  // Front & back faces of cape (10x16 at x=1,y=1 and x=12,y=1)
  const grad = ctx.createLinearGradient(0, 0, 0, 18);
  grad.addColorStop(0, preset.top);
  grad.addColorStop(1, preset.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 22, 17);
  // Border trim on front face (x=1..10, y=1..16)
  ctx.fillStyle = preset.stripe;
  ctx.fillRect(1, 1, 10, 1);
  ctx.fillRect(1, 16, 10, 1);
  ctx.fillRect(1, 1, 1, 16);
  ctx.fillRect(10, 1, 1, 16);
  // Center diamond emblem
  ctx.fillStyle = preset.emblem;
  ctx.fillRect(5, 6, 2, 1);
  ctx.fillRect(4, 7, 4, 3);
  ctx.fillRect(5, 10, 2, 1);
  return c.toDataURL('image/png');
}

export async function openCapeModal() {
  const { accounts, selectedAccountId } = store.get();
  const account = accounts.find((a) => a.id === selectedAccountId);
  if (!account || account.type !== 'offline') {
    toast('Свои бесплатные плащи доступны для офлайн-профилей.', 'info');
    return;
  }

  let currentCapeB64 = await api.skins.getCape(account.id).catch(() => null);
  const previewImg = h('img', {
    style: {
      width: '90px',
      height: '144px',
      imageRendering: 'pixelated',
      borderRadius: '10px',
      border: '1px solid var(--color-border-strong)',
      background: 'rgba(0,0,0,0.35)',
      objectFit: 'none',
      objectPosition: '-9px -9px',
    },
    alt: 'Предпросмотр плаща',
  });
  const statusText = h('div', { class: 'settings-card__desc' });

  function updatePreview() {
    if (currentCapeB64) {
      previewImg.src = `data:image/png;base64,${currentCapeB64}`;
      previewImg.hidden = false;
      statusText.textContent = 'Плащ активен! Он появится у вас за спиной и на элитрах при запуске игры.';
    } else {
      previewImg.hidden = true;
      statusText.textContent = 'Плащ не выбран. Выберите готовый плащ ниже или загрузите свой PNG (64×32).';
    }
  }

  async function applyDataUrl(dataUrl, label) {
    const b64 = dataUrl.split(',')[1];
    try {
      await api.skins.saveCape(account.id, b64);
      currentCapeB64 = b64;
      updatePreview();
      toast(`Плащ «${label}» установлен!`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  const fileInput = h('input', {
    type: 'file',
    accept: 'image/png',
    hidden: true,
    onchange: async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => applyDataUrl(String(reader.result || ''), f.name);
      reader.readAsDataURL(f);
    },
  });

  const presetsGrid = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' } },
    ...PRESET_CAPES.map((p) => {
      const dataUrl = renderPresetCapePng(p);
      return h(
        'button',
        {
          type: 'button',
          class: 'btn btn--secondary',
          style: { flexDirection: 'column', height: 'auto', padding: '10px', gap: '6px' },
          onclick: () => applyDataUrl(dataUrl, p.name),
        },
        h('span', {
          style: {
            width: '28px',
            height: '42px',
            borderRadius: '4px',
            background: `linear-gradient(180deg, ${p.top}, ${p.bottom})`,
            border: `2px solid ${p.stripe}`,
            display: 'block',
          },
        }),
        h('span', { style: { fontSize: '12px' } }, p.name),
      );
    }),
  );

  const content = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' } }, previewImg, statusText),
    presetsGrid,
    fileInput,
    h(
      'div',
      { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } },
      h('button', { class: 'btn btn--secondary btn--compact', type: 'button', onclick: () => fileInput.click() }, 'Загрузить свой PNG (64×32)'),
      h(
        'button',
        {
          class: 'btn btn--ghost btn--compact',
          type: 'button',
          onclick: async () => {
            await api.skins.removeCape(account.id);
            currentCapeB64 = null;
            updatePreview();
            toast('Плащ убран', 'info');
          },
        },
        'Убрать плащ',
      ),
    ),
  );

  updatePreview();
  openModal({ title: 'Свой плащ и крылья элитр', content, wide: true });
}
