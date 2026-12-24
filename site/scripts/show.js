// The show of a story. The page already works without this script: the slides snap as the visitor scrolls, so
// the down key, Page Down, the space bar and a remote control move from slide to slide. This script adds the
// left and right keys, the count and the line of progress, and the timed advance for a kiosk (?auto=<seconds>).
const show = document.querySelector('[data-show]');
if (show) {
  const slides = [...show.querySelectorAll('[data-slide]')];
  const count = show.querySelector('[data-show-count]');
  const bar = document.createElement('div');
  bar.className = 'show-progress';
  bar.setAttribute('aria-hidden', 'true');
  show.append(bar);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let now = 0;

  const paint = () => {
    if (count) count.textContent = `${now + 1} / ${slides.length}`;
    bar.style.width = `${((now + 1) / slides.length) * 100}%`;
  };
  const go = (n) => {
    const to = Math.max(0, Math.min(slides.length - 1, n));
    slides[to].scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  // The slide on the screen is the one that fills most of it.
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting && e.intersectionRatio >= 0.5) { now = slides.indexOf(e.target); paint(); }
    }
  }, { threshold: [0.5] });
  for (const s of slides) seen.observe(s);
  paint();

  // The switch between the two themes. The header has one, and the show hides the header: a bright room needs
  // the light theme, a dark room the dark one.
  const root = document.documentElement;
  const barEl = show.querySelector('.show-bar');
  if (barEl) {
    const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sw';
    const name = () => { btn.textContent = dark() ? 'Papyrus theme' : 'Black Land theme'; };
    btn.addEventListener('click', () => {
      const next = dark() ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch { /* not stored */ }
      name();
    });
    name();
    barEl.append(btn);
  }

  document.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const el = ev.target;
    if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|SUMMARY)$/.test(el.tagName))) return;
    if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); go(now + 1); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); go(now - 1); }
    else if (ev.key === 'Home') { ev.preventDefault(); go(0); }
    else if (ev.key === 'End') { ev.preventDefault(); go(slides.length - 1); }
    else if (ev.key === 'Escape') { const leave = show.querySelector('.leave'); if (leave) leave.click(); }
  });

  // A kiosk: ?auto=20 goes to the next slide every 20 seconds and starts again after the last one. Any key or
  // touch stops it, so a visitor who wants to read is not hurried.
  const auto = Number(new URLSearchParams(location.search).get('auto'));
  if (Number.isFinite(auto) && auto >= 5 && auto <= 600) {
    let timer = setInterval(() => go(now + 1 >= slides.length ? 0 : now + 1), auto * 1000);
    const stop = () => { if (timer) { clearInterval(timer); timer = 0; } };
    for (const name of ['keydown', 'pointerdown', 'wheel', 'touchstart']) addEventListener(name, stop, { once: true, passive: true });
  }
}
