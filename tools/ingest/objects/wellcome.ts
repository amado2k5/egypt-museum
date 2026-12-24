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
  work: { id: string; title?: string; subjects: string[]; genres: string[]; makers: string[] };
};

const slim = (d: any): Image => ({
  id: d.id, licence: d.locations?.[0]?.license?.label, credit: d.locations?.[0]?.credit,
  work: {
    id: d.source?.id, title: d.source?.title,
    subjects: (d.source?.subjects ?? []).map((s: any) => s.label).filter(Boolean),
    genres: (d.source?.genres ?? []).map((g: any) => g.label).filter(Boolean),
    makers: (d.source?.contributors ?? []).map((c: any) => c.agent?.label).filter(Boolean),
  },
});

const EGYPT = /\begypt(?:ian|ians|ology)?\b|\bcairo\b|\bnile\b|\bpyramids?\b|\bsphinx\b|\bmumm(?:y|ies)\b|\bpharaohs?\b|\bkarnac?k?\b|\bluxor\b|\bphilae\b|\bg[iî]zeh?\b|\bg[iî]za\b|\bsuez\b|\bsinai\b|\bnubian?\b|\bhieroglyph|\bcoptic\b|\bcopts\b|\bptolem(?:y|ies|aic)\b|\bcleopatra\b|\bosiris\b|\bpapyr(?:us|i)\b|\bobelisks?\b|\bdendera\b|\bedfu\b|\babu simbel\b|\baswan\b|\bassouan\b|\brosetta\b|\bdamietta\b|\bmamelukes?\b|\bmamluks?\b|\bkhedive\b|\balexandria[,(] ?egypt\b|\bthebes, egypt\b|\bmemphis, egypt\b|\bcanopic\b|\bfellah(?:in|een)?\b/i;

/** True when the words of a work name Egypt or an Egyptian place or thing. */
export function aboutEgypt(title: string | undefined, subjects: string[]): boolean {
  // The Egyptian Hall was a show hall in Piccadilly, London. A handbill for a show there is not about Egypt.
  const plain = (t: string) => t.replace(/Egyptian Hall/gi, ' ');
  return EGYPT.test(plain(title ?? '')) || subjects.some((s) => EGYPT.test(plain(s)));
}

const TECHNIQUE = /\b(?:lithographs?|chromolithographs?|engravings?|etchings?|photographs?|photogravures?|photoprints?|postcards?|paintings?|drawings?|watercolou?rs?|woodcuts?|aquatints?|mezzotints?|prints?|collotypes?|gouaches?|halftones?|linocuts?|screenprints?|pen and ink|chalk|crayon|pencil|stipple|distemper|tempera|woodburytypes?|daguerreotypes?|calotypes?|stereographs?|posters?|silhouettes?|tracings?)\b/i;

/** True for a sentence that begins with a technique: "Coloured lithograph by Louis Haghe, 1849". */
function saysTechnique(sentence: string): boolean {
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

export function mapWellcome(images: Image[], manifest: Map<string, { source_url?: string }>): ObjIn {
  const w = images[0].work;
  const { shows, made } = splitTitle(w.title ?? '');
  const year = /\b(1[4-9]\d\d|20[0-2]\d)\b/.exec(made)?.[1];
  const technique = made.split(/\s+(?:by|after)\s+/i)[0].replace(/,\s*\d{4}.*$/, '').trim();
  return {
    sid: w.id, url: `https://wellcomecollection.org/works/${w.id}`,
    name: technique || w.genres[0], title: shows, classification: w.genres.join('; '),
    // A work with no technique and no genre is known only by its title ("Limestone canopic jar …").
    kindText: { name: made || w.genres.join('; '), title: made ? undefined : shows, classification: w.genres.join('; ') },
    // The museum's own sentence on how the work was made is the description: "Coloured lithograph by Louis
    // Haghe, 1849, after David Roberts, 1838."
    descText: made || undefined, subjects: w.subjects,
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
  const { items, unreadable } = loadJsonFolder<Image>('wellcome', join(RAW, 'museums', 'wellcome', 'metadata'), slim);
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
