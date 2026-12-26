export function setupCustomSelects() {
  let openMenu = null;
  let activeSelect = null;

  function closeMenu() {
    if (openMenu) {
      openMenu.remove();
      openMenu = null;
      activeSelect = null;
    }
  }

  document.addEventListener('pointerdown', (e) => {
    const select = e.target.closest('select.input--select, select.input');
    if (select) {
      e.preventDefault();
      if (activeSelect === select) {
        closeMenu();
        return;
      }
      closeMenu();
      activeSelect = select;

      const rect = select.getBoundingClientRect();
      const menu = document.createElement('div');
      Object.assign(menu.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.bottom + 6}px`,
        minWidth: `${Math.max(rect.width, 170)}px`,
        maxHeight: '260px',
        overflowY: 'auto',
        background: 'rgba(18, 23, 28, 0.96)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: '12px',
        padding: '5px',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.75)',
        zIndex: '10000',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      });

      Array.from(select.options).forEach((opt) => {
        const isSelected = opt.value === select.value;
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = opt.textContent;
        Object.assign(item.style, {
          textAlign: 'left',
          padding: '8px 12px',
          borderRadius: '8px',
          border: 'none',
          background: isSelected ? 'var(--accent, #7BF0C1)' : 'transparent',
          color: isSelected ? '#0e1316' : '#e8eef2',
          fontWeight: isSelected ? '700' : '500',
          fontSize: '13px',
          cursor: 'pointer',
          transition: 'background 0.15s ease',
        });
        if (!isSelected) {
          item.onmouseenter = () => { item.style.background = 'rgba(255,255,255,0.08)'; };
          item.onmouseleave = () => { item.style.background = 'transparent'; };
        }
        item.onclick = () => {
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          closeMenu();
        };
        menu.appendChild(item);
      });

      document.body.appendChild(menu);
      const mRect = menu.getBoundingClientRect();
      if (mRect.bottom > window.innerHeight - 10) {
        menu.style.top = `${Math.max(10, rect.top - mRect.height - 6)}px`;
      }
      openMenu = menu;
      return;
    }

    if (openMenu && !openMenu.contains(e.target)) {
      closeMenu();
    }
  });

  window.addEventListener('resize', closeMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
}