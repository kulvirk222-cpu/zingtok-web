// Bottom drawer. Markup lives in index.html (#sheet). renderBody fills the body each time it opens.
const root = () => document.getElementById('sheet');

export function openSheet(title, renderBody) {
  const sheet = root();
  sheet.querySelector('#sheet-title').textContent = title;
  const body = sheet.querySelector('#sheet-body');
  body.replaceChildren();
  renderBody(body);
  sheet.hidden = false;
}

export function closeSheet() {
  root().hidden = true;
}

export function initSheet() {
  const sheet = root();
  sheet.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  });
}
