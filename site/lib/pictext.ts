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
  [/,?\s*\bRP-[A-Z]-[A-Z0-9-]+/g, ''], [/\s*\bLCCN\s?\d+/g, ''],
  [/\s*-\s*Google Art Project\b/g, ''],
  [/\.(?:jpe?g|png|tiff?)\s*$/i, ''],
  [/https?:\/\/\S+/g, ''],
  [/([a-zé)])\.([A-Z])/g, '$1. $2'],
];

export function pictureText(text: string): string {
  let t = text;
  for (const [cut, by] of CUTS) t = t.replace(cut, by);
  return t.replace(/\s+/g, ' ').replace(/\s+([.,;])/g, '$1').replace(/[\s,;:/-]+$/, '').trim();
}

/** The label and the description of a picture record, cleaned; an empty result falls back to the other text. */
export function cleanPicture(label: string, desc: string | undefined): { label: string; desc?: string } {
  const l = pictureText(label);
  const d = desc === undefined ? undefined : pictureText(desc);
  return { label: l || d || label, ...(d ? { desc: d } : {}) };
}
