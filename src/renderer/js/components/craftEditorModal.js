import { api } from '../services/api.js';
import { h } from '../core/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { errorMessage } from '../core/format.js';

const POPULAR_ITEMS = [
  { id: '', label: '— Пусто —' },
  { id: 'minecraft:diamond', label: 'Алмаз (diamond)' },
  { id: 'minecraft:emerald', label: 'Изумруд (emerald)' },
  { id: 'minecraft:netherite_ingot', label: 'Незеритовый слиток' },
  { id: 'minecraft:gold_ingot', label: 'Золотой слиток' },
  { id: 'minecraft:iron_ingot', label: 'Железный слиток' },
  { id: 'minecraft:stick', label: 'Палка (stick)' },
  { id: 'minecraft:oak_planks', label: 'Дубовые доски' },
  { id: 'minecraft:cobblestone', label: 'Булыжник' },
  { id: 'minecraft:obsidian', label: 'Обсидиан' },
  { id: 'minecraft:ender_pearl', label: 'Жемчуг Эндера' },
  { id: 'minecraft:blaze_rod', label: 'Огненный стержень' },
  { id: 'minecraft:feather', label: 'Перо (feather)' },
  { id: 'minecraft:leather', label: 'Кожа (leather)' },
  { id: 'minecraft:string', label: 'Нить (string)' },
  { id: 'minecraft:apple', label: 'Яблоко (apple)' },
  { id: 'minecraft:nether_star', label: 'Звезда Незера' },
  { id: 'minecraft:elytra', label: 'Элитры (elytra)' },
  { id: 'minecraft:totem_of_undying', label: 'Тотем бессмертия' },
  { id: 'minecraft:enchanted_golden_apple', label: 'Зачарованное золотое яблоко' },
  { id: 'minecraft:trident', label: 'Трезубец (trident)' },
  { id: 'minecraft:saddle', label: 'Седло (saddle)' },
];

export function openCraftEditorModal({ worlds = [] } = {}) {
  if (!worlds.length) {
    toast('В текущей сборке нет миров. Сначала создайте мир в Minecraft!', 'info', 5000);
    return;
  }

  const gridValues = Array(9).fill('');
  let selectedSlot = 0;

  const worldSelect = h(
    'select',
    { class: 'input input--select' },
    worlds.map((w) => h('option', { value: w.folderName }, `Мир: ${w.name || w.folderName}`)),
  );

  const recipeNameInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'super_craft',
    placeholder: 'Имя рецепта (латиницей, например: my_elytra)',
  });

  const itemInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'ID предмета в выбранной ячейке (например: minecraft:diamond)',
    oninput: () => {
      gridValues[selectedSlot] = itemInput.value.trim();
      updateGridVisuals();
    },
  });

  const quickSelect = h(
    'select',
    {
      class: 'input input--select',
      onchange: () => {
        gridValues[selectedSlot] = quickSelect.value;
        itemInput.value = quickSelect.value;
        updateGridVisuals();
      },
    },
    POPULAR_ITEMS.map((it) => h('option', { value: it.id }, it.label)),
  );

  const resultInput = h('input', {
    class: 'input',
    type: 'text',
    value: 'minecraft:elytra',
    placeholder: 'Результат крафта (например: minecraft:elytra)',
  });

  const countInput = h('input', {
    class: 'input',
    type: 'number',
    min: '1',
    max: '64',
    value: '1',
    style: { width: '80px' },
  });

  const slotButtons = Array.from({ length: 9 }, (_, idx) =>
    h('button', {
      type: 'button',
      style: {
        width: '68px',
        height: '68px',
        borderRadius: '10px',
        border: '1px solid var(--color-border-strong)',
        background: 'rgba(0,0,0,0.35)',
        color: 'var(--color-text)',
        fontSize: '10.5px',
        padding: '4px',
        wordBreak: 'break-word',
        cursor: 'pointer',
      },
      onclick: () => {
        selectedSlot = idx;
        itemInput.value = gridValues[idx];
        quickSelect.value = POPULAR_ITEMS.some((p) => p.id === gridValues[idx]) ? gridValues[idx] : '';
        updateGridVisuals();
      },
    })
  );

  function updateGridVisuals() {
    slotButtons.forEach((btn, i) => {
      const val = gridValues[i].replace(/^minecraft:/, '');
      btn.textContent = val || `#${i + 1}`;
      btn.style.borderColor = i === selectedSlot ? 'var(--color-accent-strong)' : 'var(--color-border)';
      btn.style.background = i === selectedSlot ? 'rgba(125,230,184,0.16)' : val ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.32)';
    });
  }
  updateGridVisuals();

  const gridBox = h(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 68px)', gap: '6px' } },
    ...slotButtons,
  );

  const saveBtn = h('button', {
    type: 'button',
    class: 'btn btn--primary',
    onclick: async () => {
      saveBtn.disabled = true;
      try {
        const res = await api.mods.createCraftDatapack({
          worldFolder: worldSelect.value,
          recipeName: recipeNameInput.value,
          grid: gridValues,
          resultItem: resultInput.value,
          resultCount: Number(countInput.value) || 1,
        });
        toast(`Датапак «${res.dpFileName}» добавлен в мир! В игре выполните /reload.`, 'success', 6500);
        modal.close();
      } catch (e) {
        toast(errorMessage(e), 'error', 6000);
      } finally {
        saveBtn.disabled = false;
      }
    },
  }, 'Создать датапак в мир');

  const modal = openModal({
    title: 'Визуальный редактор крафтов (Верстак 3×3)',
    wide: true,
    content: h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p', { class: 'settings-card__desc' }, 'Нажмите на ячейку верстака 3×3, выберите предмет и укажите результат — датапак сразу сохранится в выбранный мир.'),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } }, worldSelect, recipeNameInput),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' } },
        gridBox,
        h('div', { style: { fontSize: '24px', opacity: '0.7' } }, '➔'),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '8px', flex: '1', minWidth: '210px' } },
          h('strong', { style: { fontSize: '12.5px' } }, 'Результат крафта и количество:'),
          h('div', { style: { display: 'flex', gap: '8px' } }, resultInput, countInput),
          h('strong', { style: { fontSize: '12.5px', marginTop: '4px' } }, 'Предмет для выбранной ячейки:'),
          quickSelect,
          itemInput,
        ),
      ),
    ),
    footer: [saveBtn],
  });
}
