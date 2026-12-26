// The search page. It looks a name up in the names index: small files that the build wrote, one for each
// beginning of a key. Nothing is sent to a server but the requests for those files.
// Design: docs/engineering/11-search.md. The page works without this script: it then shows the A–Z lists.
import { answer, askedIn, idKeys, idUrl, searchAddress } from './search-keys.js';
import { passageUrl, snippet, textLookup } from './search-text.js';

const box = document.getElementById('results');
const input = document.getElementById('q2');
if (box && input) start();

function start() {
  const S = JSON.parse(box.dataset.strings);
  const CLASSES = JSON.parse(box.dataset.classes);
  const PAGE = 50;
  const TEXTS = 6;
  const files = new Map();
  let index;
  let textIndex;
  let run = 0;
  let only = '';
  let shown = PAGE;
  let shownTexts = TEXTS;
  let last = { q: '', hits: [], loose: [], more: false, texts: null };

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
    const [names, byId] = await Promise.all([getJson('/search/guides.json').then((file) => answer(q, index, getJson, file)), findIds(q)]);
    // A number that is an identifier leads to one record, or to very few: they stand before the names.
    if (!byId.length) return { q, ...names };
    const have = new Set(byId.map((h) => h.url));
    return { q, ...names, short: false, hits: [...byId, ...names.hits.filter((h) => !have.has(h.url))], loose: names.loose ?? [] };
  }

  /** The records that carry an identifier of another list: a Wikidata, Pleiades, GeoNames or VIAF number. */
  async function findIds(q) {
    const out = [];
    for (const key of idKeys(q)) {
      const file = await getJson(idUrl(key));
      for (const [url, label, hint] of file?.[key] ?? []) out.push({ url, label, name: label, hint });
    }
    return out;
  }

  /** The passages for a query: their numbers, and the text of the first ones. */
  async function findTexts(q) {
    textIndex ??= await getJson('/search/text/index.json');
    if (!textIndex?.n) return null;
    const got = await textLookup(q, textIndex, getJson);
    await loadPassages(got.hits.slice(0, TEXTS));
    return got;
  }
  const passages = new Map();
  async function loadPassages(numbers) {
    await Promise.all(numbers.filter((n) => !passages.has(n)).map(async (n) => {
      const file = await getJson(passageUrl(n, textIndex.per));
      const p = file?.p[n % textIndex.per];
      if (p) passages.set(n, p);
    }));
  }

  // The early pictures are the one kind of result whose address does not begin with its class.
  const classOf = (url) => (url.startsWith('/collection/pictures/') ? 'pictures' : url.split('/')[1]);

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

  /** One passage: the page and the heading, what kind of page it is, and the piece of text with the words marked. */
  function passage(n, terms) {
    const [url, title, kind, heading, text] = passages.get(n);
    const li = el('li', { class: 'passage' }, el('a', { href: url }, title, ...(heading ? [': ', heading] : [])), el('span', { class: 'meta' }, kind));
    const p = el('p');
    for (const [piece, hit] of snippet(text, terms)) p.append(hit ? el('mark', {}, piece) : piece);
    li.append(p);
    return li;
  }

  function paintTexts() {
    const { texts } = last;
    const have = texts?.hits.filter((n) => passages.has(n)) ?? [];
    if (!have.length) return;
    box.append(el('h2', { id: 'h-texts' }, S.texts), el('p', { class: 'find-note' }, texts.all ? S.textsHelp : S.textsSome));
    const ul = el('ul', { class: 'passages' });
    for (const n of have.slice(0, shownTexts)) ul.append(passage(n, texts.terms));
    box.append(ul);
    const rest = texts.hits.length - Math.min(shownTexts, have.length);
    if (rest > 0) {
      const b = el('button', { type: 'button', class: 'more' }, say(S.more, Math.min(TEXTS * 2, rest)));
      b.addEventListener('click', async () => {
        const first = shownTexts;
        shownTexts += TEXTS * 2;
        await loadPassages(texts.hits.slice(0, shownTexts));
        paint();
        box.querySelectorAll('.passages > li')[first]?.querySelector('a')?.focus();
      });
      box.append(b);
    }
  }

  function paintGuide() {
    if (!last.guide) return;
    const [title, links] = last.guide;
    const ul = el('ul', { class: 'cards' });
    for (const [url, label, hint] of links) ul.append(el('li', { class: 'card' }, el('a', { href: url }, label), ...(hint ? [el('span', { class: 'meta' }, hint)] : [])));
    box.append(el('section', { class: 'guide', 'aria-labelledby': 'h-guide' }, el('h2', { id: 'h-guide' }, title), ul));
  }

  function paint() {
    const { q, hits, loose, more } = last;
    box.replaceChildren();
    if (!q.trim()) return;
    paintGuide();
    if (last.failed) { box.append(el('p', { class: 'find-note' }, S.failed)); return; }
    if (last.short) { box.append(el('p', { class: 'find-note' }, S.short)); return; }
    const year = /^(\d{1,4})\s*(bce|bc|ce|ad)?$/i.exec(q.trim());
    if (year && last.yearUrl) box.append(el('p', { class: 'find-year' }, el('a', { href: last.yearUrl }, say(S.year, last.yearLabel))));
    if (!hits.length && !loose.length) {
      if (last.texts?.hits.length) box.append(el('p', { class: 'find-note' }, say(S.textsOnly, q)));
      // The texts are looked up after the names: until they are here, nothing is said about the query.
      else if (last.done && !last.guide) box.append(el('h2', {}, say(S.none, q)), el('p', { class: 'find-note' }, S.noneHelp));
      paintTexts();
      return;
    }
    const counts = new Map();
    for (const h of hits) counts.set(classOf(h.url), (counts.get(classOf(h.url)) ?? 0) + 1);
    if (only && !counts.has(only)) only = '';
    const list = only ? hits.filter((h) => classOf(h.url) === only) : hits;
    if (hits.length) {
      // The name has no such title in the museum: the page says what it looked for in place of the query.
      box.append(el('h2', {}, say(hits.length === 1 ? S.one : S.many, hits.length, last.as ?? q)));
      if (last.as) box.append(el('p', { class: 'find-note' }, last.province ? say(S.inProvince, q, last.as, last.province) : say(S.untitled, q, last.as)));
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
    paintTexts();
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
    last = { ...found, ...year, texts: null, done: false };
    shown = PAGE;
    shownTexts = TEXTS;
    paint();
    // The address can be kept and sent on; its words stand behind the "#", which a browser sends to no server.
    if (push) history.replaceState(null, '', searchAddress(q));
    document.title = q.trim() ? `${q} · ${S.title}` : S.title;
    // The names are on the page; the texts come after them, and only for the query that is still in the box.
    const texts = q.trim() && !found.short && !found.failed ? await findTexts(q).catch(() => null) : null;
    if (mine !== run) return;
    last = { ...last, texts, done: true };
    // Nothing found: the lists from A to Z come up to the visitor again.
    if (!last.hits.length && !last.loose.length && !texts?.hits.length) document.documentElement.removeAttribute('data-asked');
    document.documentElement.setAttribute('data-answered', '');
    // The list of names stays as it is, so that a visitor who has moved into it keeps the place.
    if (last.hits.length || last.loose.length) paintTexts(); else paint();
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
  const asked = () => {
    const q = askedIn(location);
    // Another "#" leads to a place on the page ("#main").
    if (!q || q === input.value) return;
    clearTimeout(timer);
    input.value = q;
    search(q, location.search !== '');
  };
  // The search box of the header asks from the search page itself too.
  addEventListener('hashchange', asked);
  asked();
}
