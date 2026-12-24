// The basemap test page. It shows one archive with Leaflet and the layer of basemap-layer.js.
//
// Address parameters: style (black-land or papyrus), lat, lon, z (map zoom), sharp (1: a tile on 256 CSS px,
// 0: on 512 CSS px; default by the screen), file (another archive name in /tiles/), demo (0 hides the sample
// markers and labels).
import { basemapLayer } from './basemap-layer.js';

const L = window.L;
const query = new URLSearchParams(location.search);
const style = query.get('style') === 'papyrus' ? 'papyrus' : 'black-land';
const sharp = query.has('sharp') ? query.get('sharp') === '1' : undefined;
const file = query.get('file') ?? `${style}.pmtiles`;
document.body.dataset.theme = style;

// Sample places for the test of readability only (positions to two decimals).
const SAMPLE_PLACES = [
  ['Alexandria', 31.2, 29.92], ['Cairo', 30.04, 31.24], ['Giza', 30.01, 31.21], ['Tanta', 30.79, 31.0],
  ['Port Said', 31.26, 32.3], ['Suez', 29.97, 32.55], ['Faiyum', 29.31, 30.84], ['Minya', 28.1, 30.75],
  ['Asyut', 27.18, 31.18], ['Sohag', 26.56, 31.69], ['Qena', 26.16, 32.72], ['Luxor', 25.69, 32.64],
  ['Edfu', 24.98, 32.87], ['Aswan', 24.09, 32.9], ['Abu Simbel', 22.34, 31.63], ['Siwa', 29.2, 25.52],
  ['Kharga', 25.44, 30.55], ['Hurghada', 27.26, 33.81], ['Saint Catherine', 28.56, 33.95],
];

const map = L.map('map', {
  center: [Number(query.get('lat') ?? 26.8), Number(query.get('lon') ?? 30.8)],
  zoom: Number(query.get('z') ?? 6),
  zoomSnap: 1,
  fadeAnimation: false,
});
const layer = basemapLayer(L, window.pmtiles, `/tiles/${file}`, { sharp });
layer.addTo(map);
map.setMinZoom(layer.options.minZoom);
// The archive says where the map is (its frame) and how to credit it.
layer.archive.getHeader().then((header) => {
  map.setMaxBounds([[header.minLat, header.minLon], [header.maxLat, header.maxLon]]);
});
layer.archive.getMetadata().then((metadata) => {
  if (metadata && metadata.attribution) map.attributionControl.addAttribution(metadata.attribution);
});

if (query.get('demo') !== '0') {
  const colour = getComputedStyle(document.body).getPropertyValue('--marker').trim();
  for (const [name, lat, lon] of SAMPLE_PLACES) {
    L.circleMarker([lat, lon], { radius: 5, color: colour, weight: 2, fillColor: colour, fillOpacity: 0.85 })
      .bindTooltip(name, { permanent: true, direction: 'right', offset: [8, 0], className: 'demo-label' })
      .addTo(map);
  }
}

const readout = document.getElementById('readout');
function report() {
  const c = map.getCenter();
  readout.textContent = `${style} · map zoom ${map.getZoom()} · ${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}`;
}
map.on('moveend zoomend', report);
report();

// The screenshot script waits for this flag: every tile in view is drawn.
window.mapIdle = false;
layer.on('loading', () => { window.mapIdle = false; });
layer.on('load', () => { window.mapIdle = true; });
window.tileErrors = 0;
layer.on('tileerror', () => { window.tileErrors += 1; });
