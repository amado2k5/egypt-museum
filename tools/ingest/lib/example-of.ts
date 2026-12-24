// What an object is an example of. The museum holds thousands of shabtis, canopic jars and pieces of faience, and one page explains
// each of these things. An object leads to that page when a sure word of its own museum says what it is: the word in its title, or
// the material in the words of the source. A box for shabtis, a mould, a facsimile and a word with a doubt make no link.
import type { Rec, Rel } from './types.ts';

export const SUBJECTS = {
  shabti: 'topic/ushabti', canopic: 'topic/canopic-jar', senet: 'topic/senet', tiraz: 'topic/tiraz', faience: 'topic/egyptian-faience',
} as const;

const SHABTI = /\b(?:shabtis?|shawabt[iy]s?|ushabt[iy]s?|ushebtis?)\b/i;
/** Things that go with a shabti or a canopic jar, and are none: a box, a model basket, the gold leaf, a bundle's bronze mount. */
const BESIDE = new Set(['box', 'mould', 'coffin', 'furniture', 'model', 'metalwork', 'jewellery', 'drawing', 'painting', 'photograph', 'print', 'model-3d']);
/** The last year of an object of ancient faience: after the conquest the word means glazed pottery. */
const LAST_ANCIENT = 641;
/** Undated pieces of these kinds can be glazed pottery of any time. */
const CAN_BE_POTTERY = new Set(['vessel', 'ceramic', 'tile', 'artefact', 'architectural-element', 'sample', 'textile']);
const DOUBT = /uncertain|\?|probably|possibly|perhaps|imitation|\bor\b/i;
const POTTERY = /earthenware|stonepaste|fritware|ceramic|pottery|terracotta/i;

type Thing = Pick<Rec, 'kind' | 'label' | 'names' | 'desc' | 'facts' | 'start' | 'end'>;

/** The subjects that an object is an example of, or made of. */
export function exampleOf(r: Thing): [predicate: 'example_of' | 'made_of', topic: string][] {
  const out: ['example_of' | 'made_of', string][] = [];
  const title = [r.label, ...(r.names ?? []).map((n) => n.t), ...(r.facts ?? []).filter((f) => f.k === 'object name').map((f) => String(f.v))].join(' | ');
  const sure = !DOUBT.test(r.label);
  if (sure && SHABTI.test(title) && !BESIDE.has(r.kind)) out.push(['example_of', SUBJECTS.shabti]);
  if (sure && /\bcanopic jars?\b/i.test(title) && !BESIDE.has(r.kind)) out.push(['example_of', SUBJECTS.canopic]);
  if ((r.kind === 'game' || r.kind === 'box') && /\bsenet\b/i.test(`${title} | ${r.desc ?? ''}`)) out.push(['example_of', SUBJECTS.senet]);
  if (r.kind === 'textile' && /\btiraz\b(?![- ]style)/i.test(title)) out.push(['example_of', SUBJECTS.tiraz]);
  const medium = (r.facts ?? []).filter((f) => f.k === 'medium' || f.k === 'material').map((f) => String(f.v)).join(' | ');
  if (/\bfaience\b/i.test(medium) && !DOUBT.test(medium) && !POTTERY.test(medium)) {
    const last = r.end?.y ?? r.start?.y;
    const when = (r.facts ?? []).filter((f) => f.k === 'period' || f.k === 'date' || f.k === 'culture').map((f) => String(f.v)).join(' | ');
    const ancient = last !== undefined ? last <= LAST_ANCIENT : !CAN_BE_POTTERY.has(r.kind) && !/modern|islam|arab|fatimid|mamluk|ottoman|ayyubid/i.test(when);
    if (ancient) out.push(['made_of', SUBJECTS.faience]);
  }
  return out;
}

/** The edges of an object to its subjects, for those that have a record. */
export function exampleEdges(r: Thing, has: (id: string) => boolean): Rel[] {
  return exampleOf(r).filter(([, id]) => has(id)).map(([p, id]) => [p, id, { s: 0, by: 'text' }]);
}
