// The remote control of Room mode: four arrows, Enter and Back. The page is complete without this script; site.js
// loads it when Room mode is on.
//   Left and right   earlier and later, the pages of a list, or the show of a story. On the home page right starts the walk.
//   Up and down      read on. At the foot of a page down goes downstream; at its head up goes upstream.
//   Enter            chooses a link on the screen; then the arrows move from link to link, and Enter opens one.
//   Escape or Back   leaves the choice, and then goes up one level.
// A quiet line at the foot of the screen names what each key does on this page and at this moment.
const root = document.documentElement;
const main = document.getElementById('main');
const home = document.body.classList.contains('p-home');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = () => (calm.matches ? 'auto' : 'smooth');
const ARROW = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
/** What a visitor can choose, and what keeps the arrow keys for itself. */
const CHOICE = 'a[href], button, summary';
const OWN_KEYS = 'input, textarea, select, video, audio, model-viewer, .leaflet-container, [contenteditable="true"]';

/** The links behind the four directions, the strongest first. */
const WAYS = {
  left: ['.compass a[data-go="e"]', 'main a[rel~="prev"]'],
  right: ['.compass a[data-go="l"]', 'main a[rel~="next"]', '.to-show a'],
  up: ['.compass a[data-go="u"]'],
  down: ['.compass a[data-go="d"]'],
};
const way = (dir) => {
  for (const s of WAYS[dir]) { const el = document.querySelector(s); if (el) return el; }
  // The home page names what comes next in its body.
  const { next, nextTitle } = document.body.dataset;
  return dir === 'right' && next ? Object.assign(document.createElement('a'), { href: next, title: nextTitle }) : null;
};
const words = (el) => {
  const dir = el.querySelector?.('.dir')?.textContent.trim();
  const to = (el.querySelector?.('.to')?.textContent ?? el.title ?? '').trim() || el.textContent.trim();
  return [dir && dir !== to ? dir : '', to];
};
const open = (el) => { location.href = el.href; };

const atTop = () => scrollY < 8;
const atFoot = () => scrollY + innerHeight >= root.scrollHeight - 8;
const box = (el) => el.getBoundingClientRect();
const chosen = () => { const el = document.activeElement; return el && el !== document.body && el !== main && el.matches(CHOICE) ? el : null; };

const choices = () => [...document.querySelectorAll(CHOICE)].filter((el) => {
  if (el.closest('.skip, .room-keys, [aria-hidden="true"]')) return false;
  const r = box(el);
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
});

const choose = (el) => {
  el.focus({ preventScroll: true });
  const r = box(el);
  if (r.top < innerHeight * .12 || r.bottom > innerHeight * .82) el.scrollIntoView({ behavior: smooth(), block: 'center' });
  paint();
};

/** The nearest choice in one direction. One beside the line of the arrow counts as farther away than one on it. */
const nearest = (from, dir) => {
  const a = box(from);
  let best = null;
  let least = Infinity;
  for (const el of choices()) {
    if (el === from) continue;
    const b = box(el);
    const gap = { left: a.left - b.right, right: b.left - a.right, up: a.top - b.bottom, down: b.top - a.bottom }[dir];
    const side = dir === 'left' || dir === 'right' ? Math.max(b.top - a.bottom, a.top - b.bottom, 0) : Math.max(b.left - a.right, a.left - b.right, 0);
    // Two lines of text touch: a small overlap is still "below".
    if (gap < -Math.min(a.height, b.height) / 2) continue;
    // Left and right stay in their row.
    if ((dir === 'left' || dir === 'right') && side > Math.max(a.height, b.height)) continue;
    const far = Math.max(gap, 0) + side * 3;
    if (far < least) { least = far; best = el; }
  }
  return best;
};

const firstInView = () => {
  const seen = choices().filter((el) => { const r = box(el); return r.top >= 0 && r.bottom <= innerHeight * .92; });
  return seen.find((el) => main.contains(el)) ?? seen[0] ?? choices().find((el) => main.contains(el));
};

/** The first door of the home page: the highest reach on the picture of the night, else the first of the ways in. */
const door = () => ['.night-doors a[href]', '.home-ways a[href], .home-halls a[href]'].map((s) => [...document.querySelectorAll(s)]
  .filter((el) => box(el).width > 0).sort((a, b) => box(a).top - box(b).top)[0]).find(Boolean) ?? firstInView();

const read = (sign) => scrollBy({ top: sign * innerHeight * .7, behavior: smooth() });

let bar;
const key = (sign, say, to) => {
  const span = document.createElement('span');
  const k = document.createElement('kbd');
  k.textContent = sign;
  span.append(k, ` ${say}`);
  if (to) { const b = document.createElement('b'); b.textContent = to; span.append(say ? ': ' : ' ', b); }
  return span;
};
let said = '';
function paint() {
  if (!bar || !root.hasAttribute('data-room')) return;
  const line = [];
  if (chosen()) line.push(['← ↑ ↓ →', 'Move'], ['Enter', 'Open'], ['Back', 'Read on']);
  else {
    const [left, right, up, down] = ['left', 'right', 'up', 'down'].map(way);
    if (left) line.push(['←', ...words(left)]);
    if (right) line.push(['→', ...words(right)]);
    if (home) line.push(['↓', 'Choose a door']);
    else if (atTop() && up) line.push(['↑', ...words(up)], ['↓', 'Read']);
    else if (atFoot() && down) line.push(['↓', ...words(down)], ['↑', 'Read']);
    else line.push([atTop() ? '↓' : '↑ ↓', 'Read']);
    line.push(['Enter', home ? 'Look around' : 'Choose a link']);
  }
  const now = JSON.stringify(line);
  if (now === said) return;
  said = now;
  bar.replaceChildren(...line.map((x) => key(...x)));
}

function press(ev) {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.defaultPrevented) return;
  if (ev.target instanceof Element && ev.target.closest(OWN_KEYS)) return;
  const dir = ARROW[ev.key];
  const now = chosen();
  if (ev.key === 'Enter') {
    if (now) return;
    const el = home && atTop() ? door() : firstInView();
    if (el) { ev.preventDefault(); choose(el); }
    return;
  }
  if (ev.key === 'Escape' || ev.key === 'GoBack' || ev.key === 'BrowserBack') {
    if (now) { ev.preventDefault(); now.blur(); paint(); return; }
    const level = [...document.querySelectorAll('.crumbs a')].at(-1);
    if (ev.key === 'Escape' && level) { ev.preventDefault(); open(level); }
    return;
  }
  if (!dir) return;
  ev.preventDefault();
  if (now) {
    const to = nearest(now, dir);
    const r = to && box(to);
    // A long text between two links is read on the way, one part of the screen after the other.
    if (r && (dir === 'left' || dir === 'right' || (r.top < innerHeight * 1.3 && r.bottom > -innerHeight * .3))) choose(to);
    else if (dir === 'up' || dir === 'down') read(dir === 'up' ? -1 : 1);
    return;
  }
  if (home && dir === 'down') { choose(door()); return; }
  if ((dir === 'down' && !atFoot()) || (dir === 'up' && !atTop())) { read(dir === 'up' ? -1 : 1); return; }
  // A key that is held down reads to the end of the page and stops there.
  const el = ev.repeat ? null : way(dir);
  if (el) open(el);
}

let on = false;
/** Starts or stops the remote control. A show has keys of its own (show.js). */
export function room(want) {
  if (want === on || document.body.classList.contains('p-show')) return;
  on = want;
  if (!on) { bar?.remove(); removeEventListener('keydown', press); return; }
  bar ??= Object.assign(document.createElement('p'), { className: 'room-keys' });
  said = '';
  document.body.append(bar);
  // The doors on the picture repeat a list, so the Tab key skips them; the arrows of a remote control reach them.
  document.querySelector('.night-doors')?.removeAttribute('aria-hidden');
  addEventListener('keydown', press);
  let wait = 0;
  const later = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(paint); };
  for (const name of ['scroll', 'resize', 'focusin', 'focusout']) addEventListener(name, later, { passive: true });
  paint();
}
