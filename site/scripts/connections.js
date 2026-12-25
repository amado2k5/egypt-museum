// The Connections explorer. It asks the museum's graph service (/api/graph/…) fixed questions and shows the
// answers: everything that one record is linked to, or the shortest way between two records.
// Design: docs/engineering/16-connections.md. The state of the page is its address (?id=…&to=…), so a view can be
// shared and the Back button works. The words of the interface are in the page (data-strings).
const root = document.getElementById('cx');
const form = document.getElementById('cx-form');
const status = document.getElementById('cx-status');
if (root && form && status) start();

function start() {
  const S = JSON.parse(root.dataset.strings);
  const P = JSON.parse(root.dataset.predicates);
  const K = JSON.parse(root.dataset.kinds);
  const API = '/api/graph/';
  const HERE = '/connections/';
  const ID = /^[a-z]+\/[a-z0-9-]{1,96}$/;
  const LIMIT = 24;
  const NS = 'http://www.w3.org/2000/svg';

  const say = (text, ...args) => text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)]));
  const fill = (node, attrs, kids) => {
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
    node.append(...kids.filter((k) => k !== null && k !== undefined && k !== ''));
    return node;
  };
  const el = (tag, attrs = {}, ...kids) => fill(document.createElement(tag), attrs, kids);
  const svg = (tag, attrs = {}, ...kids) => fill(document.createElementNS(NS, tag), attrs, kids);
  const num = (n) => Number(n).toLocaleString('en-US');
  const pageOf = (id) => `/${id}/`;
  const viewOf = (id, to) => `${HERE}?id=${id}${to ? `&to=${to}` : ''}`;

  const year = (y) => (y < 0 ? say(S.bce, -y) : y < 1000 ? say(S.ce, y) : String(y));
  function years(r) {
    const a = r.start, b = r.end;
    if (typeof a !== 'number' && typeof b !== 'number') return '';
    if (typeof a !== 'number') return year(b);
    if (typeof b !== 'number' || a === b) return year(a);
    if (a < 0 && b < 0) return say(S.bce, `${-a}–${-b}`);
    return `${year(a)}–${year(b)}`;
  }
  const kind = (r) => K[r.kind] ?? String(r.kind ?? r.cls).replaceAll('-', ' ');
  const meta = (r, extra) => [kind(r), years(r), extra].filter(Boolean).join(' · ');
  /** How the link reads on the page of `from`: the name of the group in which the other record stands there. */
  const reads = (predicate, fromIsSubject) => (P[predicate] ? P[predicate][fromIsSubject ? 0 : 1] : predicate.replaceAll('_', ' '));

  async function ask(endpoint, params = {}) {
    const query = new URLSearchParams(params).toString();
    let res;
    try { res = await fetch(`${API}${endpoint}${query ? `?${query}` : ''}`, { headers: { accept: 'application/json' } }); } catch { return { away: true }; }
    // "No such record" is an answer of the service, in JSON. A 404 page of the site means that the service is not there.
    if (res.status === 404) return (res.headers.get('content-type') ?? '').includes('json') ? { missing: true } : { away: true };
    if (res.status === 400) return { bad: true };
    if (res.status === 429) return { busy: true };
    if (!res.ok) return { away: true };
    try { return { data: await res.json() }; } catch { return { away: true }; }
  }
  const tell = (text) => { status.textContent = text; };
  const problem = (answer, id) => (answer.busy ? S.busy : answer.missing ? say(S.missing, id) : answer.bad ? S.bad : S.away);

  // ---------- the two boxes ----------

  /** A box that suggests records while the visitor types. The chosen record's id goes to the hidden field. */
  function picker(input) {
    const hidden = input.parentElement.querySelector('input[type=hidden]');
    const list = el('ul', { class: 'cx-options', role: 'listbox', id: `${input.id}-list`, hidden: true });
    input.after(list);
    fill(input, { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': list.id }, []);
    let items = [];
    let active = -1;
    let run = 0;
    let timer;
    const paint = () => {
      list.replaceChildren(...items.map((r, i) => {
        const li = el('li', { role: 'option', id: `${list.id}-${i}`, 'aria-selected': String(i === active) },
          el('span', { class: 'l' }, r.label), el('span', { class: 'meta' }, meta(r)));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(r); });
        return li;
      }));
      list.hidden = !items.length;
      input.setAttribute('aria-expanded', String(items.length > 0));
      if (active >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${active}`); else input.removeAttribute('aria-activedescendant');
    };
    const close = () => { items = []; active = -1; paint(); };
    const choose = (r) => { input.value = r.label; hidden.value = r.id; close(); };
    input.addEventListener('input', () => {
      hidden.value = '';
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { run++; close(); return; }
      timer = setTimeout(async () => {
        const mine = ++run;
        const answer = await ask('search', { q });
        if (mine !== run) return;
        if (!answer.data) { close(); tell(problem(answer, q)); return; }
        items = answer.data.results.slice(0, 12);
        active = -1;
        paint();
      }, 180);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { close(); return; }
      if (!items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % items.length; paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + items.length) % items.length; paint(); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(items[active]); }
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
    /** The id of the box: the chosen record, or the first record that the typed text finds. */
    return {
      input, hidden,
      async resolve() {
        if (hidden.value) return { id: hidden.value };
        const q = input.value.trim();
        if (!q) return { id: '' };
        if (q.length < 2) return { error: S.none };
        const answer = await ask('search', { q });
        if (!answer.data) return { error: problem(answer, q) };
        return answer.data.results.length ? { id: answer.data.results[0].id } : { error: say(S.noneFound, q) };
      },
    };
  }

  const boxA = picker(document.getElementById('cx-a'));
  const boxB = picker(document.getElementById('cx-b'));
  form.hidden = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    tell(S.loading);
    const [a, b] = await Promise.all([boxA.resolve(), boxB.resolve()]);
    const error = a.error ?? b.error;
    if (error) { tell(error); return; }
    const first = a.id || b.id;
    if (!first) { tell(S.none); return; }
    location.assign(viewOf(first, a.id && b.id && a.id !== b.id ? b.id : ''));
  });

  // ---------- the parts of an answer ----------

  /** One record in a list: its name leads on through the explorer, and a second link opens its page. */
  function item(r, extra) {
    return el('li', {}, el('a', { href: viewOf(r.id) }, r.label), ' ', el('span', { class: 'meta' }, meta(r, extra)), ' ',
      el('a', { class: 'cx-page', href: pageOf(r.id), 'aria-label': say(S.pageOf, r.label) }, S.page));
  }

  function head(level, text, count) {
    const node = el(`h${level}`, {}, text);
    if (count !== undefined) node.append(' ', el('span', { class: 'count' }, num(count)));
    return node;
  }

  /** The groups of an answer to `neighbours`, as the record page names them. Two groups with one name become one. */
  function groupsOf(data) {
    const byTitle = new Map();
    for (const g of data.groups) {
      const title = reads(g.predicate, g.dir === 'out');
      let mine = byTitle.get(title);
      if (!mine) { mine = { title, total: 0, items: [], seen: new Set(), whole: true }; byTitle.set(title, mine); }
      if (g.total > g.items.length) mine.whole = false;
      mine.total = Math.max(mine.total, g.total);
      for (const r of g.items) if (!mine.seen.has(r.id)) { mine.seen.add(r.id); mine.items.push(r); }
    }
    for (const g of byTitle.values()) if (g.whole) g.total = g.items.length;
    return [...byTitle.values()];
  }

  /** A drawing of the record with some of its neighbours around it. The lists below say the same in words. */
  function drawing(record, groups) {
    // One record of each group in turn, so that every kind of link shows. A record that stands in two groups is drawn once.
    const picked = [];
    const drawn = new Set([record.id]);
    for (let round = 0; picked.length < 16; round++) {
      let any = false;
      groups.forEach((g, gi) => {
        const r = g.items[round];
        if (!r) return;
        any = true;
        if (picked.length < 16 && !drawn.has(r.id)) { drawn.add(r.id); picked.push({ r, gi }); }
      });
      if (!any) break;
    }
    if (picked.length < 2) return '';
    picked.sort((a, b) => a.gi - b.gi);
    const W = 720, H = 460, cx = W / 2, cy = H / 2, rx = 165, ry = 170;
    const cut = (text) => (text.length > 20 ? `${text.slice(0, 19)}…` : text);
    const lines = svg('g', { class: 'cx-rays' });
    const nodes = svg('g', {});
    picked.forEach(({ r, gi }, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / picked.length;
      const x = cx + rx * Math.cos(angle), y = cy + ry * Math.sin(angle);
      const side = Math.abs(x - cx) < 40 ? 'middle' : x > cx ? 'start' : 'end';
      const dx = side === 'start' ? 12 : side === 'end' ? -12 : 0;
      const dy = side === 'middle' ? (y < cy ? -14 : 24) : 5;
      lines.append(svg('line', { x1: cx, y1: cy, x2: x.toFixed(1), y2: y.toFixed(1), class: `g${gi % 6}` }));
      nodes.append(svg('a', { href: viewOf(r.id), tabindex: '-1' },
        svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 7, class: `g${gi % 6}` }),
        svg('text', { x: (x + dx).toFixed(1), y: (y + dy).toFixed(1), 'text-anchor': side }, cut(r.label))));
    });
    const middle = svg('g', { class: 'cx-middle' }, svg('circle', { cx, cy, r: 13 }),
      svg('text', { x: cx, y: cy + 36, 'text-anchor': 'middle' }, cut(record.label)));
    return el('div', { class: 'cx-map', 'aria-hidden': 'true' }, svg('svg', { viewBox: `0 0 ${W} ${H}`, focusable: 'false' }, lines, nodes, middle));
  }

  function lineage(data) {
    const parts = [];
    for (const dir of ['back', 'forward']) {
      for (const chain of data[dir] ?? []) {
        if (!chain.nodes.length) continue;
        const byDepth = new Map();
        for (const r of chain.nodes) { const l = byDepth.get(r.depth); if (l) l.push(r); else byDepth.set(r.depth, [r]); }
        const title = S[`line.${dir}.${chain.predicate}`] ?? reads(chain.predicate, dir === 'back');
        const steps = el('ol', { class: 'cx-steps' }, ...[...byDepth].sort((a, b) => a[0] - b[0]).map(([depth, list]) =>
          el('li', {}, el('span', { class: 'depth' }, depth === 1 ? S.step1 : say(S.steps, depth)), el('ul', { class: 'cx-items' }, ...list.map((r) => item(r))))));
        parts.push(el('section', {}, head(4, title, chain.nodes.length), steps, chain.truncated ? el('p', { class: 'cx-more' }, S.cut) : ''));
      }
    }
    return parts.length ? el('section', { class: 'cx-lines' }, head(3, S.lines), ...parts) : '';
  }

  function provenance(data) {
    if (!data.links?.length) return '';
    return el('section', { class: 'cx-prov' }, head(3, S.prov), el('ul', { class: 'cx-items' }, ...data.links.map((link) => {
      const li = item(link.target);
      li.prepend(el('span', { class: 'rel' }, `${reads(link.predicate, true)}: `));
      for (const up of link.chain ?? []) li.append(` ${S.in} `, el('a', { href: viewOf(up.id) }, up.label));
      return li;
    })));
  }

  // ---------- the two views ----------

  async function showOne(id) {
    tell(S.loading);
    const [near, lines, prov] = await Promise.all([ask('neighbours', { id, limit: LIMIT }), ask('lineage', { id, dir: 'both' }),
      id.startsWith('object/') ? ask('provenance', { id }) : Promise.resolve({})]);
    if (!near.data) { tell(problem(near, id)); return; }
    const record = near.data.record;
    const groups = groupsOf(near.data);
    boxA.input.value = record.label;
    boxA.hidden.value = record.id;
    document.title = `${record.label} · ${document.title}`;
    const lists = groups.map((g) => el('section', {}, head(4, g.title, g.total), el('ul', { class: 'cx-items' }, ...g.items.map((r) => item(r, r.role))),
      g.total > g.items.length ? el('p', { class: 'cx-more' }, say(S.firstOf, num(g.items.length), num(g.total), record.label)) : ''));
    root.replaceChildren(el('article', { class: 'cx-one' },
      el('header', { class: 'cx-head' }, el('h2', {}, record.label), el('p', { class: 'meta' }, meta(record)),
        el('p', {}, el('a', { href: pageOf(record.id) }, say(S.open, record.label)))),
      drawing(record, groups),
      el('section', { class: 'cx-groups' }, head(3, S.links), ...(lists.length ? lists : [el('p', {}, S.noLinks)])),
      lines.data ? lineage(lines.data) : '', prov.data ? provenance(prov.data) : ''));
    tell('');
  }

  async function showWay(from, to) {
    tell(S.loading);
    const answer = await ask('path', { from, to });
    if (!answer.data) { tell(problem(answer, answer.missing ? `${from}, ${to}` : from)); return; }
    const d = answer.data;
    boxA.input.value = d.from.label; boxA.hidden.value = d.from.id;
    boxB.input.value = d.to.label; boxB.hidden.value = d.to.id;
    const title = say(S.fromTo, d.from.label, d.to.label);
    document.title = `${title} · ${document.title}`;
    const more = el('p', { class: 'cx-all' }, el('a', { href: viewOf(d.from.id) }, say(S.allOf, d.from.label)), ' · ', el('a', { href: viewOf(d.to.id) }, say(S.allOf, d.to.label)));
    if (!d.found) {
      root.replaceChildren(el('article', { class: 'cx-way' }, el('header', { class: 'cx-head' }, el('h2', {}, title), el('p', {}, S.notFound)), more));
      tell('');
      return;
    }
    // Two ways through the same records (born in the city, buried in the city) are one way with two statements.
    const merged = new Map();
    for (const path of d.paths) {
      const key = path.nodes.map((r) => r.id).join(' ');
      const words = path.steps.map((step, i) => [reads(step.predicate, step.a === path.nodes[i].id), step.role].filter(Boolean).join(' · '));
      const mine = merged.get(key);
      if (mine) mine.words.forEach((list, i) => { if (!list.includes(words[i])) list.push(words[i]); });
      else merged.set(key, { nodes: path.nodes, words: words.map((w) => [w]) });
    }
    const ways = [...merged.values()].map((way, n) => {
      const chain = el('ol', { class: 'cx-chain' });
      way.nodes.forEach((r, i) => {
        chain.append(item(r));
        if (way.words[i]) chain.append(el('li', { class: 'cx-step' }, way.words[i].join(', ')));
      });
      return el('section', {}, merged.size > 1 ? head(3, say(S.way, n + 1)) : '', chain);
    });
    root.replaceChildren(el('article', { class: 'cx-way' },
      el('header', { class: 'cx-head' }, el('h2', {}, title),
        el('p', { class: 'meta' }, merged.size > 1 ? say(S.foundN, d.length, merged.size) : say(S.found1, d.length)),
        d.via === 'shared' ? el('p', { class: 'cx-more' }, S.weak) : ''),
      ...ways, more));
    tell('');
  }

  // ---------- begin ----------

  const asked = new URLSearchParams(location.search);
  const id = asked.get('id') ?? '';
  const to = asked.get('to') ?? '';
  // `data-ready` says that the view is written, or that the page has said why it is not (the browser check waits for it).
  const view = id && (!ID.test(id) || (to && !ID.test(to))) ? Promise.resolve(tell(S.bad))
    : id && to && id !== to ? showWay(id, to) : id ? showOne(id) : Promise.resolve();
  view.finally(() => {
    // No answer: the examples below come up again.
    if (!root.childElementCount) document.documentElement.removeAttribute('data-asked');
    root.dataset.ready = '';
  });

  // What the graph holds, and when it was made. This is also the first sign that the service is away.
  ask('health').then((answer) => {
    const g = answer.data?.graph;
    if (!answer.data) { if (!id) tell(problem(answer, '')); return; }
    // The service answers and its database is empty: it can answer no question, so the page says that it rests.
    if (!g?.synced) { if (!id) tell(S.away); return; }
    const day = new Date(g.synced).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    root.after(el('p', { class: 'cx-graph' }, say(S.graph, num(g.records), num(g.edges), day)));
  });
}
