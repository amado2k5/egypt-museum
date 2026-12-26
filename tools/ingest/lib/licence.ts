// Reads what a holder says about the rights in a work, and maps it to a licence class of schema/licences.json.
//
// The order is the rule. First everything that restricts: no commercial use, no changes, all rights reserved, in copyright,
// fair use, "unknown", "may be", and every form of "not public domain". One such word wins over any open word beside it. Only a
// statement without one is read for an open licence. A statement that nobody can read is `unknown`, never an open class.
// Statements in English and in French are read, the rights statements of rightsstatements.org and of Europeana, and the
// addresses of the licences.

export type Licence = { cls: string; version?: string; copy: boolean };

/** The classes whose pictures and texts a tool may copy: the ones with `copy` in schema/licences.json (tests/licence.test.ts compares the two). */
export const COPY: ReadonlySet<string> = new Set(['pd', 'cc0', 'cc-by', 'cc-by-sa', 'ogl', 'official', 'open-attribution', 'no-known-restrictions']);
/** The licences of data alone: the data may be taken into the records under its own terms, a picture or a text may not. */
export const DATA_ONLY: ReadonlySet<string> = new Set(['odbl']);

/** The classes that nobody copies, by the reason. */
const CLOSED = ['egypt-pd', 'read-only', 'link-only', 'nc', 'unknown'];
/** A harvest list may give the class itself in the place of a statement. */
const IDS: ReadonlySet<string> = new Set([...COPY, ...DATA_ONLY, ...CLOSED]);

/** One form for every spelling: small letters without accents; hyphens, underscores, slashes and apostrophes are spaces. */
const plain = (raw: string): string => {
  // What follows the address of a licence ("?ref=chooser") says nothing of the rights.
  let s = raw.replace(/(https?:\/\/[^\s?#]*)[?#]\S*/g, '$1');
  try { s = decodeURIComponent(s); } catch { /* a percent sign that is no code */ }
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s_/\\|+'"’‘`“”«»\p{Pd}]+/gu, ' ').trim();
};

/** "Not in copyright" says that a work is free, with the words of the opposite in it. */
const FREE_OF_COPYRIGHT = /\b(?:(?:not|no longer) (?:in|under|protected by|subject to) copyright|not copyrighted|out of copyright|copyright (?:has |is )?expired|n est plus (?:protegee?|sous droits?)(?: par le droit d auteur)?)\b/g;

const NON_COMMERCIAL = /\bby ?nc|\bnc(?: ?(?:nd|sa))?(?=\b|\d)|\bnon ?commercial|\bno[nt]? (?:for )?commercial|\bpas d utilisations? commerciales?|\b(?:utilisation|usage|fins?|reutilisation)s? (?:non|a but non) (?:commercial|lucrati)|\bnon lucrati|\b(?:personal|private|educational|research|study|editorial|scholarly) (?:use|purposes?|study)\b|\busage (?:prive|personnel|pedagogique|scolaire|editorial)\b|\bnoc nc\b/;
const NO_DERIVATIVES = /\bnd(?=\b|\d)|\bno ?deriv|\bsans deriv|\bpas (?:d oeuvres? derivees?|de modifications?|de travaux derives)|\bno (?:changes|modifications?|adaptations?)\b/;
const NO_KNOWN = /\bno known (?:copyright|rights?|restrictions?|legal)(?: restrictions?)?|\bno copyright restrictions?|\b(?:unaware|not aware) of any (?:copyright|rights?|restrictions?)|\bno restrictions?\b|\baucune? (?:restriction|droits?|protection)[a-z ]{0,30}\bconnue?s?\b|\bpas de (?:restriction|droit)s?[a-z ]{0,30}\bconnue?s?\b|\baucune restriction\b|\bvocab nkc\b|flickr\.com commons usage/;
const UNKNOWN = /\bunknown|\bundetermined|\bnot (?:yet )?(?:been )?(?:evaluated|determined|established|verified|checked|known|clear)\b|\bunclear|\buncertain|\bunsure|\binconnue?s?\b|\bindeterminee?s?\b|\bincertaine?s?\b|\bnon (?:evalue|determine|verifie|renseigne|precise)|\ba verifier\b|\bvocab (?:und|cne)\b|\?/;
const NOT_FREE = /\bnot (?:\w+ ){0,3}?public domain|\b(?:no longer|never|isn t) (?:\w+ ){0,3}?public domain|\bnon public domain|\b(?:pas|n est plus|non) (?:\w+ ){0,3}?domaine public|\bpublic domain (?:status )?(?:not|no)\b/;
const MAY_BE = /\b(?:may|might|could) (?:not )?(?:still )?be\b|\bpossibly|\bprobably|\bperhaps|\bpresumed|\bpeut ?etre|\bpourrai(?:t|ent) etre|\bprobablement|\bsans doute|\bpresumee?\b/;
const RESERVED = /\ball rights reserved|(?<!\bsome )\brights? reserved|(?<!\bcertains )\bdroits? (?:d auteur |de reproduction )?reserves?|\bin copyright|\bunder copyright|\bcopyrighted\b|\bprotected by copyright|\bcopyright (?:protected|restrict)|\bsous (?:copyright|droits?)|\bprotegee?s? par (?:le |un )?(?:droit|copyright)|\bfair (?:use|dealing)|\busage equitable|\butilisation equitable|\bcourte citation|\bpermission|\bautorisation|\bread and cite|\bnever republish|\bterms not (?:checked|stated)|\bvocab (?:inc|noc)\b|\bno copyright (?:united states|contractual|other)|\bother known legal restrictions|\bcontractual restrictions|\brr [fpr]\b|\bno (?:copying|reproduction|reuse)\b|\breproduction interdite/;
/** A work that is free in one country, and whose status elsewhere nobody has checked: read and cite. The museum is read everywhere. */
const IN_ONE_COUNTRY = /public domain in (?!the (?:united states|usa?\b|public domain)|united states|usa?\b|its|their|most|many|all|every)[a-z]|domaine public (?:en|au|aux) (?!raison\b|vertu\b|etats unis\b|titre\b|motif\b|usa\b)[a-z]|public domain (?:in )?(?:the )?(?:united states|usa?) only/;

/** The licences of the class `open-attribution`, by name. Each is at least as free as CC BY: any use, changes too, with credit. */
const OPEN_ATTRIBUTION = /\bunicode license(?: v3| 3)?\b|\bunicode licence\b|\bcopernicus sentinel data\b/;

/** What a statement says of the rights, as a class. */
export function normaliseLicence(raw: string | undefined | null): Licence {
  const l = plain(raw ?? '');
  const done = (cls: string, version?: string): Licence => ({ cls, ...(version ? { version } : {}), copy: COPY.has(cls) });
  if (!l) return done('unknown');
  const id = (raw ?? '').trim();
  if (IDS.has(id)) return done(id);

  // 1. What restricts.
  if (NON_COMMERCIAL.test(l) || NO_DERIVATIVES.test(l)) return done('nc');
  const rest = l.replace(FREE_OF_COPYRIGHT, ' pd-free ');
  const noKnown = NO_KNOWN.test(l);
  if (RESERVED.test(noKnown ? rest.replace(NO_KNOWN, ' ') : rest)) return done('read-only');
  if (NOT_FREE.test(l)) return done('read-only');
  if (/\blink only/.test(l)) return done('link-only');
  // The museum's own country has a class of its own, because a reader of the list looks for it (decision D145).
  if (/public domain in egypt\b/.test(l)) return done('egypt-pd');
  if (IN_ONE_COUNTRY.test(l)) return done('read-only');
  if (UNKNOWN.test(l) || MAY_BE.test(l)) return done('unknown');
  if (noKnown) return done('no-known-restrictions');

  // 2. What is open.
  const ver = /(?<![\d.])([1-4]\.\d)(?!\d|\.\d)/.exec(l)?.[1];
  if (/\bodbl\b|open database licen[cs]e|opendatacommons\.org licenses odbl/.test(l)) return done('odbl', '1.0');
  if (/\bcc ?0\b|creative commons zero|public domain dedication|publicdomain zero/.test(l)) return done('cc0', '1.0');
  if (/\bcc ?by ?sa|\blicen[cs]es by sa\b|\b(?:attribution|paternite) share ?alike|\b(?:attribution|paternite) partage (?:dans les memes conditions|a l identique)/.test(l)) return done('cc-by-sa', ver);
  if (/\bcc ?by\b|\blicen[cs]es by\b|creative commons (?:attribution|paternite)\b|\b(?:attribution|paternite) \d/.test(l)) return done('cc-by', ver);
  if (/\bogl\b|open government licen[cs]e|open parliament licen[cs]e/.test(l)) return done('ogl', ver);
  if (/official document|excluded (?:from protection )?by (?:the )?[a-z ]{0,30}law|treaty text/.test(l)) return done('official');
  if (OPEN_ATTRIBUTION.test(l)) return done('open-attribution');
  if (/public domain|publicdomain mark|domaine public|^pd(?=$|[,.;:]| \()|\bpdm\b|pd-free|\bgov work\b|\b(?:united states|us|federal) government work\b|^government work\b|\bpd (?:old|us|usgov|art|mark|self|author|user|ineligible|textlogo|shape|expired)\b/.test(rest)) return done('pd');
  return done('unknown');
}
