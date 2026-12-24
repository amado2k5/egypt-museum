// A plain caption from the name of a file.
//
// A visitor reads the caption under a picture, so it has to say what the picture shows. The name of a file on Wikimedia
// Commons often carries the marks of the collection that it came from: the number of the Library of Congress, the number
// of the camera, the name of a photograph site, "front", "n.d.". This rule takes those marks away and adds nothing. When
// nothing is left that says anything, the first sentence of the description takes its place. The name of the file stays
// on the record as its source (`src[].loc`), and `schema/english-titles.json` goes before this rule.

/** The marks at the end of a name, each with the reason why it may go. */
const ENDS: RegExp[] = [
  /\s*[-–]\s*panoramio(?:\s*-\s*[^()]{1,40})?(?:\s*\(\d+\))?$/i, // the photograph site, and the name of the user there
  /\s*[-–]\s*TIMEA$/, // the Travelers in the Middle East Archive
  /\s*[-–]\s*(?:front|back)(?: edited)?$/i, // the side of a postcard
  /\s*\(n\.\s?d\.\)$/i, // "no date"
  /\s*\bLOC matpc\.\d+$/, /\s*\bLCCN\s?\d+$/, // numbers of the Library of Congress
  /\s*\bMET DP\d+$/, /,?\s*\bRP-F-[\w-]+$/, /\s*[-–]\s*WGA\d+$/, // numbers of the Met, the Rijksmuseum, the Web Gallery of Art
  /\s*[-–]\s*btv1b\w+$/, /,?\s*\bKITLV [\dA-Z][\w ]*$/, // numbers of the French National Library and of the KITLV
  /\s*[-–]\s*Google Art Project$/i, /\s*[-–]\s*Archivio fotografico.*$/,
  /,?\s*photo \d+ of \d+$/i, /\s*\(\d+ of \d+\)$/,
  /\s*\((?:cropped|undamaged|retouched|edited)\)$/i,
  /\s*\(\d{5,}\)$/, // the number of a Flickr photograph or of an upload
  /\s*\b(?:DSC[FN]?|IMG|PXL|P)[ -]?\d{3,}(?: copy)?$/, /\s+(?:19|20)\d{6}[ -]\d{4,9}(?:\(\d\))?$/, // the camera and its clock
  /\s*\bFB IMG \d+$/,
  /\s*©.*$/,
];
const STARTS: RegExp[] = [/^Flickr - [^-]{1,40} - /, /^KITLV [\dA-Z]+ - /];
/** A number that stands on the last letter of a word: "Ibn Tulun Mosque5". "KV11" and "TT65" are names and stay. */
const STUCK = /(?<=\p{Ll}{3})\d{1,3}$/u;
/** What says nothing: a camera name, a number, one word written as a file name ("AswanHighDamSouth", "CBEP0004"). */
const EMPTY = /^(?:(?:DSC|IMG|PXL|P|DSCF|DSCN|CBEP|Inbound)?[\s\d._()-]*|\S*(?:\p{Ll}\p{Lu}|\p{L}\d|[-_.]\p{L})\S*|\p{Ll}\S*)$/u;
const CAMERA = /\bDSC[FN]?[ -]?\d{3,}/;
/** A description that is not one: the thanks and requests of an uploader, a shelf mark, a list of fields. */
const NO_SENTENCE = /^(?:this is a photo of a monument|this work was uploaded|images? de l|identifier:|title:|\*|photographer:|https?:)/i;

/** The first sentence of a description, when it is short enough for a caption. */
export function firstSentence(desc: string | undefined, max: number): string {
  const d = (desc ?? '').trim();
  if (!d || NO_SENTENCE.test(d) || d.endsWith('…') && !/[.!?]\s/.test(d)) return '';
  const end = d.search(/(?<=\p{Ll}{3}|\)|\d{3})[.;](?:\s|$)/u);
  const s = (end > 0 ? d.slice(0, end) : d).replace(/[\s.,;:]+$/, '').trim();
  return s.length <= max && s.includes(' ') ? s[0].toUpperCase() + s.slice(1) : '';
}

/** The caption: the title without its marks, or the first sentence of the description when the title says nothing. */
export function plainCaption(title: string, desc?: string, max = 90): string {
  let t = title.trim();
  for (const s of STARTS) t = t.replace(s, '');
  for (let before = ''; before !== t;) {
    before = t;
    for (const e of ENDS) t = t.replace(e, '').trim();
  }
  t = t.replace(STUCK, '').replace(/\bWHS#\d+\b/g, '')
    .replace(/\s+from Histoire de l'art égyptien \(1878\) by\s?Émile Prisse.*$/, ", a plate of Prisse d'Avennes, 1878")
    .replace(/^(?:CAIRO|CAIRE|Cairo)\s*\.?\s*--?\s*(?=\S)/, 'Cairo: ').replace(/\s*--\s*/g, ' - ').replace(/^-(.+)-$/, '$1').replace(/^"(.+)"$/, '$1')
    .replace(/\s{2,}/g, ' ').replace(/[\s.,;:–-]+$/, '').trim();
  const said = firstSentence(desc, max);
  if (said && (EMPTY.test(t) || CAMERA.test(title))) return said;
  return t && !/^[\s\d._()-]*$/.test(t) ? t : title;
}

/**
 * Pictures of one name get a number, in the order of their ids, so that no page shows one caption twice for two
 * pictures. Only the names that the rule made are counted; the captions written by hand stay as they are.
 */
export function numberCaptions<T extends { id: string; label: string }>(recs: T[], made: ReadonlySet<string>): void {
  const by = new Map<string, T[]>();
  for (const r of recs) (by.get(r.label) ?? by.set(r.label, []).get(r.label)!).push(r);
  for (const [label, group] of by) {
    if (group.length < 2) continue;
    const taken = new Set(recs.length ? group.filter((r) => !made.has(r.id)).map((r) => r.label) : []);
    let n = taken.size ? 1 : 0;
    for (const r of group.filter((x) => made.has(x.id)).sort((a, b) => Number(a.id.split('-').pop()) - Number(b.id.split('-').pop()))) {
      let next: string;
      do { n += 1; next = `${label} (${n})`; } while (by.has(next));
      r.label = next;
    }
  }
}
