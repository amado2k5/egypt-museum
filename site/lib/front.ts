// The first row of a long list of objects. By name alone, a chapter opened with six bracelets or five coins of
// one value. The row takes the objects of the highest rank, those with a picture first, and one of each name; when
// the names run out, it goes on with the rest. The whole list stays in its own order on its own page.
import type { R } from './store.ts';

/** The name without its date, its number and its size: "Bracelet, 6th–8th century" and "Bracelet" are one name. */
export function nameStem(label: string): string {
  return label.toLowerCase().replace(/^[\d.,/½¼ -]+/, '').replace(/[,(:].*$/, '').replace(/\s+/g, ' ').trim();
}

export function frontRow<T extends Pick<R, 'label' | 'imp'>>(items: readonly T[], n: number, hasPicture: (r: T) => boolean): T[] {
  const ranked = items.map((r, i) => ({ r, i, imp: r.imp ?? 3, pic: hasPicture(r) ? 0 : 1 }))
    .sort((a, b) => a.imp - b.imp || a.pic - b.pic || a.i - b.i);
  const first: T[] = [];
  const later: T[] = [];
  const seen = new Set<string>();
  for (const { r } of ranked) {
    const stem = nameStem(r.label);
    if (seen.has(stem)) later.push(r); else { seen.add(stem); first.push(r); }
  }
  // Objects of the lowest rank with no picture come after the doubles that have one.
  const lone = first.filter((r) => (r.imp ?? 3) < 3 || hasPicture(r));
  const rest = first.filter((r) => !((r.imp ?? 3) < 3 || hasPicture(r)));
  return [...lone, ...later.filter(hasPicture), ...rest, ...later.filter((r) => !hasPicture(r))].slice(0, n);
}
