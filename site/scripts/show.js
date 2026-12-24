// The show of a story. The page already works without this script: the slides snap as the visitor scrolls, so
// the down key, Page Down, the space bar and a remote control move from slide to slide. This script adds the
// left and right keys, the count and the line of progress, and the timed advance for a kiosk (?auto=<seconds>).
const show = document.querySelector('[data-show]');
if (show) {
  const whole = [...show.querySelectorAll('[data-slide]')];
  // The slides as they stand on this screen: a slide that does not fit is divided, so there can be more of them.
  let slides = whole;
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

  // A slide that is taller than the screen gets smaller text, in at most four steps. On a screen that people sit in
  // front of, three steps are enough: what still does not fit goes on to a slide of its own, so no word is cut off
  // and the letters stay large. On a phone the visitor scrolls. The last slide is a list of sources: it scrolls too.
  const desk = matchMedia('(min-width: 60em) and (min-height: 34em) and (min-aspect-ratio: 5/4)');
  const fits = (s) => {
    for (let step = 0; step <= (desk.matches ? 3 : 4); step++) {
      if (step) s.dataset.fit = String(step); else delete s.dataset.fit;
      if (s.scrollHeight <= innerHeight + 2) return true;
    }
    return false;
  };
  const text = (s) => s.querySelector('.slide-text');
  /** What stands under the heading of a slide: paragraphs, the accounts of a matter, the list of the stops. */
  const blocks = (s) => [...text(s).children].filter((x) => !x.matches('h2, .where, .slide-more'));
  /** An empty slide after another one, with the title of the first. */
  const after = (s) => {
    const next = document.createElement('section');
    next.className = `slide${s.classList.contains('slide-saw') ? ' slide-saw' : ''}`;
    next.dataset.slide = '';
    next.dataset.more = '';
    next.setAttribute('aria-labelledby', s.getAttribute('aria-labelledby'));
    const box = document.createElement('div');
    box.className = 'slide-text';
    const head = document.createElement('p');
    head.className = 'slide-more';
    head.textContent = `${document.getElementById(s.getAttribute('aria-labelledby')).textContent} (continued)`;
    box.append(head);
    next.append(box);
    s.after(next);
    return next;
  };
  /** Where the children of a block that was cut in two came from. */
  let cut = [];
  const divide = (s) => {
    if (fits(s)) return;
    const next = after(s);
    const box = text(next);
    let moved = 0;
    while (blocks(s).length > 1 && (!fits(s) || moved < 200)) {
      const left = blocks(s);
      const n = left.at(-1).matches('.views-note') && left.length > 2 ? 2 : 1;
      if (left.length - n < 1) break;
      for (const x of left.slice(-n).reverse()) { box.firstElementChild.after(x); moved += x.textContent.length; }
    }
    if (!fits(s)) {
      // One block alone is too tall: the accounts of a matter, or the stops of a long walk. Half of them go on.
      const part = blocks(s)[0];
      const list = part?.matches('.views') ? part : part?.querySelector('ol.stops');
      if (list && list.children.length > 1) {
        const rest = list.cloneNode(false);
        const kids = [...list.children];
        rest.append(...kids.slice(Math.ceil(kids.length / 2)));
        cut.push([rest, list]);
        box.firstElementChild.after(rest);
        fits(s);
      }
    }
    if (blocks(next).length) divide(next); else next.remove();
  };
  /** Puts a divided slide together again, for a screen of another size. */
  const join = () => {
    for (const [rest, list] of cut.reverse()) { list.append(...rest.children); rest.remove(); }
    cut = [];
    for (const s of whole) for (let n = s.nextElementSibling; n?.dataset.more === ''; n = s.nextElementSibling) { text(s).append(...blocks(n)); n.remove(); }
  };
  const fit = () => {
    const here = slides[now];
    const at = whole.includes(here) ? here : whole.findLast((s) => here && s.compareDocumentPosition(here) & Node.DOCUMENT_POSITION_FOLLOWING);
    join();
    for (const s of whole.slice(0, -1)) if (desk.matches) divide(s); else fits(s);
    slides = [...show.querySelectorAll('[data-slide]')];
    seen.disconnect();
    for (const s of slides) seen.observe(s);
    // The slide that the visitor reads stays on the screen when the slides before it were divided.
    if (at && now > 0) { now = Math.max(0, slides.indexOf(at)); at.scrollIntoView({ behavior: 'auto', block: 'start' }); }
    paint();
  };
  fit();
  let wait = 0;
  // "data-fitting" says that the slides will change in a moment: tools/check/browser.ts waits until it is gone.
  const later = () => { clearTimeout(wait); show.dataset.fitting = ''; wait = setTimeout(() => { fit(); delete show.dataset.fitting; }, 150); };
  document.fonts?.ready.then(later);
  for (const img of show.querySelectorAll('img')) if (!img.complete) img.addEventListener('load', later, { once: true });
  // On a phone the height changes each time the address bar comes or goes. That is no new screen: a new fit would
  // throw the visitor back to the top of a long slide.
  const screenNow = () => (desk.matches ? `${innerWidth}x${innerHeight}` : `${innerWidth}`);
  let fitted = screenNow();
  addEventListener('resize', () => { const size = screenNow(); if (size !== fitted) { fitted = size; later(); } });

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
