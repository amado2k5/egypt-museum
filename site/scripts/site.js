// Adds to a page that is already complete: the theme switch, the Room switch, the arrow keys of Room mode,
// and the current chapter brought into view on a narrow screen.
const root = document.documentElement;
const store = (name) => { try { return window[name]; } catch { return null; } };
const local = store('localStorage');
const session = store('sessionStorage');

const switches = document.querySelector('.switches');
if (switches) {
  const themeBtn = switches.querySelector('[data-switch="theme"]');
  const roomBtn = switches.querySelector('[data-switch="room"]');
  const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const paint = () => {
    // The button names the theme that a press will give.
    const name = dark() ? 'Papyrus theme' : 'Black Land theme';
    themeBtn.querySelector('.sw-t').textContent = name;
    themeBtn.title = name;
    roomBtn.setAttribute('aria-pressed', String(root.hasAttribute('data-room')));
  };
  themeBtn.addEventListener('click', () => {
    const next = dark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try { local?.setItem('theme', next); } catch { /* not stored */ }
    paint();
  });
  roomBtn.addEventListener('click', () => {
    const on = !root.hasAttribute('data-room');
    root.toggleAttribute('data-room', on);
    try {
      if (on) local?.setItem('room', '1'); else { local?.removeItem('room'); session?.removeItem('room'); }
    } catch { /* not stored */ }
    paint();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  paint();
  switches.hidden = false;
}

// A picture of human remains is not fetched before the visitor opens its notice. The page holds a link to the
// picture; when the notice opens, the picture takes the place of the link. Without this script the link stays.
for (const veil of document.querySelectorAll('.veil details')) {
  veil.addEventListener('toggle', () => {
    const link = veil.querySelector('.veil-open a');
    if (!veil.open || !link) return;
    const img = new Image(Number(link.dataset.w) || undefined, Number(link.dataset.h) || undefined);
    img.alt = link.dataset.alt ?? '';
    img.decoding = 'async';
    img.src = link.href;
    link.parentElement.replaceWith(img);
  });
}

// The line "How to cite" says which state of the museum was read. The day is in one small file, not in the pages:
// a day in the HTML would change every page with every build.
const cite = document.querySelector('.cite-line cite');
if (cite) {
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    watch.disconnect();
    fetch('/about/cite/edition.json').then((r) => r.json()).then(({ words }) => { cite.after(`, state of ${words}`); }).catch(() => { /* the line stands without the day */ });
  }, { rootMargin: '600px' }).observe(cite);
}

// On a narrow screen the halls, the Ribbon and the River scroll sideways: bring the current one into view.
for (const now of document.querySelectorAll('.halls [aria-current], .ribbon [aria-current], .river [aria-current]')) {
  const strip = now.closest('ol, ul');
  if (strip && strip.scrollWidth > strip.clientWidth) {
    const a = now.getBoundingClientRect(), b = strip.getBoundingClientRect();
    strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }
}

// Room mode: the arrow keys are the four directions. Left and right are earlier and later; up and down are
// upstream and downstream. Typing in a field and keys with a modifier are left alone.
const GO = { ArrowLeft: 'e', ArrowRight: 'l', ArrowUp: 'u', ArrowDown: 'd' };
document.addEventListener('keydown', (ev) => {
  if (!root.hasAttribute('data-room') || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  const el = ev.target;
  if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
  const key = GO[ev.key];
  if (!key) return;
  const link = document.querySelector(`.compass a[data-go="${key}"]`);
  if (link) { ev.preventDefault(); link.click(); }
});
