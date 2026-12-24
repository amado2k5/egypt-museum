// Maps the free-text licence strings of the harvest to this museum's licence classes (schema/licences.json).
// A string that maps to no class is 'unknown', and unknown material is never copied.

export type Licence = { cls: string; version?: string; copy: boolean };

const COPY = new Set(['pd', 'cc0', 'cc-by', 'cc-by-sa', 'ogl', 'odbl', 'official', 'open-attribution']);

export function normaliseLicence(raw: string | undefined | null): Licence {
  const s = (raw ?? '').trim();
  const l = s.toLowerCase();
  const done = (cls: string, version?: string): Licence => ({ cls, ...(version ? { version } : {}), copy: COPY.has(cls) });
  if (!l) return done('unknown');
  // "Not in copyright" is a statement of the public domain. It comes first, because the words "in copyright" are in it.
  if (/\bnot in copyright\b/.test(l)) return done('pd');
  // Restrictions come first: they win over any open words in the same string.
  if (/\bnc\b|non-?commercial|\bnd\b|no ?deriv/.test(l)) return done('nc');
  if (/may be in copyright|read and cite|never republish|in copyright|all rights reserved/.test(l)) return done('read-only');
  if (/public domain in egypt/.test(l)) return done('egypt-pd');
  if (/link[- ]only/.test(l)) return done('link-only');
  const ver = /(\d\.\d)/.exec(l)?.[1];
  if (/cc0|creative commons zero|public domain dedication/.test(l)) return done('cc0', '1.0');
  if (/cc[- ]by[- ]sa|attribution[- ]sharealike|share ?alike/.test(l)) return done('cc-by-sa', ver);
  if (/cc[- ]by|creative commons attribution|attribution \d/.test(l)) return done('cc-by', ver);
  if (/odbl|open database licen[cs]e/.test(l)) return done('odbl', '1.0');
  if (/\bogl\b|open government licen[cs]e|open parliament licen[cs]e|open-government/.test(l)) return done('ogl', ver);
  if (/official document|excluded (?:from protection )?by egyptian law|treaty text/.test(l)) return done('official');
  if (/copernicus/.test(l)) return done('open-attribution');
  if (/public domain|^pd\b|pdm|no restrictions|no known copyright|copyright expired|gov-work|government work|pd-/.test(l)) return done('pd');
  return done('unknown');
}
