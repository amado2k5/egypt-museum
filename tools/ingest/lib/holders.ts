// The kind of a collection that holds an object, from the words that name it.
//
// Wikidata says with "collection" (P195) and "location" (P276) which museum, library or collection holds an
// object. Many of these are not in the harvest of Egypt (the Louvre, the museum of Geneva): only their label and
// the labels of their types are. That is enough for a small record, so that an object can name where it is now.

const COLLECTION = /\b(?:collections?|departments?|funds?|fonds)\b/i;
const LIBRARY = /librar|biblioth/i;
const MUSEUM = /\bmuseums?\b|\bmus[ée]e\b|\bmuseo\b|\bgaller(?:y|ies)\b/i;
const ARCHIVE = /\barchives?\b/i;

/**
 * The kind of holder that a label and the labels of its types name, or undefined when neither says that it is a
 * museum, a library, an archive or a collection.
 */
export function holderKind(label: string, types: string[]): 'museum' | 'library' | 'archive' | 'collection' | undefined {
  const t = types.join(' | ');
  if (COLLECTION.test(label)) return 'collection';
  if (COLLECTION.test(t) && !MUSEUM.test(t) && !LIBRARY.test(t)) return 'collection';
  if (LIBRARY.test(label)) return 'library';
  if (MUSEUM.test(label)) return 'museum';
  if (MUSEUM.test(t)) return 'museum';
  if (LIBRARY.test(t)) return 'library';
  return ARCHIVE.test(label) || ARCHIVE.test(t) ? 'archive' : undefined;
}

/** One object at one holder: "holder/aic|82.1972". Case and spaces do not count. */
export function inventoryKey(holder: string, n: string): string {
  return `${holder}|${n.toLowerCase().replace(/\s+/g, '')}`;
}
