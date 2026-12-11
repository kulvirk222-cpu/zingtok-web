import { renderNav } from './components/nav.js';
import { renderDiscover } from './screens/discover.js';
import { renderCreate } from './screens/create.js';
import { renderProfile } from './screens/profile.js';
import { renderInbox } from './screens/inbox.js';

const SCREENS = {
  discover: { title: 'Discover', render: renderDiscover },
  create: { title: 'New post', render: renderCreate },
  inbox: { title: 'Inbox', render: renderInbox },
  profile: { title: 'Profile', render: renderProfile },
};

let ctx = null;

// select('home') shows the feed and refreshes it. Other names open a screen above the feed.
export function select(name, params = {}) {
  if (name === 'home') {
    ctx.screenEl.hidden = true;
    ctx.bodyEl.replaceChildren();
    setActiveTab('home');
    ctx.refreshFeed(params.focusId);
    return;
  }

  const screen = SCREENS[name];
  if (!screen) return;
  ctx.titleEl.textContent = screen.title;
  ctx.screenEl.hidden = false;
  ctx.bodyEl.replaceChildren();
  setActiveTab(name);
  screen.render(ctx.bodyEl, { ...params, palette: ctx.palette, go: select, toast: ctx.toast });
}

function setActiveTab(name) {
  renderNav(ctx.navEl, { active: name, onSelect: select });
}

export function initNavigation(options) {
  ctx = options;
  ctx.screenEl.querySelector('[data-back]').addEventListener('click', () => select('home'));
  setActiveTab('home');
}
