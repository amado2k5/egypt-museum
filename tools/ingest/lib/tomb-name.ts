// The owner of a tomb that the source labels with its number only. Wikidata's "TT263" has no statement of an owner, and the
// category of its pictures is "Tomb of Piay TT263". The name is taken only when the number in the category is the number in
// the label, and when it names somebody.
const NUMBER = /^([A-Z]{2,3}) ?(\d+[A-Za-z]?)$/;
const NOBODY = /\b(?:unnamed|unknown|anonymous|unidentified|uninscribed)\b|^Tomb of (?:the|an?) /i;

/** "Tomb of Piay" from the label "TT263" and the category "Tomb of Piay TT263" or "Tomb of Amenemhat and Neferu (MMA 202)". */
export function tombNameIn(label: string, category: string | undefined): string | undefined {
  const own = NUMBER.exec(label);
  const m = /^(Tomb of \S.*?),? \(?([A-Z]{2,3}) ?(\d+[A-Za-z]?)\)?$/.exec(category ?? '');
  if (!own || !m || NOBODY.test(m[1]!)) return undefined;
  return own[1] === m[2] && own[2]!.toLowerCase() === m[3]!.toLowerCase() ? m[1] : undefined;
}
