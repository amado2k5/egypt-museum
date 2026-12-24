// The one-line description of a record, taken from a longer text of its source.

// A full stop after one of these does not end a sentence: "(r. 656–661)", "Ahmad b. Tulun", "ca. 1150", "St. Mark".
const SHORT = /(?:^|[\s(\[‘“"])(?:[a-z]|[A-Z]|ca|cf|ch|co|dr|ed|eds|esp|et al|fl|ibid|jr|lit|messrs|mr|mrs|ms|mt|no|nos|op|pl|pp|prof|rev|sr|st|ste|trans|vol|vols|vs|viz|i\.e|e\.g|b\.c|a\.d|a\.h|c\.e|b\.c\.e)$/i;
const LONGEST = 300;

/** The first whole sentence of a text. One that is longer than 300 letters is cut where a clause ends (else after a
 * word) and ends with "…", so that no reader takes the cut for the end of the thought. */
export function firstSentence(text: string): string {
  const plain = text.replace(/\s*\{cite:[^}]*\}/g, '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  let depth = 0;
  let end = -1;
  for (let i = 0; i < plain.length; i++) {
    const c = plain[i]!;
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth) depth--;
    if (depth || i < 24 || !/[.!?]/.test(c)) continue;
    const close = /^["'”’)]*/.exec(plain.slice(i + 1))![0].length;
    const next = plain[i + 1 + close];
    if (next !== undefined && next !== ' ') continue;
    if (c === '.' && SHORT.test(plain.slice(0, i))) continue;
    end = i + 1 + close;
    break;
  }
  if (end > 0 && end <= LONGEST) return plain.slice(0, end);
  if (plain.length <= LONGEST) return plain;
  const head = plain.slice(0, LONGEST);
  const clause = Math.max(head.lastIndexOf('; '), head.lastIndexOf(' — '), head.lastIndexOf(': '));
  const cut = clause >= 80 ? clause : head.lastIndexOf(' ');
  return `${head.slice(0, cut).replace(/[\s,;:—–-]+$/, '')} …`;
}
