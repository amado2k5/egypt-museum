// The objects of the Metropolitan Museum of Art that are not in its department of Egyptian Art: Coptic and Islamic
// Egypt, the Mamluks and the Ottomans, dress, music, and the first photographs. `met.ts` hands them over.
//
// The other departments write a place in their own ways: "Attributed to | Egypt or Syria", "Made in | Byzantine Egypt |
// County: Kharga Oasis", "Made in|Found ¦ India|Egypt ¦ near Fustat". The words stay as they are; only the part that
// speaks of Egypt is looked up, and a doubt of the museum stays a doubt.
import type { Fact } from '../lib/types.ts';
import { laterSpan } from '../lib/later-date.ts';
import { photographShows } from '../lib/photograph-places.ts';
import { englishTitles } from '../lib/english-titles.ts';
import { rulersIn } from '../lib/later-rulers.ts';
import type { SpotIn } from '../lib/resolve.ts';
import { laterBase } from '../../media/lib/originals.ts';
import { tidyTitle, type ObjIn } from './lib.ts';
import { address, isPlaceholder, type Met } from './met.ts';

/** Every department but the one of the first harvest. */
export const isLaterMet = (m: Met): boolean => m.department !== 'Egyptian Art';

/**
 * A record of the API with what only the CSV of the Met says. The API gives one place of a thing that has two: a bowl
 * "made in Syria" and "found in Egypt" has the place "Found, Egypt" there, and nothing speaks of Syria.
 * What the CSV calls the county ("Kharga Oasis", 889 things; "Byzantine Egypt") the API calls the state.
 */
export function withCsv(m: Met, csv: { places?: Partial<Met>; culture?: string }): Met {
  return { ...m, county: m.county || m.state, ...csv.places, culture: m.culture || csv.culture };
}

const bits = (s: string | undefined): string[] => (s ?? '').split('|').map((x) => x.trim());
const EGYPT = /\begypt/i;

/** The type of a place as a reader says it: "Found" gives "Found in", "Found/excavated" gives "Excavated in". */
function typeWords(type: string): string {
  if (/^found\/excavated$/i.test(type)) return 'Found or excavated in';
  if (/^found$/i.test(type)) return 'Found in';
  if (/^country of origin$/i.test(type)) return 'Country of origin:';
  if (/^used$/i.test(type)) return 'Used in';
  return type;
}

export type LaterPlace = { spot?: SpotIn; other?: string };

/**
 * The place of a record. With two places ("Made in|Found", "India|Egypt") the Egyptian one is the spot, and the
 * other is given in words (`other`): "Made in India, Gujarat". The Met gives the names of towns without saying to which
 * of the two they belong; a town that is not in Egypt is known by name.
 */
export function laterPlace(m: Met): LaterPlace {
  const types = bits(m.geographyType);
  let countries = bits(m.country);
  let region = bits(m.region).filter(Boolean).join('; ');
  let county = bits(m.county).filter(Boolean).join('; ');
  const cities = bits(m.city).filter(Boolean);
  // "Region: Egypt", "County: Byzantine Egypt", with no country.
  if (!countries.some(Boolean)) {
    if (EGYPT.test(region)) { countries = [region]; region = ''; }
    else if (EGYPT.test(county)) { countries = [county]; county = ''; }
  }
  // "Country: Cairo and Yemen", and a town with no country ("City: Cairo").
  const country = countries.find((c) => EGYPT.test(c)) ?? countries.find((c) => /\bcairo\b/i.test(c)) ?? (cities.some((c) => /\bcairo\b/i.test(c)) ? 'Egypt' : '');
  // "Used, Ottoman Empire, Istanbul" of a Mamluk thing: the place is told in words, and there is no spot.
  if (!country) {
    // "probably Egyptian", and "Country of origin: Syria" beside it: the two fields contradict, and the culture is what the page says.
    if (/^country of origin$/i.test(types[0] ?? '') && EGYPT.test(m.culture ?? '')) return {};
    const far = [...cities, county, region, ...countries].filter(Boolean).join(', ');
    return far && !/^current location$/i.test(types[0]) ? { other: `${types[0] ? typeWords(types[0]) : 'From'} ${far}` } : {};
  }
  const at = countries.indexOf(country);
  const two = countries.filter(Boolean).length > 1;
  const abroad = (s: string) => /valencia|manises|damascus|\btyre\b|gujarat|coromandel/i.test(s);
  const parts: SpotIn = { country };
  const inEgypt = cities.filter((c) => !abroad(c));
  if (inEgypt.length > 1) parts.sites = inEgypt;
  else if (inEgypt.length) {
    const either = /^(\S+(?: \S+)?) or (\S+(?: \S+)?)$/.exec(inEgypt[0]);
    if (either) { parts.sites = [either[1], either[2]]; parts.eitherOr = true; } else parts.site = inEgypt[0];
  }
  // Words that steer no search: the Met's "Kush" is the town of Qus on some textiles and Nubia on others.
  // A town of another land stays in the words of a record that is not sure of the land ("Syria or Egypt, Damascus").
  const words: string[] = two ? [] : cities.filter(abroad);
  for (const w of [region, county, ...bits(m.subregion), ...bits(m.locale), ...bits(m.locus)]) {
    if (!w || (two && abroad(w))) continue;
    if (/^(?:kharga oasis|western desert; kharga oasis|fayum|fayum entrance area|upper egypt; thebes)$/i.test(w) && !parts.region) parts.region = w;
    else words.push(w);
  }
  if (words.length) parts.locus = words.join(', ');
  const type = types.length === countries.length || types.length > 1 ? types[Math.max(0, at)] || types.find(Boolean) || '' : types[0];
  // A lute of 1977 with the bare words "Egypt, Cairo": the museum does not say that it was found or made there, so
  // the town stays in the words and gives no link.
  if (!type && (parts.site || parts.region)) {
    parts.locus = [parts.region, parts.site, parts.locus].filter(Boolean).join(', ');
    delete parts.site;
    delete parts.region;
  }
  const spot: SpotIn = { ...(type ? { type: typeWords(type) } : {}), ...parts };
  if (!two) {
    // "Found|Possibly made in", with one country: both words speak of Egypt.
    const second = types.length > 1 ? types.filter(Boolean).find((t) => t !== types[Math.max(0, at)]) : undefined;
    return { spot, ...(second ? { other: `${typeWords(second)} Egypt` } : {}) };
  }
  const i = countries.findIndex((c, k) => c && k !== at);
  if (countries[i] === country) return { spot };
  const far = [...[...cities, county, region].filter(abroad), countries[i]].join(', ');
  return { spot, other: `${types[i] ? typeWords(types[i]) : 'Also'} ${far}` };
}

/** Why a record is left out, or nothing. The reasons are counted by the run. */
export function laterLeftOut(m: Met): string | undefined {
  const text = `${m.objectName ?? ''} ${m.title ?? ''} ${m.culture ?? ''} ${m.country ?? ''}`;
  if (/\((?:copy|repro(?:duction)?)\)|\bbritish repro\b/i.test(text)) return 'a modern replica, model or setting';
  if (/probably based on an Egyptian original/i.test(m.county ?? '')) return 'made in India after an Egyptian original';
  const byEgyptian = /^Egyptian/.test(m.artistNationality ?? '') && /artist|author|maker|workshop/i.test(m.artistRole ?? '');
  const place = [m.country, m.region, m.county, m.city, m.culture].filter(Boolean).join(' ');
  if (m.department === 'Photographs') return undefined;
  const making = /made in|origin/i.test(m.geographyType ?? '') && m.country && !EGYPT.test(place) && !/\bcairo\b/i.test(place);
  if (making) return 'the record names another land as the place of making';
  if (EGYPT.test(place) || /\bcairo\b|coptic|mamluk/i.test(place)) {
    return /^british$/i.test(m.culture ?? '') ? 'the record names another land beside Egypt as the place of making' : undefined;
  }
  // The only link with Egypt is a person: a maker or author who is Egyptian counts, a patron or a sitter does not.
  if (!byEgyptian) return 'an Egyptian is only the sitter, the patron or the printer';
  return /iran/i.test(m.country ?? '') ? 'a copy made in another land of an Egyptian text' : undefined;
}

/** "Félix Teynard (Artist); Imprimerie Photographique de H. de Fonteny et Cie (Printer)". */
export function laterMaker(m: Met): string | undefined {
  const all = m.constituents?.length ? m.constituents : [{ name: m.artistDisplayName, role: m.artistRole }];
  const list = all.filter((c) => c.name && !/^unknown$/i.test(c.name)).map((c) => `${c.name}${c.role ? ` (${c.role})` : ''}`);
  return list.length ? [...new Set(list)].join('; ') : undefined;
}

/**
 * The words by which the kind of the object is read. The other departments name a thing by its shape ("Roundel",
 * "Panel", "Fragment") and say in the class what it is made of: a roundel of the class "Textiles" is a textile, and
 * a panel of the class "Wood" is woodwork.
 */
export function laterKind(m: Pick<Met, 'objectName' | 'classification' | 'department' | 'title'>): ObjIn['kindText'] {
  const cls = (m.classification ?? '').replace(/-/g, ' ');
  const name = (m.objectName ?? '').trim();
  const is = (word: string) => ({ name: word });
  if (m.department === 'Photographs') return is(/lithograph/i.test(name) ? 'print' : /book/i.test(name) ? 'book' : 'photograph');
  if (m.department === 'Musical Instruments') return is('musical instrument');
  // The library of the Met names no kind of thing: its records are books and leaflets.
  if (m.department === 'The Libraries' && !name && !cls) return is('book');
  if (/^facsimile/i.test(name)) return is('facsimile');
  if (/^ostrak/i.test(name)) return is('ostracon');
  if (/coin weight|ring weight/i.test(name)) return is('weight');
  if (/^papyrus/i.test(cls)) return is('papyrus');
  if (/^textiles rugs|^carpet/i.test(cls) || /^carpet/i.test(name)) return is('carpet');
  if (/^textiles(?! costumes)|textiles$/i.test(cls) && !/^(?:tunic|dress|cap|hat|veil|sock|coat|shirt|shawl|belt|sandals?|slippers?|shoes?|turban|hood|robe)s?$/i.test(name)) return is('textile');
  if (/costumes|menswear|womenswear|main dress|outerwear|^accessory/i.test(cls)) return is(/^fragment/i.test(name) ? 'textile' : 'garment');
  if (/equestrian|shafted weapons|^banners|^mail$|^arms and armor/i.test(cls)) return is('armor');
  if (/^codices|manuscript/i.test(cls) && !/bookbinding|paper cut/i.test(name)) return is('manuscript');
  if (/^phylactery/i.test(name)) return is('amulet');
  if (/^(?:printing block|sieve)$/i.test(name)) return is('tool');
  if (/^paper cut/i.test(name)) return is('paper cut-out');
  if (/\b(?:scarf|stole|mantle|jlaleb)$/i.test(name)) return is('garment');
  if (/^(?:crucifix|crosses)$/i.test(name)) return is('jewelry');
  if (/voussoir|mou?lding|cornice|capital|frieze|architectur/i.test(`${name} ${cls}`)) return is('architectural element');
  if (/^water filter/i.test(name)) return is('jar');
  if (/^(?:ceramic )?fragments?$/i.test(name) || /^(?:medallion|roundel|disk|cross|ornament|element)/i.test(name)) {
    if (/^ceramics/i.test(cls)) return is('potsherd');
    if (/^glass/i.test(cls)) return is('glass');
    if (/^wood/i.test(cls)) return is('carved wood');
    if (/^metal/i.test(cls)) return is('metalwork');
  }
  return { name, title: m.title, classification: cls };
}

/**
 * True for a small or broken thing: a sherd, an ostracon, a scrap of cloth, a bead, a weight. The excavations of
 * the Met at the monastery of Epiphanius and in the Kharga Oasis gave thousands of them. Each has its page, its
 * picture and its place; none is a piece for a map.
 */
export function isMinor(m: Met): boolean {
  return /\b(?:fragments?|ostrak(?:on|a)|sherds?|beads?|weights?|game pieces?|spindles?(?: whorls?)?|buttons?|nails?|pegs?|counters?|stones?|bones?|grass|hooks?|strings?|water filters?|sealings?|stamps?|knobs?|pins?|strips?|lemons?|disks?|pulleys?|spools?|net)\b/i.test(m.objectName ?? '')
    || /\bfragments?\b/i.test(m.title ?? '');
}

export function mapMetLater(m: Met, image: { url?: string; licence?: string } | undefined): ObjIn {
  const sid = String(m.objectID);
  const pointer = /^see\s+[\w.,\s–-]+$/i.test((m.title ?? '').trim());
  // Only a record that the Met marks as public domain gives its picture; the harvest took no other.
  const shown = image && m.isPublicDomain === true && !isPlaceholder(m.primaryImage) && !isPlaceholder(image.url);
  const facsimile = /^facsimile\b/i.test(m.objectName ?? '');
  const photo = m.department === 'Photographs';
  const { spot, other } = photo ? {} as LaterPlace : laterPlace(m);
  const span = laterSpan(m.objectDate, m.objectBeginDate, m.objectEndDate);
  const facts: Fact[] = [];
  if (pointer) facts.push({ k: 'note', v: m.title!.trim() });
  if (other) facts.push({ k: 'place', v: other });
  const title = pointer ? undefined : m.title;
  return {
    sid,
    url: m.objectURL || `https://www.metmuseum.org/art/collection/search/${sid}`,
    wikidata: /Q\d+$/.exec(m.objectWikidata_URL ?? '')?.[0],
    name: m.objectName, title, classification: m.classification, medium: m.medium, kindText: laterKind(m),
    subjects: m.tags, ...(photo && title ? { captions: [title], shows: photographShows(englishTitles().get(`object/met-${sid}`)?.en ?? tidyTitle(title)) } : {}),
    moreFacts: facts,
    dateText: m.objectDate, begin: m.objectBeginDate, end: m.objectEndDate, span,
    period: m.period, dynasty: m.dynasty, reign: m.reign, culture: m.culture,
    rulers: rulersIn(title, span),
    dimensions: m.dimensions, accession: m.accessionNumber, creditLine: m.creditLine,
    maker: laterMaker(m),
    ...(spot ? { spot } : {}),
    highlight: m.isHighlight === true, minor: isMinor(m), shard: 'met-later',
    images: shown ? [{ base: laterBase('met', sid), url: address(image.url ?? m.primaryImage), licence: image.licence }] : [],
    ...(facsimile ? { x: { facsimile: true } } : {}),
  };
}
