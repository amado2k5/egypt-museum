// A label in plain English letters (D347).
//
// The gazetteers and the library catalogues write Arabic names in a scholar's alphabet: "Abū al Maţāmīr al Baḩrī", "ʻAbd al-ʻAzīz Qūṣī". A visitor from
// that town would not know its name on the page, and the museum's own texts write "Abd al-Aziz". So the label of a record gets the plain letters, and the
// scholar's form stands among the names. The id does not change, and the search finds both. Titles of works in Arabic follow the same rule.
//
// Letters of other languages stay: "Evliya Çelebi", "Jean-François Champollion", "Şehzade Ali Vâsib". A name that is Turkish or French in the source although
// its bearer was an Egyptian ("Halil Mutran") is put right by hand in schema/record-fixes.json (labels).

/** The classes whose labels are written in plain letters. An object keeps the title of its museum, a sign its transliteration. */
const PLAIN = new Set(['place', 'person', 'monument', 'group', 'holder', 'topic', 'event', 'work', 'state']);

/** Letters that only a transliteration of Arabic uses: long vowels, points below, the two breathings. */
const SCHOLAR = /[\u0101\u012b\u016b\u0304\u0323\u02bb\u02bc\u02be\u02bf]/;
/** The cedillas of the gazetteer (ḩ ḑ ţ z̧), which Turkish and French do not have; "ş" alone may be Turkish. */
const GAZETTEER = /[hdtzHDTZ]\u0327/;
const SEVERAL: [RegExp, string][] = [
  [/s\u030c/g, 'sh'], [/S\u030c/g, 'Sh'], [/g\u0307/g, 'gh'], [/G\u0307/g, 'Gh'], [/h[\u032e\u0331]/g, 'kh'], [/H[\u032e\u0331]/g, 'Kh'],
  [/t\u0331/g, 'th'], [/T\u0331/g, 'Th'], [/d\u0331/g, 'dh'], [/D\u0331/g, 'Dh'], [/g\u030c/g, 'j'], [/G\u030c/g, 'J'], [/at\u0308/g, 'a'], [/\u0131(?=\u0304)/g, 'i'],
];
const MARKS = /[\u0300-\u0302\u0304\u0323\u0327\u0331\u0332\u032e\u0307\u030c\u034f]/g;

/** Marks on the names of Egypt's villages in the lists of several mappers: "Nag‘ el-Shatb", "Batn-Ihrît", "Izbat al Marsá". */
const VILLAGE = /[\u2018\u2019]|[aiuoAIUO]\u0302|a\u0301|[sS]\u0327/;

/** An ayn at the start of a word that was typed as an apostrophe: "'Abd Allah", "Ibn 'Asakir". Not a phrase in quotation marks: "named 'supreme qadi' by the caliph". */
function typedAyn(label: string): boolean {
  return /(?<![\p{L}\d.,?!)])'\p{L}/u.test(label) && !/(?<!\p{L})'(?!\p{Lu}[^']*\bal-)\p{L}[^\s']*\s.*'(?!\p{L})/u.test(label);
}

/** True for a label in the letters of a scholar's transliteration of Arabic. */
export function isScholarly(cls: string, label: string): boolean {
  const d = label.normalize('NFD');
  return SCHOLAR.test(d) || GAZETTEER.test(d) || (cls === 'place' && VILLAGE.test(d)) || (cls === 'person' && /[\u2018\u2019]/.test(d)) || (/^(?:monument|group|topic)$/.test(cls) && /\p{L}\u2018\p{L}/u.test(d)) || typedAyn(label);
}

/** The order of a library catalogue, "Hayb, Aḥmad Fawzī", turned round: "Ahmad Fawzi Hayb". A title or a place after the comma stays where it is. */
export function inOrder(label: string): string {
  const m = /^([^,]+), ([^,]+),?$/.exec(label);
  return m && /^[\u02bb\u02bf]?\p{Lu}/u.test(m[2]!) && !/\b(?:bishop|metropolitan|pope|earl|viscount|baron|count|lord|son|priest|king|queen|wife|jr)\b/i.test(m[2]!) ? `${m[2]} ${m[1]}` : label;
}

/** "‘Izbat Maḩmūd Thābit" gives "Izbat Mahmud Thabit", "Abū Za‘bal" gives "Abu Za'bal": an ayn or a hamza inside a word stays as an apostrophe. */
export function plainLetters(label: string): string {
  let d = label.normalize('NFD');
  for (const [from, to] of SEVERAL) d = d.replace(from, to);
  return d.replace(MARKS, '').normalize('NFC')
    .replace(/[\u2018\u2019\u02bb\u02bc\u02be\u02bf]/g, "'")
    .replace(/(?<![\p{L}\d])'(?=\p{L})/gu, '').replace(/(?<=\p{L})'(?![\p{L}\d])/gu, '')
    .replace(/(?<=\p{L})'{2,}(?=\p{L})/gu, "'").replace(/ {2,}/g, ' ').trim();
}

type Name = { t: string; lang?: string; type?: string; s?: number };
/** Gives a record its plain label in place; the scholar's form goes to the names, and a variant that says the same as the new label goes. */
export function plainLabel(rec: Record<string, unknown>): void {
  const cls = String(rec.id).split('/')[0]!, label = rec.label;
  if (typeof label !== 'string' || !PLAIN.has(cls) || !isScholarly(cls, label)) return;
  const plain = plainLetters(cls === 'person' && SCHOLAR.test(label.normalize('NFD')) ? inOrder(label) : label);
  if (!plain || plain === label) return;
  rec.label = plain;
  const names = ((rec.names as Name[] | undefined) ?? []).filter((n) => !(n.type === 'variant' && n.t === plain) && !(n.t === label && n.type === 'variant'));
  names.push({ t: label, lang: 'ar-Latn', type: 'variant', s: 0 });
  rec.names = names;
}
