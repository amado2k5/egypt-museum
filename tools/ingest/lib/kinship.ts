// A father by adoption, and a parent of whom the source is not sure.
//
// Hadrian was the son of Trajan by adoption alone, and Elagabalus only said that Caracalla was his father. That
// Akhenaten was the father of Tutankhamun is "possibly" for Wikidata. It keeps these words in qualifiers of the
// statement "father"; without them the page would say "Child of" and no more.
// The ids and their words were read from the entities on 25 December 2026.
/** The values of "kinship to subject" (P1039) that mean an adoption: adoptive father, adoptive mother. */
const ADOPTED = new Set(['Q61740757', 'Q61740758']);
/** The words of doubt of "sourcing circumstances" (P1480) and of "nature of statement" (P5102). */
const DOUBT = new Map([
  ['Q18912752', 'disputed'], ['Q30230067', 'possibly'], ['Q18122778', 'presumably'], ['Q56644435', 'probably'], ['Q32188232', 'allegedly'],
]);

/** The word of doubt on a statement, or nothing. P1480 can have more than one value: the first known word counts. */
export function doubtOf(quals: Record<string, unknown>): string | undefined {
  for (const p of ['P1480', 'P5102']) for (const v of [quals[p]].flat()) {
    const word = DOUBT.get(String(v));
    if (word) return word;
  }
  return undefined;
}

/** The mark for a parent (`cert` on the relation), or nothing for a plain parent. */
export function parentMark(quals: Record<string, unknown>): string | undefined {
  return isAdoption(quals) ? 'by adoption' : doubtOf(quals);
}

/** True for a parent by adoption. The source ranks him below the natural father; the page names both. */
export function isAdoption(quals: Record<string, unknown>): boolean {
  return ADOPTED.has(String(quals.P1039));
}
