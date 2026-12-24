// The search page. It looks a name up in the names index: small files that the build wrote, one for each
// beginning of a key. Nothing is sent to a server but the requests for those files.
// Design: docs/engineering/11-search.md. The page works without this script: it then shows the A–Z lists.
import { lookup } from './search-keys.js';

const box = document.getElementById('results');
const input = document.getElementById('q2');
if (box && input) start();

function start() {
  const S = JSON.parse(box.dataset.strings);
  const CLASSES = JSON.parse(box.dataset.classes);
  const PAGE = 50;
  const files = new Map();
  let index;
  let run = 0;
  let only = '';
  let shown = PAGE;
  let last = { q: '', hits: [], loose: [], more: false };

  const say = (text, ...args) => text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)]));
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
    node.append(...kids);
    return node;
  };
  const getJson = async (url) => {
    if (!files.has(url)) {
      files.set(url, fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    return files.get(url);
  };
  async function find(q) {
    index ??= await getJson('/search/index.json');
    if (!index) return { q, hits: [], loose: [], more: false, failed: true };
    return { q, ...(await lookup(q, index, getJson)) };
  }

  const classOf = (url) => url.split('/')[1];

  function item(hit) {
    const li = el('li', { class: 'card' }, el('a', { href: hit.url }, hit.label));
    // The first words of a very long title stand in the index as a name: the label says them already.
    if (hit.name !== hit.label && !hit.label.startsWith(hit.name)) {
      const arabic = /[\u0600-\u06ff]/.test(hit.name);
      li.append(' ', el('span', { class: 'aka', lang: arabic ? 'ar' : 'und', dir: arabic ? 'rtl' : undefined }, hit.name));
    }
    li.append(el('span', { class: 'meta' }, hit.hint));
    return li;
  }

  function paint() {
    const { q, hits, loose, more } = last;
    box.replaceChildren();
    if (!q.trim()) return;
    if (last.failed) { box.append(el('p', { class: 'find-note' }, S.failed)); return; }
    if (last.short) { box.append(el('p', { class: 'find-note' }, S.short)); return; }
    const year = /^(\d{1,4})\s*(bce|bc|ce|ad)?$/i.exec(q.trim());
    if (year && last.yearUrl) box.append(el('p', { class: 'find-year' }, el('a', { href: last.yearUrl }, say(S.year, last.yearLabel))));
    if (!hits.length && !loose.length) {
      box.append(el('h2', {}, say(S.none, q)), el('p', { class: 'find-note' }, S.noneHelp));
      return;
    }
    const counts = new Map();
    for (const h of hits) counts.set(classOf(h.url), (counts.get(classOf(h.url)) ?? 0) + 1);
    if (only && !counts.has(only)) only = '';
    const list = only ? hits.filter((h) => classOf(h.url) === only) : hits;
    if (hits.length) {
      box.append(el('h2', {}, say(hits.length === 1 ? S.one : S.many, hits.length, q)));
      if (counts.size > 1) {
        const chips = el('div', { class: 'chips', role: 'group', 'aria-label': S.filter });
        const chip = (cls, label, n) => {
          const b = el('button', { type: 'button', 'aria-pressed': String(only === cls) }, `${label} `, el('span', { class: 'count' }, String(n)));
          b.addEventListener('click', () => { only = cls; shown = PAGE; paint(); });
          return b;
        };
        chips.append(chip('', S.all, hits.length));
        for (const cls of Object.keys(CLASSES)) if (counts.has(cls)) chips.append(chip(cls, CLASSES[cls], counts.get(cls)));
        box.append(chips);
      }
      const ul = el('ul', { class: 'cards' });
      for (const h of list.slice(0, shown)) ul.append(item(h));
      box.append(ul);
      if (list.length > shown) {
        const b = el('button', { type: 'button', class: 'more' }, say(S.more, Math.min(PAGE, list.length - shown)));
        b.addEventListener('click', () => {
          const first = shown;
          shown += PAGE;
          paint();
          box.querySelectorAll('.cards > li')[first]?.querySelector('a')?.focus();
        });
        box.append(b);
      }
      if (more) box.append(el('p', { class: 'find-note' }, S.moreLetters));
    }
    if (loose.length) {
      box.append(el('h2', {}, hits.length ? S.similar : say(S.similarOnly, q)), el('p', { class: 'find-note' }, S.similarHelp));
      const ul = el('ul', { class: 'cards' });
      for (const h of loose.slice(0, PAGE)) ul.append(item(h));
      box.append(ul);
    }
  }

  async function yearLink(q) {
    const m = /^(\d{1,4})\s*(bce|bc|ce|ad)?$/i.exec(q.trim());
    if (!m || Number(m[1]) < 1) return {};
    const before = /^b/i.test(m[2] ?? '');
    const url = `/year/${Number(m[1])}${before ? '-bce' : ''}/`;
    const ok = await fetch(url, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
    return ok ? { yearUrl: url, yearLabel: `${Number(m[1])}${before ? ' BCE' : ''}` } : {};
  }

  async function search(q, push) {
    const mine = ++run;
    const [found, year] = await Promise.all([q.trim() ? find(q) : { q, hits: [], loose: [], more: false }, yearLink(q)]);
    // A slower answer to an older query is dropped.
    if (mine !== run) return;
    last = { ...found, ...year };
    shown = PAGE;
    paint();
    const url = new URL(location.href);
    if (q.trim()) url.searchParams.set('q', q); else url.searchParams.delete('q');
    if (push) history.replaceState(null, '', url);
    document.title = q.trim() ? `${q} · ${S.title}` : S.title;
  }

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => search(input.value, true), 180);
  });
  input.form?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearTimeout(timer);
    search(input.value, true);
  });
  const q = new URL(location.href).searchParams.get('q') ?? '';
  if (q) { input.value = q; search(q, false); }
}
