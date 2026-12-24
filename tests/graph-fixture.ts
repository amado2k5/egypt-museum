// A small invented graph for the graph service tests. No record here is a record of the museum: the names are
// made up so that no test depends on `data/`. It has every shape that the projection, the sync and the Worker
// handle: a succession chain, a family, a findspot with a way upward, parallel edges, classes that are not loaded,
// and labels with diacritics.
import type { Rec, Rel } from '../tools/ingest/lib/types.ts';

const SRC = [{ id: 'source/test-notes' }];
const PROV = { by: 'test/fixture', v: 1 };

function rec(id: string, kind: string, label: string, extra: Partial<Rec> = {}): Rec {
  return { id, kind, label, src: SRC, prov: PROV, imp: 3, ...extra };
}
const y = (year: number) => ({ y: year });

/** The fixture as a fresh list. A test may change its copy. */
export function fixture(): Rec[] {
  const rel = (...edges: Rel[]): Rel[] => edges;
  return [
    // Chapters: a chain of three.
    rec('period/first-age', 'chapter', 'The First Age', { imp: 1, start: y(-3000), end: y(-2000) }),
    rec('period/second-age', 'chapter', 'The Second Age', { imp: 1, start: y(-2000), end: y(-1000), rel: rel(['follows', 'period/first-age']) }),
    rec('period/third-age', 'chapter', 'The Third Age', { imp: 1, start: y(-1000), end: y(-1), rel: rel(['follows', 'period/second-age']) }),
    rec('reach/upper-river', 'reach', 'The Upper River', { imp: 1 }),
    rec('state/house-of-reeds', 'dynasty', 'House of Reeds', { imp: 2, rel: rel(['in_period', 'period/second-age', { s: 0 }]) }),
    rec('topic/keeper-of-the-seal', 'office', 'Keeper of the Seal'),

    // A ruling family: three rulers in succession, a queen, a child with two parents.
    rec('person/hor-aha', 'person', 'Ḥor-Aḥa the Elder', {
      imp: 1, start: y(-1900), end: y(-1850),
      rel: rel(['ruler_of', 'state/house-of-reeds', { from: -1880, to: -1850, s: 0 }], ['in_period', 'period/second-age', { s: 0, by: 'date' }]),
    }),
    rec('person/meret', 'person', 'Meret', { imp: 2, rel: rel(['spouse_of', 'person/hor-aha'], ['in_period', 'period/second-age']) }),
    rec('person/sened', 'person', 'Sened', {
      imp: 2, start: y(-1870), end: y(-1820),
      rel: rel(['successor_of', 'person/hor-aha'], ['child_of', 'person/hor-aha', { role: 'father' }], ['child_of', 'person/meret', { role: 'mother' }],
        ['ruler_of', 'state/house-of-reeds', { from: -1850, to: -1820 }], ['in_period', 'period/second-age']),
    }),
    rec('person/teti-ankh', 'person', 'Teti-ankh', {
      start: y(-1840), end: y(-1790),
      rel: rel(['successor_of', 'person/sened'], ['child_of', 'person/sened', { role: 'father' }], ['in_period', 'period/second-age'],
        // The same office twice, in two terms: two relationships between the same two records.
        ['held_office', 'topic/keeper-of-the-seal', { from: -1825, to: -1822 }], ['held_office', 'topic/keeper-of-the-seal', { from: -1821, to: -1820 }]),
    }),
    rec('person/al-aziz-scribe', 'person', 'Al-ʿAzīz the Scribe', { own: 'im', rel: rel(['in_period', 'period/third-age']) }),

    // Places: a governorate, a district, a city, two villages.
    rec('place/reed-governorate', 'governorate', 'Reed Governorate', { imp: 2, geo: [26.1, 32.7], rel: rel(['on_reach', 'reach/upper-river']) }),
    rec('place/reed-district', 'district', 'Reed District', { rel: rel(['located_in', 'place/reed-governorate']) }),
    rec('place/reedtown', 'city', 'Reedtown', { geo: [26.2, 32.8], rel: rel(['located_in', 'place/reed-district']) }),
    rec('place/kom-al-ahmar-east', 'village', 'Kom al-Ahmar East', { rel: rel(['located_in', 'place/reed-district']) }),
    rec('place/kom-al-ahmar-west', 'village', 'Kom al-Ahmar West', { rel: rel(['located_in', 'place/reed-district']) }),

    // Monuments, a holder and objects: a findspot with a way upward.
    rec('monument/reed-necropolis', 'necropolis', 'Reed Necropolis', { rel: rel(['located_in', 'place/kom-al-ahmar-east']) }),
    rec('monument/tomb-of-sened', 'tomb', 'Tomb of Sened', { rel: rel(['part_of', 'monument/reed-necropolis'], ['commissioned_by', 'person/sened']) }),
    rec('holder/reed-museum', 'museum', 'Reed Museum', { imp: 2, rel: rel(['located_in', 'place/reedtown']) }),
    rec('object/stela-of-sened', 'stela', 'Stela of Sened', {
      rel: rel(['found_at', 'monument/tomb-of-sened'], ['held_by', 'holder/reed-museum', { from: 1905 }], ['made_in', 'place/kom-al-ahmar-east'],
        ['depicts', 'person/sened'], ['in_period', 'period/second-age']),
    }),
    rec('object/loose-bead', 'bead', 'Loose bead', { rel: rel(['in_period', 'period/third-age']) }),

    // Classes that are never loaded, and an edge to one of them.
    rec('source/test-notes', 'dataset', 'Test notes', { imp: 2 }),
    rec('media/test-picture', 'image', 'A picture'),
    rec('sign/a1', 'sign', 'A1'),
    rec('work/book-of-reeds', 'book', 'Book of Reeds', { rel: rel(['about', 'state/house-of-reeds'], ['inscribed_with', 'sign/a1']) }),
  ];
}

/** The predicates that the fixture may use, in the order of schema/predicates.json. Tests pass it to `project`. */
export const PREDICATES = [
  'located_in', 'part_of', 'on_reach', 'in_period', 'follows', 'successor_of', 'ruler_of', 'held_office', 'child_of', 'spouse_of',
  'commissioned_by', 'about', 'depicts', 'held_by', 'found_at', 'made_in', 'inscribed_with',
];

/**
 * Questions about the fixture, one or more for each endpoint of the graph Worker, as paths without the prefix.
 * tests/graph-live.test.js asks each of them of the stand-in database and of a real Neo4j and compares the answers.
 */
export const QUESTIONS = [
  '/search?q=sen',
  '/search?q=%E1%B8%A4or',
  '/search?q=KOM%20al-Ahmar',
  '/search?q=the',
  '/search?q=zz',
  '/neighbours?id=person/sened',
  '/neighbours?id=person/sened&limit=1',
  '/neighbours?id=period/second-age&limit=3',
  '/neighbours?id=topic/keeper-of-the-seal',
  '/neighbours?id=person/nobody',
  '/path?from=person/teti-ankh&to=person/hor-aha',
  '/path?from=person/al-aziz-scribe&to=object/loose-bead',
  '/path?from=person/meret&to=holder/reed-museum',
  '/path?from=reach/upper-river&to=person/al-aziz-scribe',
  '/path?from=person/meret&to=person/nobody',
  '/lineage?id=person/sened',
  '/lineage?id=person/hor-aha&dir=forward',
  '/lineage?id=period/third-age&dir=back',
  '/lineage?id=object/loose-bead',
  '/provenance?id=object/stela-of-sened',
  '/provenance?id=holder/reed-museum',
  '/provenance?id=person/meret',
  '/provenance?id=object/nothing',
];
