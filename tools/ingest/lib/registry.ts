// The id registry. It gives every entity one permanent id and never gives the same id twice.
// It is rebuilt from the records in `data/`, so a re-run of an ingest tool reuses the ids it gave before.
//
// A tool leaves its own records out when it loads the registry, because it is about to write them again. With
// `remember` the registry still knows which id each of them had: the entity gets the same id again, and no other
// entity gets it, even when the first one is gone. An id in `aliases` is taken for good as well: it is an old
// address of the record that carries it. So is an id that a join took away (schema/record-fixes.json, `former`).
import { formerIdsOfFixes } from './fixes.ts';
import { allRecords } from './jsonl.ts';
import { isSlug } from './slug.ts';
import type { Rec } from './types.ts';

export class Registry {
  /** External key ("wikidata:Q79", "met:546454") to record id. */
  private byKey = new Map<string, string>();
  /** Lower-cased ids that are taken. */
  private taken = new Set<string>();
  /** External key to the id that the calling tool gave to it in the run before. */
  private former = new Map<string, string>();
  /** Lower-cased ids that the calling tool gave in the run before. They wait for their own entity. */
  private reserved = new Set<string>();
  /** The former ids of each record of the calling tool. */
  private oldNames = new Map<string, string[]>();
  /** Lower-cased ids that a record carries as an alias. */
  private aliasIds = new Set<string>();

  static load(skipSource?: (rec: Rec) => boolean, opts: { remember?: boolean } = {}): Registry {
    return Registry.fromRecords(allRecords(), skipSource, opts);
  }

  static fromRecords(recs: Iterable<Rec>, skipSource?: (rec: Rec) => boolean, opts: { remember?: boolean } = {}): Registry {
    const r = new Registry();
    // An id that a join took away is taken for good, and what the old record of it held belongs to its heir.
    const former = formerIdsOfFixes();
    for (const id of former.keys()) r.claim(id);
    const heirs: [string, string[]][] = [];
    for (const rec of recs) {
      const own = skipSource?.(rec) ?? false;
      if (own && !opts.remember) continue;
      const heir = former.get(rec.id);
      // The heir can be a record of the calling tool ("monument/saqqara" of another tool leads to "place/saqqara"): then the
      // tool gives that id again, and it must not find it taken.
      if (heir !== undefined && !own) heirs.push([heir, Registry.keysOf(rec)]);
      else if (!own) r.claim(rec.id, Registry.keysOf(rec));
      else if (heir === undefined) r.remember(rec);
      // A former id leads to this record: no other record may take it.
      for (const a of rec.aliases ?? []) { r.taken.add(a.toLowerCase()); r.aliasIds.add(a.toLowerCase()); }
    }
    for (const [id, keys] of heirs) if (!r.reserved.has(id.toLowerCase())) r.claim(id, keys);
    return r;
  }

  private remember(rec: Rec): void {
    this.reserved.add(rec.id.toLowerCase());
    for (const k of Registry.keysOf(rec)) if (!this.former.has(k)) this.former.set(k, rec.id);
    this.oldNames.set(rec.id, [...(rec.aliases ?? [])]);
  }

  /** The id that the calling tool gave to an external key in the run before. */
  formerId(key: string): string | undefined {
    return this.former.get(key);
  }

  /** True when a record carries the id as an alias. */
  isAlias(id: string): boolean {
    return this.aliasIds.has(id.toLowerCase());
  }

  /** The former ids of a record of the calling tool, as the run before wrote them. */
  aliasesOf(id: string): string[] {
    return this.oldNames.get(id) ?? [];
  }

  /**
   * The ids that the calling tool gave in the run before and that nothing carries now: they are not among the ids
   * that it has written, and no record has them as an alias.
   */
  lost(written: Set<string>): string[] {
    return [...this.oldNames.keys()].filter((id) => !written.has(id) && !this.aliasIds.has(id.toLowerCase())).sort();
  }

  static keysOf(rec: Rec): string[] {
    return Object.entries(rec.ext ?? {}).map(([k, v]) => `${k}:${v}`);
  }

  has(id: string): boolean {
    return this.taken.has(id.toLowerCase());
  }

  /** The id that already belongs to one of these external keys, if any. */
  lookup(keys: string[]): string | undefined {
    for (const k of keys) {
      const id = this.byKey.get(k);
      if (id) return id;
    }
    return undefined;
  }

  /** Records that an id is in use and ties the external keys to it. */
  claim(id: string, keys: string[] = []): void {
    this.taken.add(id.toLowerCase());
    for (const k of keys) if (!this.byKey.has(k)) this.byKey.set(k, id);
  }

  /**
   * Returns the id for an entity. If one of its keys is known, the same id comes back, and so does the id that
   * the calling tool gave to it in the run before. Otherwise the first free candidate slug is taken; when all are
   * taken a number is added to the first one. A slug that belonged to another entity in the run before is not free.
   */
  mint(cls: string, candidates: string[], keys: string[]): string {
    const known = this.lookup(keys);
    if (known && known.startsWith(cls + '/')) {
      this.claim(known, keys);
      return known;
    }
    const before = keys.map((k) => this.former.get(k)).find((id) => id?.startsWith(cls + '/') && !this.has(id));
    if (before) { this.claim(before, keys); return before; }
    const slugs = candidates.filter((s) => s && isSlug(s));
    if (slugs.length === 0) throw new Error(`No usable slug for ${cls} with keys ${keys.join(', ')}`);
    const free = (id: string) => !this.has(id) && !this.reserved.has(id.toLowerCase());
    for (const s of slugs) {
      const id = `${cls}/${s}`;
      if (free(id)) { this.claim(id, keys); return id; }
    }
    for (let n = 2; ; n++) {
      const id = `${cls}/${slugs[0]}-${n}`;
      if (free(id)) { this.claim(id, keys); return id; }
    }
  }
}
