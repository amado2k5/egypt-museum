// Slugs: ASCII, lower case, hyphens. Legal on every file system and stable once made.

const MAP: Record<string, string> = {
  ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l', ı: 'i', þ: 'th', ð: 'd', ħ: 'h',
  ꜣ: 'a', ꜥ: 'a', ʿ: '', ʾ: '', ʻ: '', ʼ: '', '’': '', '‘': '', "'": '', '`': '', ʹ: '', ʺ: '',
};

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;

/** Turns any label into a slug. Returns '' when nothing usable is left (for example a label in Arabic only). */
export function slugify(label: string, max = 72): string {
  let t = label.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  t = Array.from(t, (ch) => MAP[ch] ?? MAP[ch.toLowerCase()] ?? ch).join('');
  t = t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (t.length > max) {
    const cut = t.slice(0, max);
    const at = cut.lastIndexOf('-');
    t = at > max / 2 ? cut.slice(0, at) : cut;
  }
  if (RESERVED.test(t)) t += '-0';
  return t;
}

/** True when the slug is legal: what `slugify` can produce and nothing else. */
export function isSlug(s: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 96 && !RESERVED.test(s);
}
