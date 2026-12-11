import { ICONS } from './icons.js';

const TABS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'discover', label: 'Discover', icon: 'search' },
  { id: 'create', label: 'Create' },
  { id: 'inbox', label: 'Inbox', icon: 'inbox' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];

export function renderNav(container, { active = 'home', onSelect }) {
  container.innerHTML = '';
  const bar = document.createElement('div');
  bar.className = 'zt-nav';

  for (const tab of TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'zt-tab';
    btn.setAttribute('aria-label', tab.label);
    btn.setAttribute('aria-current', tab.id === active ? 'page' : 'false');

    if (tab.id === 'create') {
      btn.classList.add('zt-create');
      const plus = document.createElement('span');
      plus.className = 'zt-create-inner';
      plus.setAttribute('aria-hidden', 'true');
      plus.textContent = '+';
      btn.appendChild(plus);
    } else {
      btn.innerHTML = ICONS[tab.icon];
      const label = document.createElement('span');
      label.className = 'zt-tab-label';
      label.textContent = tab.label;
      btn.appendChild(label);
    }

    btn.addEventListener('click', () => onSelect?.(tab.id));
    bar.appendChild(btn);
  }

  container.appendChild(bar);
}
