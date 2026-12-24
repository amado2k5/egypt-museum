// The id registry. It gives every entity one permanent id and never gives the same id twice.
// It is rebuilt from the records in `data/`, so a re-run of an ingest tool reuses the ids it gave before.
import { formerIdsOfFixes } from './fixes.ts';
import { allRecords } from './jsonl.ts';
import { isSlug } from './slug.ts';
import type { Rec } from './types.ts';

export class Registry {
  /** External key ("wikidata:Q79", "met:546454") to record id. */
  private byKey = new Map<string, string>();
  /** Lower-cased ids that are taken. */
  private taken = new Set<string>();

  static load(skipSource?: (rec: Rec) => boolean): Registry {
    const r = new Registry();
    // An id that a join took away is taken for good, and what the old record of it held belongs to its heir.
    const former = formerIdsOfFixes();
    for (const id of former.keys()) r.claim(id);
    for (const rec of allRecords()) {
      if (skipSource?.(rec)) continue;
      r.claim(former.get(rec.id) ?? rec.id, Registry.keysOf(rec));
      // A former id leads to this record: no other record may take it.
      for (const a of rec.aliases ?? []) r.claim(a);
    }
    return r;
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
   * Returns the id for an entity. If one of its keys is known, the same id comes back. Otherwise the first free
   * candidate slug is taken; when all are taken a number is added to the first one.
   */
  mint(cls: string, candidates: string[], keys: string[]): string {
    const known = this.lookup(keys);
    if (known && known.startsWith(cls + '/')) {
      this.claim(known, keys);
      return known;
    }
    const slugs = candidates.filter((s) => s && isSlug(s));
    if (slugs.length === 0) throw new Error(`No usable slug for ${cls} with keys ${keys.join(', ')}`);
    for (const s of slugs) {
      const id = `${cls}/${s}`;
      if (!this.has(id)) { this.claim(id, keys); return id; }
    }
    for (let n = 2; ; n++) {
      const id = `${cls}/${slugs[0]}-${n}`;
      if (!this.has(id)) { this.claim(id, keys); return id; }
    }
  }
}
