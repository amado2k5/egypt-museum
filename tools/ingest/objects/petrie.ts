// Twenty stone vessels of the Petrie Museum in London, with a 3D model of each.
//   node tools/ingest/objects/run.ts petrie
//
// Source: Zenodo record 24487860, "Petrie-0525", by ScanCivilization, CC BY 4.0. Each package has a catalogue
// record (object.json) and the scans. tools/media/models.py makes the small model and writes the catalogue record
// and the numbers of the model to $EGYPT_WORK/media-work/petrie/<accession>.json. This tool reads only those files.
//
// The museum states what the deposit states, and nothing more:
//   the period in the words of the deposit, with its doubt ("Possibly Naqada II", "research attribution");
//   no years, because the deposit gives none;
//   the site and the tomb where the deposit names them, and no place for the ten vessels that have none.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, WORK } from '../lib/paths.ts';
import type { Rec } from '../lib/types.ts';
import { ObjectRun, type ObjIn } from './lib.ts';

const SOURCE = 'source/petrie-vessel-scans';
const DEPOSIT = 'https://zenodo.org/records/24487860';
/** The widths of the still pictures that tools/media/av.ts makes of each 1920 by 1440 picture. */
const STILL = { w: [400, 960, 1920], ow: 1920, oh: 1440, fmt: 'avif' };
const MAKER = 'Publication copy of one whole raw capture.';

type Dimension = { label: string; value: number; unit: string; qualifier?: string };
export type Catalogue = {
  accession: string; catalogue_identifier: string; record_url?: string | null; material: string; period?: string; site?: string;
  tomb?: string; dimensions?: Dimension[]; dimensions_label?: string; references?: { title: string; url: string }[];
};
export type ModelNote = {
  accession: string; capture: string; member: string; method: string; original_triangles: number; triangles: number;
  p95_mm: number; max_mm: number; bytes: number; catalogue: Catalogue;
};

/** "Height 8 cm; diameter 6.8 cm". Two values with one label stay two values: the deposit does not choose. */
export function dimensionText(c: Catalogue): string | undefined {
  const parts = (c.dimensions ?? []).map((d) => `${d.label.toLowerCase()}${d.qualifier ? ` ${d.qualifier}` : ''} ${d.value} ${d.unit}`);
  if (!parts.length) return undefined;
  const text = parts.join('; ');
  return `${text[0].toUpperCase()}${text.slice(1)}${c.dimensions_label ? ` (${c.dimensions_label.toLowerCase().replace(/ \(approx\.\)/, ', approximate')})` : ''}`;
}

/** The doubt of the deposit about the period, in its own word. */
export function periodDoubt(period: string | undefined): string | undefined {
  if (!period) return undefined;
  if (/^possibly\b/i.test(period)) return 'possibly';
  if (/research attribution/i.test(period)) return 'research attribution';
  return undefined;
}

/** "Naqada, Cemetery T" and tomb "T16" as a find-place: the site, then the cemetery and the tomb. */
export function vesselSpot(c: Catalogue): ObjIn['spot'] {
  if (!c.site) return undefined;
  const [site, ...rest] = c.site.split(',').map((s) => s.trim());
  const locale = [...rest, c.tomb ? `tomb ${c.tomb}` : ''].filter(Boolean).join(', ');
  return { type: 'From', country: 'Egypt', site, ...(locale ? { locale } : {}) };
}

/** "Stone vessel of basalt, possibly Naqada II, from Naqada, Cemetery T, tomb T16." */
export function vesselText(c: Catalogue): string {
  const from = [c.site, c.tomb ? `tomb ${c.tomb}` : ''].filter(Boolean).join(', ');
  return [`Stone vessel of ${c.material.toLowerCase()}`, (c.period ?? '').replace(/^Possibly\b/, 'possibly'), from ? `from ${from}` : '']
    .filter(Boolean).join(', ') + '.';
}

/** The media record of a model: its still, its file, and the numbers that say how close the copy is. */
export function modelRecord(n: ModelNote, seen: string): (object: string) => Rec {
  const c = n.catalogue;
  const key = c.accession.toLowerCase();
  const repaired = !n.method.startsWith(MAKER);
  return (object) => ({
    id: `media/petrie-${key}`, kind: 'model', label: `${c.material} vessel ${c.accession}, 3D scan`,
    desc: seen,
    rel: [['depicts', object, { s: 0 }]],
    facts: [
      { k: 'licence', v: 'CC BY 4.0', s: 0 },
      { k: 'capture', v: n.capture, s: 0 },
      { k: 'method', v: n.method, s: 0 },
      { k: 'triangles of the scan', v: n.original_triangles, s: 0 },
    ],
    file: { base: `petrie/${key}`, ...STILL },
    play: { key: `petrie/${key}.glb`, n: n.bytes },
    lic: 'cc-by', credit: 'ScanCivilization (scan); Petrie Museum of Egyptian and Sudanese Archaeology, UCL (vessel)', page: DEPOSIT,
    x: {
      licence_url: 'https://creativecommons.org/licenses/by/4.0/',
      // What the museum did: numbers of tools/media/models.py, not of the deposit.
      triangles: n.triangles, p95_mm: n.p95_mm, max_mm: n.max_mm, ...(repaired ? { repaired: true } : {}),
    },
    src: [{ id: SOURCE, loc: `${c.accession}, ${n.member}`, url: DEPOSIT, at: '2026-12' }],
    prov: { by: 'ingest/objects-petrie', v: 1 },
  });
}

export function mapVessel(n: ModelNote, seen: string): ObjIn {
  const c = n.catalogue;
  const doubt = periodDoubt(c.period);
  return {
    sid: c.accession, url: DEPOSIT, name: 'Vessel', title: `${c.material} vessel ${c.accession}`, medium: c.material,
    period: c.period, ...(doubt ? { periodCert: doubt } : {}), dimensions: dimensionText(c), accession: c.accession,
    descText: vesselText(c), spot: vesselSpot(c), ownMedia: [modelRecord(n, seen)],
    moreFacts: [
      ...(c.site ? [{ k: 'site', v: c.site }] : []),
      ...(c.tomb ? [{ k: 'tomb', v: c.tomb }] : []),
      { k: 'catalogue identifier', v: c.catalogue_identifier },
    ],
    x: {
      ...(c.record_url ? { record_url: c.record_url } : {}),
      ...(c.references?.length ? { refs: c.references.map((r) => [r.title, r.url]) } : {}),
    },
  };
}

export function readNotes(dir = join(WORK, 'media-work', 'petrie')): ModelNote[] {
  return readdirSync(dir).filter((f) => /^uc\d+[a-z]?\.json$/.test(f)).sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as ModelNote);
}

function main(): void {
  // One sentence for each still, written from the still: it is the text that stands for the picture.
  const seen = (JSON.parse(readFileSync(join(ROOT, 'schema', 'film-sound-shapes.json'), 'utf8')) as { vessels: Record<string, string> }).vessels;
  const run = new ObjectRun({
    key: 'petrie', source: SOURCE, holder: 'holder/petrie-museum', by: 'ingest/objects-petrie',
    creditName: 'Petrie Museum of Egyptian and Sudanese Archaeology, UCL', at: '2026-12',
  });
  for (const n of readNotes()) {
    if (!n.catalogue) throw new Error(`${n.accession}: no catalogue record in the work file; run tools/media/models.py again`);
    if (!seen[n.accession]) throw new Error(`${n.accession}: schema/film-sound-shapes.json has no description of the still`);
    run.add(mapVessel(n, seen[n.accession]));
  }
  run.finish();
}

if (import.meta.main) main();
