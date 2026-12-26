import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const SLOTS = [
  { key: 'sky', title: 'Небо (OptiFine / SkyBoxes)', hint: 'Картинка неба (sky0.png)' },
  { key: 'sun', title: 'Солнце (sun.png)', hint: 'Квадратная текстура солнца' },
  { key: 'moon', title: 'Луна (moon_phases.png)', hint: 'Текстура фаз луны' },
  { key: 'inventory', title: 'Меню инвентаря (E)', hint: 'GUI инвентаря игрока (256×256)' },
  { key: 'crafting_table', title: 'GUI Верстака', hint: 'Окно крафта 3×3 (256×256)' },
  { key: 'furnace', title: 'GUI Печки', hint: 'Окно плавки в печи (256×256)' },
  { key: 'anvil', title: 'GUI Наковальни', hint: 'Окно починки и зачарований (256×256)' },
  { key: 'chest', title: 'GUI Сундука', hint: 'Окно одинарного/двойного сундука' },
  { key: 'menu_panorama', title: 'Фон главного меню', hint: 'Панорама за кнопками в главном меню' },
  { key: 'options_bg', title: 'Фон настроек и паузы', hint: 'Фон в настройках и при загрузке мира' },
];

export function openCustomResourcePackModal({ onCreated } = {}) {
  const chosenSlots = {};
  const nameInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'Мой ресурспак',
    placeholder: 'Название ресурспака',
  });

  const rows = SLOTS.map((slot) => {
    const statusBadge = h('span', { class: 'badge badge--muted' }, 'Не выбрано');
    const fileInput = h('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp',
      hidden: true,
      onchange: () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          chosenSlots[slot.key] = String(reader.result || '');
          statusBadge.textContent = f.name;
          statusBadge.className = 'badge';
        };
        reader.readAsDataURL(f);
      },
    });

    return h(
      'div',
      {
        style: {
          display: 'grid',
          gridTemplateColumns: '1fr auto auto',
          alignItems: 'center',
          gap: '10px',
          padding: '8px 12px',
          borderRadius: '10px',
          background: 'rgba(0,0,0,0.24)',
          border: '1px solid var(--color-border)',
        },
      },
      h('div', null, h('strong', { style: { fontSize: '13px', display: 'block' } }, slot.title), h('span', { style: { fontSize: '11.5px', opacity: '0.7' } }, slot.hint)),
      statusBadge,
      fileInput,
      h('button', { type: 'button', class: 'btn btn--secondary btn--compact', onclick: () => fileInput.click() }, 'Выбрать фото'),
    );
  });

  const createBtn = h('button', {
    type: 'button',
    class: 'btn btn--primary',
    onclick: async () => {
      createBtn.disabled = true;
      createBtn.textContent = 'Сборка .zip…';
      try {
        const res = await api.mods.buildCustomResourcePack({
          name: nameInput.value.trim() || 'RichCustomPack',
          slots: chosenSlots,
          autoEnable: true,
        });
        toast(`Ресурспак «${res.zipFileName}» создан и автоматически включён в игре!`, 'success', 6000);
        onCreated?.();
        modal.close();
      } catch (e) {
        toast(errorMessage(e), 'error', 6000);
      } finally {
        createBtn.disabled = false;
        createBtn.textContent = 'Собрать и включить ресурспак';
      }
    },
  }, 'Собрать и включить ресурспак');

  const modal = openModal({
    title: 'Конструктор своего ресурспака (Небо, GUI и меню)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '65vh', overflowY: 'auto', paddingRight: '4px' } },
      h('p', { class: 'settings-card__desc' }, 'Загрузите свои картинки для неба, солнца, меню инвентаря (E), верстака, печки, наковальни или фона главного меню — лаунчер сам соберёт готовый .zip и активирует его.'),
      nameInput,
      ...rows,
    ),
    footer: [createBtn],
  });
}
