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
    // The pictures of the next two slides are fetched ahead, so a slide does not stand empty for a moment.
    for (const s of slides.slice(now, now + 3)) for (const img of s.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
    if (count) count.textContent = `${now + 1} / ${slides.length}`;
    bar.style.width = `${((now + 1) / slides.length) * 100}%`;
  };
  const go = (n) => {
    const to = Math.max(0, Math.min(slides.length - 1, n));
    slides[to].scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  // The slide of the moment is the one under the middle line of the screen. (A share of the slide would not do: a
  // slide with a long list of sources is never half on the screen.)
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { now = slides.indexOf(e.target); paint(); }
  }, { rootMargin: '-50% 0px -50% 0px' });
  for (const s of slides) seen.observe(s);
  paint();

  // A slide that is taller than the screen gets smaller text, in at most four steps. The last slide is a list of
  // sources: the visitor scrolls it.
  const fit = () => {
    for (const s of slides.slice(0, -1)) {
      for (let step = 0; step <= 4; step++) {
        if (step) s.dataset.fit = String(step); else delete s.dataset.fit;
        if (s.scrollHeight <= innerHeight + 2) break;
      }
    }
  };
  fit();
  document.fonts?.ready.then(fit);
  for (const img of show.querySelectorAll('img')) if (!img.complete) img.addEventListener('load', fit, { once: true });
  let wait = 0;
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(fit, 200); });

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

  // The show can run by itself: a slide every 20 seconds, or every ?auto=<5 to 600> seconds for a kiosk, and again
  // from the start after the last one. The button starts it and stops it; any other key or touch stops it too, so a
  // visitor who wants to read is not hurried.
  const asked = Number(new URLSearchParams(location.search).get('auto'));
  const seconds = Number.isFinite(asked) && asked >= 5 && asked <= 600 ? asked : 20;
  let timer = 0;
  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.className = 'sw';
  const run = (on) => {
    clearInterval(timer);
    timer = on ? setInterval(() => go(now + 1 >= slides.length ? 0 : now + 1), seconds * 1000) : 0;
    runBtn.textContent = on ? show.dataset.pause : show.dataset.play;
  };
  runBtn.addEventListener('click', () => run(!timer));
  barEl?.append(runBtn);
  run(seconds === asked && !calm);
  for (const name of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
    addEventListener(name, (ev) => { if (timer && ev.target !== runBtn) run(false); }, { passive: true });
  }
}
