// Former ids. An id of the museum is permanent: it is an address on the web. When two records are found to be one
// place, or when a record is left out, its id becomes an alias of another record, and the old address leads there.

/** What a tool remembers of a record of its last run. */
export type OldRecord = {
  /** The external keys, with the first one first: the source that the record was made for. */
  keys: string[];
  /** The former ids that the record held already. */
  aliases: string[];
  /** The id of the unit that the record lay in. */
  within?: string;
};

export type FormerId = { id: string; to: string; how: 'same' | 'unit' };

/**
 * The aliases of the records of a run. `old` has every record of the last run, `now` the ids of this run, and
 * `heir` gives the record that holds a key today, or that stands for its row.
 * - A record that is still there keeps its aliases.
 * - A record that is gone gives its id, and the aliases that it held, to the record of the same place: the one
 *   that `heir` gives for the first of its keys that has one. An alias stays in the class of the record.
 * - A record that is gone for good (a node named "73") gives them to the unit that it lay in, or to the unit of
 *   that unit when it is gone too.
 * An id that leads nowhere is an error: no id is lost.
 */
export function formerIds(old: Map<string, OldRecord>, now: Set<string>, heir: (key: string) => string | undefined): { aliases: Map<string, string[]>; former: FormerId[] } {
  const found = new Map<string, Set<string>>();
  const former: FormerId[] = [];
  const add = (to: string, ids: string[]) => {
    if (!ids.length) return;
    if (!found.has(to)) found.set(to, new Set());
    // An id that a record has again (a rename that was taken back) is no former id of it.
    for (const id of ids) if (id !== to) found.get(to)!.add(id);
  };
  const classOf = (id: string) => id.slice(0, id.indexOf('/') + 1);
  const heirOfRecord = (id: string, r: OldRecord) => r.keys.map(heir).find((x) => x !== undefined && now.has(x) && classOf(x) === classOf(id));
  for (const id of [...old.keys()].sort()) {
    const r = old.get(id)!;
    if (now.has(id)) { add(id, r.aliases); continue; }
    const same = heirOfRecord(id, r);
    let to = same;
    for (let unit = r.within, n = 0; !to && unit && n < 5; n++) {
      const u = old.get(unit);
      to = now.has(unit) ? unit : u && heirOfRecord(unit, u);
      unit = u?.within;
    }
    if (!to) throw new Error(`The id ${id} of the last run has no record now, and nothing says where its address leads.`);
    add(to, [id, ...r.aliases]);
    former.push({ id, to, how: same ? 'same' : 'unit' });
  }
  return { aliases: new Map([...found].map(([id, set]) => [id, [...set].sort()])), former };
}
