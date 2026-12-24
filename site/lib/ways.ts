// The way on from a record that has no neighbour in time and none on the River: 74,630 of 119,158 records, most of them
// objects with no date of their own. Such a page leads to the record before and after it in the list that it stands
// in, and to that list (decision D295): the places of its district or its governorate, or the records of its kind.
import { byImportance, type R, type Store } from './store.ts';

export type ListWay = { prev?: R; next?: R; up: { url: string; label: string } };

type Lists = { of: Map<string, { order: R[]; at: Map<string, number> }>; kinds: Map<string, number> };
const cache = new WeakMap<Store, Lists>();

const listOf = (r: R): string => {
  const holder = r.cls === 'place' ? r.within?.at(-1) : undefined;
  return holder ? `in|${holder}` : `${r.cls}|${r.kind}`;
};

function lists(store: Store): Lists {
  const hit = cache.get(store);
  if (hit) return hit;
  const out: Lists['of'] = new Map();
  const kinds: Lists['kinds'] = new Map();
  for (const [cls, c] of Object.entries(store.schema.classes)) {
    if (!c.page) continue;
    kinds.set(cls, new Set((store.byClass.get(cls) ?? []).map((r) => r.kind)).size);
    for (const r of store.byClass.get(cls) ?? []) {
      const key = listOf(r);
      const l = out.get(key);
      if (l) l.order.push(r); else out.set(key, { order: [r], at: new Map() });
    }
  }
  for (const l of out.values()) {
    // As the list itself shows them.
    l.order.sort(byImportance);
    l.order.forEach((r, i) => l.at.set(r.id, i));
  }
  const lists = { of: out, kinds };
  cache.set(store, lists);
  return lists;
}

/** The neighbours of a record in its list, and the list. `index` is the address of the list of all records of the class. */
export function listWay(store: Store, r: R, index: string): ListWay {
  const { of, kinds } = lists(store);
  const l = of.get(listOf(r))!;
  const i = l.at.get(r.id) ?? 0;
  const holder = r.cls === 'place' && r.within?.length ? store.byId.get(r.within.at(-1)!) : undefined;
  const cls = store.schema.classes[r.cls]!;
  const kind = (kinds.get(r.cls) ?? 0) > 1;
  const plural = kind ? store.schema.kinds[r.cls]?.[r.kind]?.[1] ?? cls.plural : cls.plural;
  return {
    ...(i > 0 ? { prev: l.order[i - 1] } : {}), ...(i < l.order.length - 1 ? { next: l.order[i + 1] } : {}),
    up: holder ? { url: holder.url, label: holder.label } : { url: kind ? `${index}kind/${r.kind}/` : index, label: plural.charAt(0).toUpperCase() + plural.slice(1) },
  };
}
