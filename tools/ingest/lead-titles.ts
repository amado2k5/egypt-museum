// Lists the lead pictures to harvest from Wikimedia Commons: the file of the image statement (P18) of each place,
// monument, person, state, event and work that has no picture yet.
//
//   node tools/ingest/lead-titles.ts          # writes $EGYPT_WORK/pictures/lead-titles.json and prints the counts
//
// The harvester reads the list: `python3 scripts/commons.py --titles <the file> --limit 300`.
//
// The order is the order of need: the most important records first (`imp` 1, then 2; `imp` 3 is left out), and
// within one rank places, monuments, people, states, events, works, each by id. Left out:
//   - a person who is never shown (the flag `no-depiction`), and every file that is the image statement of such a
//     person, for whatever record;
//   - an event or a work whose name is a scene of a prophet;
//   - a record that has a picture already, of its own or from the linker;
//   - a file that the harvest holds already, in any set: its picture comes when that set was looked at.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prophetWords } from './lib/flags.ts';
import { WORK } from './lib/paths.ts';
import { loadTargets, type TargetRec } from './lib/picture-targets.ts';
import { commonsName, readLinks } from './lib/pictures.ts';

/** The classes in the order of the harvest. */
export const LEAD_ORDER = ['place', 'monument', 'person', 'state', 'event', 'work'];
/** The ranks that get a lead picture from the harvest. */
export const LEAD_RANKS = [1, 2];
/** A file that a browser shows as a picture; a film, a sound or a document is no lead picture. */
const RASTER = /\.(?:jpe?g|png|gif|tiff?|webp)$/i;

export type Lead = { title: string; for: string; imp: number };

/**
 * The leads to ask for, in the order of the harvest.
 * `linked` holds the ids of the records that have a picture from the linker; `held` the file names that the
 * harvest holds already, each in the one form of `commonsName`.
 */
export function leadTitles(targets: TargetRec[], linked: Set<string>, held: Set<string>): { leads: Lead[]; stats: Record<string, number> } {
  const stats: Record<string, number> = {};
  const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };
  const never = new Set<string>();
  for (const t of targets) if (t.flags.includes('no-depiction')) for (const f of t.p18) never.add(commonsName(f));
  const order = (t: TargetRec) => LEAD_ORDER.indexOf(t.cls);
  const sorted = targets.filter((t) => order(t) >= 0)
    .sort((a, b) => a.imp - b.imp || order(a) - order(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const leads: Lead[] = [];
  const asked = new Set<string>();
  for (const t of sorted) {
    if (!t.p18.length) continue;
    if (!LEAD_RANKS.includes(t.imp)) { bump('rank 3: not asked for'); continue; }
    if (t.flags.includes('no-depiction')) { bump('a person who is never shown: not asked for'); continue; }
    if ((t.cls === 'event' || t.cls === 'work') && prophetWords({ title: t.label })) { bump('the name is a scene of a prophet: not asked for'); continue; }
    if (t.own || linked.has(t.id)) { bump('has a picture already'); continue; }
    const name = commonsName(t.p18[0]);
    if (never.has(name)) { bump('the file is the image statement of a person who is never shown: not asked for'); continue; }
    if (!RASTER.test(name)) { bump('not a picture file (a film, a sound, a drawing in SVG, a document)'); continue; }
    if (held.has(name)) { bump('the harvest holds the file already, in another set'); continue; }
    bump(`asked for: rank ${t.imp}, ${t.cls}`);
    if (asked.has(name)) { bump('the same file for a second record (asked for once)'); continue; }
    asked.add(name);
    leads.push({ title: `File:${name}`, for: t.id, imp: t.imp });
  }
  return { leads, stats };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // The file names that the harvest holds, from the work files of the sidecars of every set.
  const held = new Set<string>();
  const raw = join(WORK, 'objects', 'raw');
  for (const f of existsSync(raw) ? readdirSync(raw).filter((x) => /^commons-.+\.jsonl$/.test(x)) : []) {
    for (const line of readFileSync(join(raw, f), 'utf8').split('\n')) {
      if (!line) continue;
      const d = (JSON.parse(line) as { d?: { title?: string; asked?: string[] } }).d;
      if (d?.title) held.add(commonsName(d.title));
      for (const a of d?.asked ?? []) held.add(commonsName(a));
    }
  }
  const linked = new Set(readLinks().map((l) => l.id));
  const { leads, stats } = leadTitles(loadTargets(), linked, held);
  mkdirSync(join(WORK, 'pictures'), { recursive: true });
  const out = join(WORK, 'pictures', 'lead-titles.json');
  writeFileSync(out, JSON.stringify(leads, null, 0).replace(/\},\{/g, '},\n{') + '\n');
  console.log(`${leads.length} lead pictures to ask for, written to ${out}`);
  console.log(Object.entries(stats).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
}
