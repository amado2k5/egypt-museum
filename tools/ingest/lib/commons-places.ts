// Where a picture of Wikimedia Commons was made, by the words of its title and its categories.
// The word lists are data: schema/commons-places.json. Pure functions: the caller reads the file.

export type Places = { egypt: string[]; elsewhere: string[] };
export type PlaceClass = 'egypt' | 'elsewhere' | 'both' | 'neither';

/** One pattern for a list of words: whole words, any capitals, `*` at the end for further letters, a space also a hyphen. */
export function wordPattern(words: string[]): RegExp {
  const one = (w: string): string => {
    const open = w.endsWith('*');
    const body = (open ? w.slice(0, -1) : w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s-]+');
    return open ? `${body}\\p{L}*` : body;
  };
  // The longest word first, so that "medinet habu" is found before a shorter word that begins like it.
  const all = [...words].sort((a, b) => b.length - a.length).map(one).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${all})(?![\\p{L}\\p{N}])`, 'iu');
}

/** The problems of the word lists themselves. */
export function placesProblems(p: unknown): string[] {
  const out: string[] = [];
  const o = p as Partial<Places> | null;
  for (const k of ['egypt', 'elsewhere'] as const) {
    const list = o?.[k];
    if (!Array.isArray(list) || !list.length) { out.push(`"${k}" is not a list of words`); continue; }
    const seen = new Set<string>();
    for (const w of list) {
      if (typeof w !== 'string' || !w.trim() || w !== w.trim().toLowerCase()) out.push(`"${k}": "${String(w)}" is not a word in small letters`);
      else if (w.replace(/\*$/, '').length < 3) out.push(`"${k}": "${w}" is shorter than three letters`);
      else if (seen.has(w)) out.push(`"${k}": "${w}" is there twice`);
      seen.add(w);
    }
  }
  if (Array.isArray(o?.egypt) && Array.isArray(o?.elsewhere)) {
    for (const w of o.elsewhere) if (o.egypt.includes(w)) out.push(`"${w}" is in both lists`);
  }
  return out;
}

/** A reader of place words: give it the title and the categories of a picture. */
export function placeReader(p: Places): (texts: string[]) => { cls: PlaceClass; egypt?: string; elsewhere?: string } {
  const egypt = wordPattern(p.egypt);
  const elsewhere = wordPattern(p.elsewhere);
  return (texts) => {
    const t = texts.join(' | ');
    const e = egypt.exec(t)?.[0];
    const o = elsewhere.exec(t)?.[0];
    return { cls: e && o ? 'both' : e ? 'egypt' : o ? 'elsewhere' : 'neither', ...(e ? { egypt: e } : {}), ...(o ? { elsewhere: o } : {}) };
  };
}
