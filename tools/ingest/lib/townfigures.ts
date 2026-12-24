// The population and the area of a town, and not of the district that bears its name.
//
// Wikidata often gives the town of Samannud the inhabitants of the whole markaz of Samannud: 410,388 in 2020, where the
// census of 2006 counted 57,177 in the town. No town of Egypt grew seven times in fourteen years. Two other figures show
// it: an older figure of the same entity, and the figure of GeoNames for the town.
import type { Fact } from './types.ts';

export type Count = { n: number; y: number };

/** A town of this size or more does not grow so many times in 25 years. */
const OLD_ENOUGH = 20_000;
const TIMES_OLDER = 3.5;
const TIMES_GEONAMES = 2.2;
/** No town inside a markaz covers so much land: its district does. */
const WIDEST_TOWN_KM2 = 100;

/** True when the count is of more than the town. */
function countsMore(c: Count, all: Count[], geonames: number | undefined): boolean {
  if (geonames && c.n > TIMES_GEONAMES * geonames) return true;
  return all.some((o) => o.y < c.y && c.y - o.y <= 25 && o.n >= OLD_ENOUGH && c.n > TIMES_OLDER * o.n);
}

/**
 * The facts of a place with the figures that are its own. `counts` are all dated figures of the source, `geonames` the
 * figure of GeoNames for the same place, and `ofMarkaz` says that the place gives its name to the markaz that it lies in.
 * `say` gets a line for each figure that is left out.
 */
export function ownFigures(facts: Fact[], kind: string, counts: Count[], geonames: number | undefined, ofMarkaz: boolean, say: (why: string) => void): Fact[] {
  const out: Fact[] = [];
  for (const f of facts) {
    if (f.k === 'population' && kind === 'ancient-city') { say(`the population of today on an ancient city: ${f.v}`); continue; }
    if (f.k === 'population' && geonames && Number(f.v) < geonames / 10) { say(`a population of ${f.v}, where GeoNames has ${geonames}`); continue; }
    if (f.k === 'population' && ofMarkaz && countsMore({ n: Number(f.v), y: Number(f.at) }, counts, geonames)) {
      const own = counts.filter((c) => c.y !== Number(f.at) && !countsMore(c, counts, geonames)).sort((a, b) => b.y - a.y)[0];
      say(`a population of ${f.v} (${f.at}) that is the district's; ${own ? `${own.n} (${own.y}) stands` : 'none stands'}`);
      if (own) out.push({ ...f, v: own.n, at: String(own.y) });
      continue;
    }
    if (f.k === 'area' && ofMarkaz && f.u === 'km²' && Number(f.v) > WIDEST_TOWN_KM2) { say(`an area of ${f.v} km² that is the district's`); continue; }
    out.push(f);
  }
  return out;
}
