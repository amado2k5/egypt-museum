// The list of the pictures of Wikimedia Commons that a person looked at: schema/media-review/commons.json.
// Words do not find every depiction of a prophet and do not say whether a picture is of Egypt, so every picture
// is looked at before the museum shows it, and the list holds what the look found:
//   looked  a set, how many of its pictures were looked at, how, and on which day;
//   flag    a flag that the words did not give (`prophet-depiction`, `human-remains`);
//   clear   a flag that the words gave wrongly;
//   drop    a picture that the museum leaves out (not of Egypt, not usable, not needed).
// Pure functions: the caller reads the file. This small reader serves the Commons tool until the shared reader of
// `schema/media-review/` is in this branch; then that one takes its place.

export const LOOK_FLAGS = ['human-remains', 'prophet-depiction'];

export type Review = {
  about?: string;
  looked: { set: string; pictures: number; how: string; at: string }[];
  flag: { id: string; flag: string; why: string }[];
  clear: { id: string; flag: string; why: string }[];
  drop: { id: string; why: string }[];
};

export type Look = { drop?: string; add: string[]; remove: string[] };

const ID = /^media\/commons-\d+$/;

/** The problems of the list itself: its shape, an entry twice, a flag both given and cleared. */
export function reviewProblems(r: unknown): string[] {
  const out: string[] = [];
  const o = r as Partial<Review> | null;
  if (!o || typeof o !== 'object') return ['the list is not an object'];
  for (const k of ['looked', 'flag', 'clear', 'drop'] as const) if (!Array.isArray(o[k])) out.push(`"${k}" is not a list`);
  if (out.length) return out;
  const sets = new Set<string>();
  for (const l of o.looked!) {
    if (!l || typeof l.set !== 'string' || !l.set) { out.push('looked: an entry names no set'); continue; }
    if (sets.has(l.set)) out.push(`looked: the set "${l.set}" is there twice`);
    sets.add(l.set);
    if (!Number.isInteger(l.pictures) || l.pictures < 0) out.push(`looked: "${l.set}" does not say how many pictures`);
    if (typeof l.how !== 'string' || !l.how.trim()) out.push(`looked: "${l.set}" does not say how the pictures were looked at`);
    if (typeof l.at !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.at)) out.push(`looked: "${l.set}" has no day (YYYY-MM-DD)`);
  }
  const given = new Set<string>();
  for (const k of ['flag', 'clear'] as const) {
    const seen = new Set<string>();
    for (const e of o[k]!) {
      if (!e || typeof e.id !== 'string' || !ID.test(e.id)) { out.push(`${k}: "${String(e?.id)}" is not the id of a Commons picture`); continue; }
      if (!LOOK_FLAGS.includes(e.flag)) out.push(`${k}: ${e.id} names the flag "${String(e.flag)}"; a look gives or clears only ${LOOK_FLAGS.join(' and ')}`);
      if (typeof e.why !== 'string' || !e.why.trim()) out.push(`${k}: ${e.id} does not say why`);
      const key = `${e.id} ${e.flag}`;
      if (seen.has(key)) out.push(`${k}: ${e.id} is there twice for "${e.flag}"`);
      seen.add(key);
      if (k === 'flag') given.add(key);
      else if (given.has(key)) out.push(`${e.id}: the flag "${e.flag}" is both given and cleared`);
    }
  }
  const dropped = new Set<string>();
  for (const e of o.drop!) {
    if (!e || typeof e.id !== 'string' || !ID.test(e.id)) { out.push(`drop: "${String(e?.id)}" is not the id of a Commons picture`); continue; }
    if (typeof e.why !== 'string' || !e.why.trim()) out.push(`drop: ${e.id} does not say why`);
    if (dropped.has(e.id)) out.push(`drop: ${e.id} is there twice`);
    dropped.add(e.id);
  }
  return out;
}

/** What the look decided about one picture, by its id; and how many pictures of a set were looked at. */
export function indexReview(r: Review): { of(id: string): Look | undefined; looked(set: string): number | undefined; ids(): Set<string> } {
  const by = new Map<string, Look>();
  const at = (id: string): Look => {
    let l = by.get(id);
    if (!l) by.set(id, l = { add: [], remove: [] });
    return l;
  };
  for (const e of r.flag) at(e.id).add.push(e.flag);
  for (const e of r.clear) at(e.id).remove.push(e.flag);
  for (const e of r.drop) at(e.id).drop = e.why;
  const looked = new Map(r.looked.map((l) => [l.set, l.pictures]));
  return { of: (id) => by.get(id), looked: (set) => looked.get(set), ids: () => new Set(by.keys()) };
}

/**
 * A set enters the museum only when the list says that every one of its pictures was looked at. `candidates` is,
 * for each set, the number of pictures that the licence allows: exactly that many must have been looked at. A
 * different number means that the harvest or a rule changed after the look, and the look must be made again.
 */
export function lookedProblems(r: Review, candidates: Record<string, number>): string[] {
  const idx = indexReview(r);
  const out: string[] = [];
  for (const [set, n] of Object.entries(candidates)) {
    const looked = idx.looked(set);
    if (looked === undefined) out.push(`the set "${set}" has ${n} pictures and the list does not say that anyone looked at them`);
    else if (looked !== n) out.push(`the set "${set}" has ${n} pictures and the list says that ${looked} were looked at`);
  }
  return out;
}
