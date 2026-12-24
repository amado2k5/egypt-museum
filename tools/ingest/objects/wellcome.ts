// Works of Wellcome Collection, London: prints, photographs, paintings and museum objects that show Egypt.
//   node tools/ingest/objects/wellcome.ts
// The harvest holds one record for every picture, and the search that made it was wide. A work is taken when
// its title or one of its subject headings names Egypt or an Egyptian place or thing. All pictures of one work
// go to one object record.
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { ObjectRun, type ObjIn } from './lib.ts';

type Image = {
  id: string; licence?: string; credit?: string;
  /** The picture number of the collection, from the address of the picture: "V0019265", "N0022525". */
  number?: string;
  work: { id: string; title?: string; subjects: string[]; genres: string[]; makers: string[] };
};

const slim = (d: any): Image => ({
  id: d.id, licence: d.locations?.[0]?.license?.label, credit: d.locations?.[0]?.credit,
  number: /\/image\/([^/]+)\//.exec(d.locations?.[0]?.url ?? '')?.[1],
  work: {
    id: d.source?.id, title: d.source?.title,
    subjects: (d.source?.subjects ?? []).map((s: any) => s.label).filter(Boolean),
    genres: (d.source?.genres ?? []).map((g: any) => g.label).filter(Boolean),
    makers: (d.source?.contributors ?? []).map((c: any) => c.agent?.label).filter(Boolean),
  },
});

// Words that name Egypt, a place in Egypt, or a thing that is of Egypt alone.
const EGYPT = /\begypt(?:ian|ians|ology)?\b|\bcairo\b|\bnile\b|\bsph[iy]nx\b|\bpharaohs?\b|\bkarnac?k?\b|\btemple at kamak\b|\bluxor\b|\bphilae\b|\bg[iî]zeh?\b|\bg[iî]za\b|\bsuez\b|\bsinai\b|\bnubian?\b|\bhieroglyph|\bcoptic\b|\bcopts\b|\bptolem(?:y|ies|aic)\b|\bcleopatra\b|\bosiris\b|\bhathor|\bhorus\b|\bhatshepsut\b|\bpapyr(?:us|i)\b|\bdendera\b|\bedfu\b|\babu simbel\b|\baswan\b|\bassouan\b|\bsiout\b|\basyut\b|\bdeir el[- ]baha?ri\b|\bwadi saboua\b|\brosetta\b|\bdamietta\b|\bmamelukes?\b|\bmamluks?\b|\bkhedive\b|\balexandria[,(] ?egypt\b|\bmemphis, egypt\b|\bcanopic\b|\bfellah(?:in|een)?\b/i;
// Words that count in a title and not as a subject heading. The heading "Mummies" or "Pyramids" is also given to
// a museum of the Congo and to a French herbal; in a title the same words say what the picture shows. A bare
// "pyramid" or "obelisk" is a garden ornament or a troupe of gymnasts as often as it is a monument of Egypt.
const EGYPT_IN_TITLE = /\bmumm(?:y|ies)\b|\bmummified\b|\bpyramids? (?:of|in the background)\b|\b(?:first|second|third|great) pyramid\b|\b(?:at|in|near|miles from) alexandria\b|(?<!\bof )\bthebes\b/i;
// Things that only sound Egyptian. The Egyptian Hall was a show hall in Piccadilly, London; the Egyptian Bazaar
// is the spice market of Constantinople; Cairo is also a town in Illinois.
const SOUNDS_EGYPTIAN = /\begyptian hall\b|\b(?:egyptian|drug) bazaar\b|\begyptian giant\b|\begyptian[- ]style\b|\bcairo,? \(?ill(?:inois|\.)\)?/gi;
// Another country. A work that names one of these places and names neither Egypt nor Cairo is of that country:
// Omdurman and Khartoum are in Sudan, and the Nile, the Mahdi and "Nubian" do not bring them to Egypt. The names
// of peoples are not in the list: an "Abyssinian slave" in Cairo is a picture of Cairo.
const ELSEWHERE = /\bsudan\b|\bsoudan\b|\bkhartoum\b|\bomdurman\b|\babyssinia\b|\bethiopia\b|\bconstantinople\b|\bcongo\b|\bamerica\b|\bturkey\b|\bpetra\b/i;

/**
 * True when the words of a work name Egypt or an Egyptian place or thing.
 * The rule was tightened and widened after every title of the first run was read (decision D-objsafe-7).
 */
export function aboutEgypt(title: string | undefined, subjects: string[]): boolean {
  const t = title ?? '';
  // A handbill or a view of the Egyptian Hall is about a building in London, whatever its headings say.
  if (/\begyptian hall\b/i.test(t)) return false;
  const plain = (x: string) => x.replace(SOUNDS_EGYPTIAN, ' ');
  const all = [t, ...subjects].map(plain);
  const names = EGYPT.test(all[0]) || EGYPT_IN_TITLE.test(all[0]) || all.slice(1).some((s) => EGYPT.test(s) || /^alexandria(?: \(egypt\))?$/i.test(s.trim()));
  if (!names) return false;
  if (all.some((x) => ELSEWHERE.test(x)) && !all.some((x) => /\begypt\b|\bcairo\b/i.test(x))) return false;
  return true;
}

const TECHNIQUE = /\b(?:lithographs?|chromolithographs?|engravings?|etchings?|photographs?|photogravures?|photoprints?|postcards?|paintings?|drawings?|watercolou?rs?|woodcuts?|aquatints?|mezzotints?|prints?|collotypes?|gouaches?|halftones?|linocuts?|screenprints?|pen and ink|chalk|crayon|pencil|stipple|distemper|tempera|woodburytypes?|daguerreotypes?|calotypes?|stereographs?|posters?|silhouettes?|tracings?)\b/i;

/** True for a sentence that begins with a technique: "Coloured lithograph by Louis Haghe, 1849". */
function saysTechnique(sentence: string): boolean {
  // "This painting, from the tomb of Khnumenhotep, shows him …" goes on describing the picture.
  if (/^(?:this|these)\b/i.test(sentence)) return false;
  const head = sentence.split(/\b(?:by|after|from|of|in|on|with)\b|[,(]/i)[0].trim();
  return head.length > 0 && head.split(/\s+/).length <= 6 && TECHNIQUE.test(head);
}

/**
 * Splits a title of Wellcome Collection into what the work shows and how it was made:
 * "The temple at Karnac, Thebes, Egypt. Coloured lithograph by Louis Haghe, 1849, after David Roberts, 1838."
 * The second part must begin with a technique. A title that only goes on describing the picture is not split.
 */
export function splitTitle(title: string): { shows: string; made: string } {
  const t = title.replace(/\s+/g, ' ').trim();
  for (const m of t.matchAll(/\.\s+(?=[A-Z[(])/g)) {
    const rest = t.slice(m.index! + m[0].length);
    if (saysTechnique(rest.split(/[.;]/)[0])) return { shows: t.slice(0, m.index!), made: rest.replace(/\.$/, '') };
  }
  return { shows: t, made: '' };
}

// What a genre of the catalogue says about the kind of thing. "Museum object" is not here: for it the title
// names the thing ("Limestone jackal-headed canopic jar").
const GENRE_KIND: [RegExp, string][] = [
  [/^(?:oil paintings?|paintings?|watercolou?rs?|gouaches?)$/i, 'Painting'],
  [/^(?:book ?plates|book illustrations|caricatures|photomechanical prints|chromolithographs|engravings|etchings|collotypes|lithographs|prints|woodcuts|wood engravings|aquatints|mezzotints)$/i, 'Print'],
  [/^(?:drawings?|sketches)$/i, 'Drawing'],
  [/^(?:photographs?|postcards?|photographic prints?)$/i, 'Photograph'],
  [/^(?:ephemera|broadsides|leaflets|posters|handbills)$/i, 'Document'],
  [/^(?:books?|travel literature|periodicals?)$/i, 'Book'],
  [/^(?:archives|manuscripts?)$/i, 'Manuscript'],
];

/**
 * The words from which the kind of a work is decided (decision D-objsafe-8).
 *
 * The harvest of Wellcome Collection is a harvest of pictures: a work is a print, a photograph, a painting, a
 * drawing or a page of a book, and its title says what the picture shows. So the words of the title decide the
 * kind only where nothing else does. The order: the technique that the title gives ("Coloured lithograph by …");
 * the genre of the catalogue; the form of the title of a publication ("… / [F. Ll. Griffith]"); the picture
 * number (the numbers that begin with N are photographs of the collection's picture library); and last the
 * title, which is right for a museum object ("Egyptian Papyrus, hieratic funerary liturgy").
 */
export function kindWords(w: { shows: string; made: string; genres: string[]; number?: string }): { name?: string; title?: string; classification?: string } {
  if (w.made) return { name: w.made };
  if (w.genres.some((g) => /^museum objects?$/i.test(g))) return { title: w.shows };
  for (const [re, kind] of GENRE_KIND) if (w.genres.some((g) => re.test(g.trim()))) return { name: kind };
  // A plate of a book: "Nubian Females: Kanoosee Tribe. Philae. In Oriental album : characters … / with …".
  if (/\. In [A-Z][^.]* : /.test(w.shows) || /\bplate [ivxlc\d]+\b/i.test(w.shows)) return { name: 'Print' };
  // The title of a publication, as a library writes it: the statement of the author after " / ".
  if (/ \/ (?:\[|by\b|[a-zA-Z])/.test(w.shows) || /\bliber\b|\blibri\b/.test(w.shows)) return { name: 'Book' };
  if (/^N\d/.test(w.number ?? '')) return { name: 'Photograph' };
  // A photograph of the collection's own museum, a negative, and a page of a book that the title names as a page.
  if (/^wellcome historical medical museum\b|\bin the WHMM\b|\bglass negative\b/i.test(w.shows)) return { name: 'Photograph' };
  if (/^(?:dedication|title)[- ]page\b/i.test(w.shows)) return { name: 'Book' };
  return { title: w.shows, classification: w.genres.join('; ') };
}

export function mapWellcome(images: Image[], manifest: Map<string, { source_url?: string }>): ObjIn {
  const w = images[0].work;
  const { shows, made } = splitTitle(w.title ?? '');
  const year = /\b(1[4-9]\d\d|20[0-2]\d)\b/.exec(made)?.[1];
  const technique = made.split(/\s+(?:by|after)\s+/i)[0].replace(/,\s*\d{4}.*$/, '').trim();
  return {
    sid: w.id, url: `https://wellcomecollection.org/works/${w.id}`,
    name: technique || w.genres[0], title: shows, classification: w.genres.join('; '),
    kindText: kindWords({ shows, made, genres: w.genres, number: images[0].number }),
    // The museum's own sentence on how the work was made is the description: "Coloured lithograph by Louis
    // Haghe, 1849, after David Roberts, 1838."
    descText: made || undefined, subjects: w.subjects,
    // The title of a print or of a photograph is its caption, and the headings say what it shows.
    captions: [shows, ...w.subjects],
    dateText: year, maker: w.makers.join('; ') || undefined,
    moreFacts: [
      ...(made ? [{ k: 'technique', v: made }] : []),
      ...(w.subjects.length ? [{ k: 'subjects', v: w.subjects.join('; ') }] : []),
    ],
    images: images.map((i) => ({
      base: `wellcome/${i.id}`, licence: i.licence,
      url: manifest.get(`museums/wellcome/images/${i.id}.jpg`)?.source_url,
      // The picture of a named photographer is credited to the photographer and to the collection.
      credit: !i.credit || /^wellcome collection$/i.test(i.credit) ? 'Wellcome Collection' : `${i.credit}, Wellcome Collection`,
    })),
  };
}

function main(): void {
  const { items, unreadable } = loadJsonFolder<Image>('wellcome', join(RAW, 'museums', 'wellcome', 'metadata'), slim, 2);
  // The work file of an older version of this tool has no picture numbers, and the kinds would be decided without them.
  if (items.length && !items.some((i) => i.data?.number)) throw new Error('wellcome: the work file has no picture numbers; run again with EGYPT_FRESH=1');
  const manifest = manifestFor(['museums/wellcome/images/']);
  const run = new ObjectRun({
    key: 'wellcome', source: 'source/wellcome-collection', holder: 'holder/wellcome', by: 'ingest/objects-wellcome',
    creditName: 'Wellcome Collection', at: harvestMonth(manifest.values()),
  });
  const works = new Map<string, Image[]>();
  for (const { data } of items) {
    if (!data?.id || !data.work?.id) { run.leftOut('not a record'); continue; }
    works.set(data.work.id, [...(works.get(data.work.id) ?? []), data]);
  }
  for (const id of [...works.keys()].sort()) {
    const images = works.get(id)!.sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!aboutEgypt(images[0].work.title, images[0].work.subjects)) { run.leftOut('the work does not name Egypt'); continue; }
    run.add(mapWellcome(images, manifest));
  }
  if (unreadable.length) console.log(`wellcome: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
