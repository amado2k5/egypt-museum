// The shape of a record. See docs/engineering/04-architecture.md, section 4a.

export type Precision = 'day' | 'month' | 'year' | 'circa' | 'decade' | 'century' | 'millennium';

/** A date. `y` is the year: negative is BCE as historians count it (-30 is 30 BCE). There is no year 0. `s` is an index into the record's `src`, where the date has another source than the record. */
export type DateV = { y: number; m?: number; d?: number; p?: Precision; cal?: string; note?: string; s?: number };

/**
 * One form of a name. `lang` is a BCP 47 tag; `s` is an index into the record's `src`. An older name of a place
 * (`type: "old"`) names the older books that have it (`w`, keys of schema/witnesses.json); `inf` marks one that the
 * author of the source inferred.
 */
export type Name = { t: string; lang: string; type?: string; mdc?: string; w?: string[]; inf?: boolean; s?: number };

/** An edge: predicate, target id, qualifiers. */
export type Rel = [string, string, Record<string, unknown>?];

/** A literal fact that is not an edge. */
export type Fact = { k: string; v: string | number; u?: string; at?: string; s?: number };

/** A source of the record. `id` is a `source/…` record; `loc` says where in it (page, identifier). */
export type Src = { id: string; loc?: string; url?: string; at?: string; note?: string };

export type Rec = {
  id: string;
  kind: string;
  label: string;
  names?: Name[];
  desc?: string;
  start?: DateV;
  end?: DateV;
  geo?: [number, number];
  geop?: 'exact' | 'approx' | 'centroid';
  rel?: Rel[];
  facts?: Fact[];
  ext?: Record<string, string>;
  img?: string[];
  /** Media records only: the stored file. */
  file?: { base: string; w: number[]; ow?: number; oh?: number; fmt: string };
  /** Media records only: licence class, credit line, page of the original. */
  lic?: string;
  credit?: string;
  page?: string;
  src: Src[];
  prov: { by: string; v: number; model?: string };
  own?: string;
  imp?: 1 | 2 | 3;
  flags?: string[];
  aliases?: string[];
  /** Free extra fields that a class needs (for example a district code). */
  x?: Record<string, unknown>;
};

export const CLASSES = [
  'period', 'state', 'person', 'place', 'monument', 'object', 'event', 'work', 'topic', 'deity', 'group', 'sign',
  'holder', 'source', 'story', 'media', 'reach',
] as const;
export type ClassName = (typeof CLASSES)[number];

export function classOf(id: string): ClassName {
  const c = id.slice(0, id.indexOf('/'));
  if (!(CLASSES as readonly string[]).includes(c)) throw new Error(`Unknown class in id "${id}"`);
  return c as ClassName;
}
