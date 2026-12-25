// A father by adoption and a father whom the source calls disputed.
//
// Hadrian was the son of Trajan by adoption alone, and Elagabalus only said that Caracalla was his father. Wikidata
// keeps that in two qualifiers of the statement "father"; without them the page would say "Child of" and no more.
// The ids were read from the entities of the emperors on 25 December 2026.
/** The values of "kinship to subject" (P1039) that mean an adoption. */
const ADOPTED = new Set(['Q61740757']);
/** The value of "nature of statement" (P5102) that means "disputed". */
const DISPUTED = 'Q18912752';

/** The mark for a parent (`cert` on the relation), or nothing for a plain parent. */
export function parentMark(quals: Record<string, unknown>): 'by adoption' | 'disputed' | undefined {
  if (ADOPTED.has(String(quals.P1039))) return 'by adoption';
  return quals.P5102 === DISPUTED ? 'disputed' : undefined;
}
