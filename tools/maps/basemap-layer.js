// A Leaflet layer for the museum's basemap archives (PMTiles, 512 px WebP tiles).
//
// Two things differ from the stock PMTiles raster layer:
// 1. Zooms 11 and 12 exist only where the land is cultivated or built. Where a tile of those zooms is
//    absent, this layer draws the part of the nearest lower tile that covers the same ground.
// 2. A tile holds 512 px. On a dense screen the layer shows it on 256 CSS px (sharp). On other screens it
//    shows it on 512 CSS px, one map zoom higher, which needs a quarter of the requests.
//
// This file is the reference for the atlas of the site. It has no dependency of its own: the caller passes
// Leaflet and the PMTiles library.

export const TILE_PIXELS = 512;
const MIME = { 2: 'image/png', 3: 'image/jpeg', 4: 'image/webp', 5: 'image/avif' };

/** Which tile to ask for when tile z/x/y is wanted and `up` levels are skipped, and which part of it to draw. */
export function ancestor(z, x, y, up) {
  const n = 2 ** up;
  const size = TILE_PIXELS / n;
  return {
    z: z - up,
    x: Math.floor(x / n),
    y: Math.floor(y / n),
    left: (x % n) * size,
    top: (y % n) * size,
    size,
  };
}

/** The zooms of the archive to try for a wanted zoom, nearest first. Below `fullZoom` every tile exists. */
export function zoomsToTry(z, fullZoom) {
  const out = [];
  for (let up = 0; z - up >= Math.min(z, fullZoom); up++) out.push(up);
  return out;
}

/**
 * @param L the Leaflet namespace
 * @param pmtiles the PMTiles library (its `PMTiles` class is used)
 * @param url the address of the archive
 * @param options sharp (boolean, default: the screen is dense), fullZoom (default 10), minZoom (default 4),
 *   maxZoom of the archive (default 12), and any option of L.GridLayer
 */
export function basemapLayer(L, pmtiles, url, options = {}) {
  const { sharp = window.devicePixelRatio > 1.5, fullZoom = 10, minZoom = 4, maxZoom = 12, ...gridOptions } = options;
  const archive = new pmtiles.PMTiles(url);
  const offset = sharp ? 0 : -1; // archive zoom = map zoom + offset
  let mime = 'image/webp';
  const header = archive.getHeader().then((h) => {
    mime = MIME[h.tileType] ?? mime;
    return h;
  });

  async function find(z, x, y, signal) {
    await header;
    for (const up of zoomsToTry(z, fullZoom)) {
      const part = ancestor(z, x, y, up);
      const found = await archive.getZxy(part.z, part.x, part.y, signal);
      if (found) return { data: found.data, part };
    }
    return null;
  }

  const Layer = L.GridLayer.extend({
    createTile(coords, done) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = TILE_PIXELS;
      canvas.setAttribute('aria-hidden', 'true'); // a tile is a picture without meaning of its own
      const controller = new AbortController();
      canvas.cancelLoad = () => controller.abort();
      find(coords.z + offset, coords.x, coords.y, controller.signal)
        .then(async (found) => {
          if (found) {
            const bitmap = await createImageBitmap(new Blob([found.data], { type: mime }));
            const context = canvas.getContext('2d');
            context.imageSmoothingQuality = 'high';
            const { left, top, size } = found.part;
            context.drawImage(bitmap, left, top, size, size, 0, 0, TILE_PIXELS, TILE_PIXELS);
            if (bitmap.close) bitmap.close();
          }
          done(undefined, canvas);
        })
        .catch((error) => {
          if (error.name !== 'AbortError') done(error, canvas);
        });
      return canvas;
    },
  });

  const layer = new Layer({
    tileSize: sharp ? TILE_PIXELS / 2 : TILE_PIXELS,
    minZoom: minZoom - offset,
    maxNativeZoom: maxZoom - offset,
    maxZoom: maxZoom - offset + 1,
    ...gridOptions,
  });
  layer.on('tileunload', (event) => event.tile.cancelLoad && event.tile.cancelLoad());
  layer.archive = archive;
  return layer;
}
