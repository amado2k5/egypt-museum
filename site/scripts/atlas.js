// The atlas: Leaflet with the museum's own basemap (PMTiles) and the points of the place and monument records.
// The page is complete without this script: it then shows the lists of governorates.
// Design: docs/engineering/07-maps.md, section 8.
import { basemapLayer } from './basemap-layer.js';

const box = document.getElementById('atlas');
if (box) start().catch(() => { box.hidden = true; });

function loadScript(src) {
  return new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = done;
    s.onerror = fail;
    document.head.append(s);
  });
}

async function start() {
  const S = JSON.parse(box.dataset.strings);
  await Promise.all([loadScript('/assets/vendor/leaflet.js'), loadScript('/assets/vendor/pmtiles.js')]);
  const L = window.L;
  const index = await fetch(box.dataset.index).then((r) => r.json());
  const root = document.documentElement;
  const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
    node.append(...kids);
    return node;
  };
  const say = (text, ...args) => text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)]));

  box.hidden = false;
  const mapEl = document.getElementById('atlas-map');
  const listEl = document.getElementById('atlas-list');
  const countEl = document.getElementById('atlas-count');
  const noteEl = document.getElementById('atlas-note');

  // Where to begin: the address may name a view ("#11/30.0444/31.2357") and a point to mark.
  const [w, s, e, n] = index.frame;
  const fromHash = () => {
    const m = /^#(\d{1,2})\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(location.hash);
    return m ? { zoom: Number(m[1]), center: [Number(m[2]), Number(m[3])] } : null;
  };
  const first = fromHash();
  const map = L.map(mapEl, {
    center: first?.center ?? [26.8, 30.8], zoom: first?.zoom ?? 6, zoomSnap: 1, fadeAnimation: false,
    maxBounds: [[s, w], [n, e]], maxBoundsViscosity: 0.8, renderer: L.canvas({ padding: 0.3 }), attributionControl: false,
  });
  if (!first) map.fitBounds([[22, 25], [31.7, 35.8]]);

  // The basemap of the theme. When the visitor changes the theme, the other archive is shown.
  let base;
  const paintBase = () => {
    const isDark = dark();
    if (base) map.removeLayer(base);
    mapEl.dataset.style = isDark ? 'dark' : 'light';
    base = basemapLayer(L, window.pmtiles, isDark ? box.dataset.tilesDark : box.dataset.tilesLight);
    base.archive.getHeader().then(() => { noteEl.hidden = true; }, () => { noteEl.hidden = false; });
    base.addTo(map);
    map.setMinZoom(base.options.minZoom);
    map.setMaxZoom(base.options.maxZoom);
  };
  paintBase();
  new MutationObserver(paintBase).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!root.dataset.theme) paintBase(); });

  // The points. The best-known first; a reach file is loaded when its ground is in view and the map is close.
  const NEAR = 8;       // from this zoom the reach files are loaded and records of importance 2 are shown
  const CLOSE = 11;     // from this zoom every record is shown
  const MOST = 1200;    // the most points drawn at once
  const LABELS = 12;    // the most names written on the map
  const loaded = new Set();
  const cells = new Set(index.cells);
  const points = new Map();
  const add = (list) => { for (const p of list) if (!points.has(p[2])) points.set(p[2], p); };
  add(await fetch(index.top).then((r) => r.json()));
  const groups = new Set(['s', 'a', 'm', 'n']);
  const marks = L.layerGroup().addTo(map);
  const colour = (name) => getComputedStyle(mapEl).getPropertyValue(name).trim();

  const here = first ? L.circleMarker(first.center, { radius: 14, weight: 3, fill: false, interactive: false, className: 'atlas-here' }) : null;

  function popup(p) {
    const div = el('div', { class: 'atlas-pop' }, el('a', { href: `/${p[2]}/` }, p[3]));
    if (p[6]) div.append(' ', el('span', { lang: 'ar', dir: 'rtl' }, p[6]));
    div.append(el('span', { class: 'meta' }, S[`g.${p[4]}`]));
    return div;
  }

  async function draw() {
    const zoom = map.getZoom();
    const view = map.getBounds().pad(0.05);
    // Three steps of detail: the best-known points are loaded already; the records of importance 2 come with
    // the file of their reach; the others come with the files of the small cells in view.
    const wanted = [];
    if (zoom >= NEAR) {
      for (const f of index.files) {
        if (!loaded.has(f.file) && f.box[0] <= view.getEast() && f.box[2] >= view.getWest() && f.box[1] <= view.getNorth() && f.box[3] >= view.getSouth()) wanted.push(f.file);
      }
    }
    if (zoom >= CLOSE) {
      const c = index.cell;
      for (let i = Math.floor(view.getSouth() / c); i <= Math.floor(view.getNorth() / c); i++) {
        for (let j = Math.floor(view.getWest() / c); j <= Math.floor(view.getEast() / c); j++) {
          const key = `${i}_${j}`;
          if (cells.has(key) && !loaded.has(key)) wanted.push(key);
        }
      }
    }
    if (wanted.length) {
      for (const k of wanted) loaded.add(k);
      const lists = await Promise.all(wanted.map((k) => fetch(k.startsWith('/') ? k : `/atlas/c/${k}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => [])));
      lists.forEach(add);
    }
    const most = zoom >= CLOSE ? 3 : zoom >= NEAR ? 2 : 1;
    const seen = [];
    for (const p of points.values()) {
      if (p[5] > most || !groups.has(p[4]) || !view.contains([p[0], p[1]])) continue;
      seen.push(p);
    }
    seen.sort((a, b) => a[5] - b[5] || (a[3] < b[3] ? -1 : 1));
    const drawn = seen.slice(0, MOST);
    marks.clearLayers();
    const line = colour('--atlas-line');
    const fills = { s: colour('--atlas-s'), a: colour('--atlas-a'), m: colour('--atlas-m'), n: colour('--atlas-n') };
    // Names on the map: the best-known points in view, not closer to each other than a label is wide.
    const named = [];
    for (const p of drawn) {
      const big = p[5] === 1;
      const m = L.circleMarker([p[0], p[1]], { radius: big ? 6 : p[5] === 2 ? 4.5 : 3.5, color: line, weight: 1, fillColor: fills[p[4]], fillOpacity: 0.95 });
      m.bindPopup(() => popup(p), { maxWidth: 260 });
      if (named.length < LABELS) {
        const at = map.latLngToContainerPoint([p[0], p[1]]);
        if (!named.some((q) => Math.abs(q.x - at.x) < 110 && Math.abs(q.y - at.y) < 26)) {
          named.push(at);
          m.bindTooltip(p[3], { permanent: true, direction: 'right', offset: [7, 0], className: 'atlas-label', interactive: false });
        }
      }
      marks.addLayer(m);
    }
    if (here) marks.addLayer(here);
    // The same places as a list: the way in for a keyboard or a screen reader.
    listEl.replaceChildren(...drawn.slice(0, 40).map((p) => {
      const li = el('li', { class: 'card' }, el('a', { href: `/${p[2]}/` }, p[3]));
      if (p[6]) li.append(' ', el('span', { lang: 'ar', dir: 'rtl' }, p[6]));
      li.append(el('span', { class: 'meta' }, S[`g.${p[4]}`]));
      return li;
    }));
    countEl.textContent = seen.length > drawn.length ? say(S.countMost, drawn.length, seen.length)
      : zoom < CLOSE ? say(S.countZoom, seen.length) : say(S.count, seen.length);
    const c = map.getCenter();
    history.replaceState(null, '', `#${zoom}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}`);
  }

  // The switches of the four groups.
  const tools = document.getElementById('atlas-tools');
  for (const g of ['s', 'a', 'm', 'n']) {
    const input = el('input', { type: 'checkbox', id: `atlas-g-${g}`, checked: true });
    input.addEventListener('change', () => { if (input.checked) groups.add(g); else groups.delete(g); draw(); });
    tools.append(el('label', { for: `atlas-g-${g}`, class: `atlas-g atlas-g-${g}` }, input, el('span', { class: 'dot', 'aria-hidden': 'true' }), ` ${S[`g.${g}s`]}`));
  }

  let timer;
  map.on('moveend zoomend', () => { clearTimeout(timer); timer = setTimeout(draw, 120); });
  window.addEventListener('hashchange', () => { const v = fromHash(); if (v) map.setView(v.center, v.zoom); });
  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  await draw();
  // A sign for the checks and the screenshots: the first view is drawn.
  box.dataset.ready = '1';
}
