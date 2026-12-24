// Records from the harvest of labels (schema/label-records.json).
//
// The stored copy of Wikidata holds the entities of the harvest in full. Of every other entity that one of them
// names, the harvest kept the label, the Arabic label, the description and the types. A subject that the story of
// Egypt needs and that is known only so is a record with these words, and with the relations that the stored
// entities state. It has no date and no point: the harvest has none, and nothing is read out of a description.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../../safety/blocked.ts';
import type { KeepRules } from './leftout.ts';
import { ROOT } from './paths.ts';
import type { WdEntity, WdLabel } from './wd.ts';

export type LabelRule = {
  name: string;
  /** The classes that the types of the entity must give. */
  class: string[];
  /** The properties by which a kept record must name the entity; without it, any property of a relation. */
  links?: string[];
  /** What the label or the description must say, and what they must not say. */
  words: string;
  not?: string;
};
export type LabelFile = {
  rules: LabelRule[];
  /** The Wikidata id, the label, the class, the kind, the reason. */
  records: string[][];
  /** The Wikidata id, the label, the reason. */
  out: string[][];
  /** The Wikidata id, the label, the id of the record of another source, the reason. */
  same: string[][];
};
export const labelFile = (): LabelFile => JSON.parse(readFileSync(join(ROOT, 'schema', 'label-records.json'), 'utf8'));

export type LabelOnly = { e: WdEntity; cls: string; kind: string; how: 'row' | 'rule' };

/** A description that says what the entity is in Wikimedia, and nothing about the subject. */
export const WIKIMEDIA_DESC = /^Wikimedia (list article|disambiguation page|category|template)$/i;

/** An entity of the harvest of labels in the shape of a stored entity: its words and its types, and no statement. */
export function entityFromLabel(l: WdLabel): WdEntity {
  return {
    q: l.q, en: l.en, ar: l.ar, den: l.den && !WIKIMEDIA_DESC.test(l.den) ? l.den : undefined,
    sl: {}, nsl: 0, c: l.P31?.length ? { P31: l.P31 } : {},
  };
}

/**
 * The entities of the harvest of labels that become records. `stored` has the ids of the stored copy: a stored
 * entity makes its own record, and its row is not used. `namedBy` gives the properties by which the kept records
 * name an entity.
 * A row whose label is not the label of the harvest is an error, and so is a row that names a listed organisation
 * (the hard block): a rule passes over such an entity.
 */
export function labelOnly(file: LabelFile, labels: Map<string, WdLabel>, stored: { has(q: string): boolean }, namedBy: Map<string, Set<string>>, keep: KeepRules): LabelOnly[] {
  const found: LabelOnly[] = [];
  const seen = new Set<string>();
  const read = (q: string, label: string): WdLabel => {
    const l = labels.get(q);
    if (l?.en !== label) throw new Error(`schema/label-records.json expects the label "${label}" for ${q}; the harvest of labels has "${l?.en}"`);
    return l;
  };
  const words = (l: WdLabel) => [l.en, l.ar, l.den].filter(Boolean).join(' \n ');
  for (const [q, label] of [...file.out, ...file.same]) { if (!stored.has(q!)) read(q!, label!); seen.add(q!); }
  for (const [q, label, cls, kind] of file.records) {
    if (seen.has(q!)) throw new Error(`schema/label-records.json names ${q} twice`);
    seen.add(q!);
    if (stored.has(q!)) continue;
    const l = read(q!, label!);
    if (findBlocked(words(l)).length) throw new Error(`schema/label-records.json: ${q} names a listed organisation`);
    found.push({ e: entityFromLabel(l), cls: cls!, kind: kind!, how: 'row' });
  }
  const rules = file.rules.map((r) => ({ ...r, yes: new RegExp(r.words), no: r.not ? new RegExp(r.not) : undefined, links: r.links ? new Set(r.links) : undefined }));
  for (const [q, l] of labels) {
    if (seen.has(q) || stored.has(q) || !l.en || /^Q\d+$/.test(l.en)) continue;
    const by = namedBy.get(q);
    if (!by) continue;
    const e = entityFromLabel(l);
    const c = keep.classify(e);
    if (!c || c === 'skip' || keep.out.has(q)) continue;
    const text = `${l.en}\n${e.den ?? ''}`;
    const rule = rules.find((r) => r.class.includes(c.cls) && r.yes.test(text) && !r.no?.test(text) && (!r.links || [...by].some((p) => r.links!.has(p))));
    if (!rule) continue;
    if (findBlocked(words(l)).length) continue;
    if (c.cls === 'person' && !keep.keep.has(q) && keep.personDesc.test(l.den ?? '')) continue;
    if (c.cls === 'event' && !keep.keep.has(q) && keep.eventDesc.test(l.den ?? '')) continue;
    found.push({ e, cls: c.cls, kind: c.kind, how: 'rule' });
  }
  return found;
}
