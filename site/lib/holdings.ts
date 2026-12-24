// Where the objects are: which holders keep them, and how many objects name one. Every page that speaks of this
// takes its figures from here, so that no page counts a museum that holds no object of the collection, and no page
// says that every object names its holder.
import { h, num, type Raw } from './html.ts';
import { byName, type R, type Store } from './store.ts';

export type Holdings = {
  /** All objects of the collection. */
  objects: number;
  /** Objects that name at least one holder. */
  named: number;
  /** Objects that name a museum, a library, an archive or a collection as their holder. */
  inHolders: number;
  /** How many museums, libraries, archives and collections keep an object. */
  holders: number;
  /** Every keeper of an object with the number of its objects, the largest first; a monastery can be one. */
  keepers: { x: R; n: number }[];
};

export function holdings(store: Store): Holdings {
  const objects = store.byClass.get('object') ?? [];
  const count = new Map<string, number>();
  let named = 0;
  let inHolders = 0;
  for (const o of objects) {
    const by = new Set((o.rel ?? []).filter((e) => e[0] === 'held_by').map((e) => e[1]));
    if (by.size) named++;
    if ([...by].some((id) => id.startsWith('holder/'))) inHolders++;
    for (const id of by) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const keepers = [...count].map(([id, n]) => ({ x: store.byId.get(id)!, n })).filter((k) => k.x).sort((a, b) => b.n - a.n || byName(a.x, b.x));
  return { objects: objects.length, named, inHolders, holders: keepers.filter((k) => k.x.cls === 'holder').length, keepers };
}

/** "77,637 objects, 77,400 of them in 72 museums, libraries and collections". */
export function holdingsLine(store: Store): string {
  const s = holdings(store);
  const of = s.inHolders === s.objects ? '' : `, ${num(s.inHolders)} of them`;
  return `${num(s.objects)} objects${of} in ${num(s.holders)} museums, libraries and collections`;
}

/**
 * Where the objects are, in one paragraph whose figures add up: those in museums, libraries and collections, those in other
 * places (the monastery of Saint Catherine keeps its own), and those whose keeper no source names.
 */
export function keepersLine(store: Store): Raw {
  const s = holdings(store);
  const others = s.keepers.filter((k) => k.x.cls !== 'holder').map((k) => k.x);
  const rest = s.named - s.inHolders;
  const unnamed = s.objects - s.named;
  return h`${num(s.inHolders)} of the ${num(s.objects)} objects are in ${num(s.holders)} museums, libraries and collections.${
    rest ? h` Another ${num(rest)} ${rest === 1 ? 'is' : 'are'} in ${others.length === 1 ? h`<a href="${others[0].url}">${others[0].label}</a>` : 'other places'}.` : ''}${
    unnamed ? h` For ${num(unnamed)} the sources of this museum name no keeper.` : ''}`;
}
