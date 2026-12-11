// Stroke icons (24px grid). Filled state is applied by CSS via .is-on.
const svg = (body) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  heart: svg('<path d="M12 20s-7.5-4.6-9.3-9.1C1.5 7.8 3.5 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.5 0 5.5 3.3 4.3 6.4C19.5 15.4 12 20 12 20z"/>'),
  comment: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  save: svg('<path d="M6 3h12v18l-6-4.5L6 21z"/>'),
  share: svg('<path d="M14 4l7 7-7 7v-4c-5 0-8.5 1.6-11 6 1-6.5 4.5-11 11-11V4z"/>'),
  home: svg('<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  inbox: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 14h5l1.5 2.5h5L16 14h5"/>'),
  more: svg('<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
};
