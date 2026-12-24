// The words of a picture, for its caption and its alt text. The files of Commons carry the card of the catalogue in
// their names and descriptions: shelf marks, "Title:", "1 photographic print : albumen", a note on who sharpened the
// scan. A visitor who hears the page read aloud needs what the picture shows, and nothing else. The record keeps the
// full text of its source; only the page is cleaned.

const CUTS: [RegExp, string][] = [
  [/&amp;/g, '&'], [/&quot;/g, '"'], [/&#0?39;/g, '’'],
  [/^Title:\s*/i, ''],
  [/\s*Abstract\/medium:.*$/is, ''],
  [/^IdentificatieTitel\(s\):\s*/, ''], [/\s*Objecttype:.*$/s, ''],
  [/\s*\(titel op object\)/g, ''],
  [/\s*Digitally enhance.*$/is, ''],
  [/^Free download under CC Attribution.*$/is, ''],
  // Form texts of the photo contests, of the libraries and of the upload tools: they say how a file came to Commons.
  [/^This work was uploaded within an activity of .*$/is, ''],
  [/^This is (?:a photo of a monument in \w+ identified by the ID|an image with the theme\b).*$/is, ''],
  [/^Title from item\.;.*$/is, ''], [/^Langue\s*:.*$/is, ''], [/^\*?\s*\[Grandeur naturelle\]$/i, ''],
  [/^Identifier:\s*\S+\s*\(find matches\).*$/is, ''],
  [/^Note: For documentary purposes the original description has been retained\..*?separately from the original description\.\s*/is, ''],
  [/^Lantern Slide Collection:.*?\bView \d+:\s*/is, ''],
  [/^Description de l['’]Égypte,? ou,? Recueil des observations et des recherches\b.*$/is, ''],
  [/\ben:(?=[A-Z])/g, ''],
  [/,?\s*\bRP-[A-Z]-[A-Z0-9-]+/g, ''], [/\s*\bLCCN\s?\d+/g, ''],
  [/\s*-\s*Google Art Project\b/g, ''],
  [/\.(?:jpe?g|png|tiff?)\s*$/i, ''],
  // The card of a museum or a library, run together: "Cairo. Sharia KamelCreator: L. & H.Format original: ...".
  [/^Catalog #:.*?\b(?:Title|Description)\s*:\s*/is, ''],
  [/\s*(?:Author\/creator|Creator|Format original|Shelfmark|Dating|Subject \(\w+\)|Physical description|Additional Information)\s*:.*$/is, ''],
  [/\s*Complete indexed photo collection at\b.*$/is, ''], [/\s*Help us map this image\b.*$/is, ''],
  [/,?\s*T\. H\. McAllister\b.*$/is, ''], [/[.,]?\s*(?:This slide colored by|Brooklyn Museum Archives)\b.*$/is, '.'],
  // The number of the camera, of the scan, of the upload or of the shelf, which stands in the name of the file.
  [/[-–,(\s]*\b(?:\d{8}-)?(?:DSCF?|DSCN|IMG|CAM|SAM|GOPR|FB IMG)[-_ ]?\d{3,}(?:[-_ ]\d+)*(?: (?:copy|crop))?\b\)?/g, ''],
  [/\s*\(\d{7,}(?:\s\w+)?\)/g, ''], [/\s*\(\d{5,6}\)$/, ''], [/\s+20\d\d-\d\d-\d\d[a-z]?$/, ''], [/-gradient$/, ''], [/\s*\b20[0-2]\d[01]\d[0-3]\d[ _-]\d{6}\b/g, ''],
  [/,?\s*\basset [A-Za-z0-9]{16,}/g, ''], [/\s*-\s*btv1b\w+/g, ''], [/\s*-\s*DPLA\s*-\s*[0-9a-f]{20,}/g, ''],
  [/\s*\b(?:MET DP\d+|Wellcome [A-Z]\d{5,}\w*|TMnr \d+|LOC matpc\.\d+)/g, ''], [/^COLLECTIE TROPENMUSEUM\s+/, ''],
  [/^KITLV [A-Z]\d+ - /, ''], [/,?\s*\b(?:KITLV|GDE|SFA|BAP|NGA)\s?\d{4,}/g, ''], [/\s*\((?:NYPL|NBY) [^)]*\)/g, ''],
  [/(?:\s*-\s*front(?: edited)?)?\s*-\s*TIMEA\b/g, ''], [/^Flickr - .+? - /, ''], [/\s*\((?:MogyShots|js)\)/g, ''],
  [/https?:\/\/\S+/g, ''],
  [/([a-zé)])\.([A-Z])/g, '$1. $2'],
];

export function pictureText(text: string): string {
  let t = text;
  for (const [cut, by] of CUTS) t = t.replace(cut, by);
  return t.replace(/\s+/g, ' ').replace(/\s+([.,;])/g, '$1').replace(/[\s,;:/-]+$/, '').trim();
}

/**
 * True when a text is the raw name of a file: "HatshepsutStatuette MuseumOfFineArtsBoston", "121012-N-WO496-004",
 * "blue-mosque-bradybd". A visitor learns nothing from it, and a screen reader spells it letter by letter.
 */
export function isFileName(text: string): boolean {
  const t = text.trim();
  // The number of a tomb is its name.
  if (/^[A-Z]{1,3} ?\d{1,3}[A-Za-z]?$/.test(t)) return false;
  if (!/\p{L}{3}/u.test(t) || /_/.test(t) || /\.(?:jpe?g|png|tiff?|svg|webp|gif)\b/i.test(t)) return true;
  if (/, image \d{3,}$/.test(t)) return true;
  const tokens = t.split(/\s+/);
  // Words that were joined to one: two joins in a token, or one in a name that is one token.
  const joins = (w: string) => (w.match(/\p{Ll}\p{Lu}/gu) ?? []).length;
  if (tokens.length <= 6 && tokens.some((w) => joins(w) >= 2 || /\d{6,}/.test(w) || /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]+(?:-[A-Z0-9]+){2,}$/.test(w))) return true;
  if (tokens.length > 1) return false;
  return joins(t) > 0 || /\p{L}\d|\d\p{L}/u.test(t) || /^\p{Ll}/u.test(t) || (t.match(/-/g) ?? []).length > 1;
}

/** The words that a file name is made of, when they are plain words: "AbuQirBay" gives "Abu Qir Bay". Else empty. */
export function wordsOfFileName(name: string): string {
  const words = name.replace(/\.[a-z]{3,4}$/i, '').replace(/([\p{Ll}])([\p{Lu}])/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/[_\-,]+/g, ' ').replace(/(\p{L})\d{1,2}(?=\s|$)/gu, '$1').replace(/\s+\d{1,3}$/, '').replace(/\s+/g, ' ').trim();
  const plain = words.split(' ').every((w) => /^(?:\p{L}+['’]?\p{L}*\.?|\(\p{L}+\)|1[5-9]\d\d|20\d\d|of|the)$/u.test(w) && (w.length > 1 || w === 'a'))
    && /\p{L}{4}/u.test(words) && /\s/.test(words);
  return plain ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

/** The first sentence of a text, for a caption: not longer than about two lines. */
function firstSentence(text: string): string {
  const s = /^.{12,}?[.!?](?=\s+\p{Lu}|$)/su.exec(text)?.[0] ?? text;
  if (s.length <= 160) return s.replace(/\.$/, '');
  return `${s.slice(0, 150).replace(/\s+\S*$/, '').replace(/[,;:.]+$/, '')}…`;
}

/**
 * The label and the description of a picture record, cleaned; an empty result falls back to the other text. A label
 * that is a raw file name gives way to the first sentence of the description, or to its own words when they are plain.
 * `unnamed` says that neither has words: the caller then uses the name of the record that the picture shows.
 */
export function cleanPicture(label: string, desc: string | undefined): { label: string; desc?: string; unnamed?: true } {
  const l = pictureText(label).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  let d = desc === undefined ? undefined : pictureText(desc);
  if (d && isFileName(d)) d = wordsOfFileName(d);
  if (l && !isFileName(l)) return { label: l, ...(d ? { desc: d } : {}) };
  // A description of one word ("Egypt") says less than the words of the name.
  const name = (d && /\s/.test(d) ? firstSentence(d) : '') || wordsOfFileName(l) || d || '';
  return name ? { label: name, ...(d ? { desc: d } : {}) } : { label: l || label, unnamed: true };
}
