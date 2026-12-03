// Shared helpers for the control-bar dropdown menus (speed, language, sleep timer).

/** Opens/closes the menu from its button. Clicking anywhere else closes it. */
export function bindDropdown(button, menu, onOpen) {
  button.onclick = (e) => {
    e.stopPropagation();
    if (!menu.classList.contains('open')) onOpen?.();
    menu.classList.toggle('open');
  };
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target) && e.target !== button) menu.classList.remove('open');
  });
}

/** Closes every open dropdown and slide-over panel (used by Escape). */
export function closeAllDropdowns() {
  document.querySelectorAll('.dropdown.open').forEach(d => d.classList.remove('open'));
  document.querySelectorAll('.slide-over.open').forEach(d => d.classList.remove('open'));
}

/**
 * Rebuilds a menu from a list of entries:
 *   { header: 'Audio' }            section title
 *   { note: 'Not supported' }       small informational text
 *   { label, active, onPick }       selectable item (tick when active)
 */
export function renderMenu(menu, entries) {
  menu.innerHTML = '';
  entries.forEach(entry => {
    if (entry.header !== undefined) {
      const h = document.createElement('div');
      h.className = 'dd-header';
      h.textContent = entry.header;
      menu.appendChild(h);
    } else if (entry.note !== undefined) {
      const n = document.createElement('div');
      n.className = 'dd-note';
      n.textContent = entry.note;
      menu.appendChild(n);
    } else {
      const d = document.createElement('div');
      d.className = 'dd-item' + (entry.active ? ' active' : '');
      const span = document.createElement('span');
      span.textContent = entry.label;
      d.appendChild(span);
      if (entry.active) {
        const tick = document.createElement('i');
        tick.className = 'fa-solid fa-check';
        d.appendChild(tick);
      }
      d.onclick = () => {
        menu.classList.remove('open');
        entry.onPick?.();
      };
      menu.appendChild(d);
    }
  });
}
