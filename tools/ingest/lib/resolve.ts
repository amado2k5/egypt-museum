// Links the words of a museum record to records of this museum: a findspot to a place or a monument, a reign to a
// ruler, a dynasty number to a dynasty.
//
// The index is built from the records that are in `data/` when a tool runs. A place that has no record today gets
// its edge on the first run after its record arrives, with no change to this code. The resolver is conservative:
// it links a name only when one record answers to it. Everything it cannot link is counted, and the tools write
// the counts to a work file for a person to read.
import { ruleFile } from './rule.ts';
import type { Rec } from './types.ts';

/**
 * A name in the form that is compared: no marks, no quotes, lower case, hyphens as spaces, no Arabic article
 * ("el-", "al-" and the forms it takes before sun letters), one spelling for common words of place names, tomb
 * numbers closed up ("TT 280" and "TT280" are the same).
 */
export function normName(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[ʿʾʻʼ'’‘`´"“”]/g, '')
    .replace(/[-–—_/.,;:()[\]?]/g, ' ')
    .replace(/\b(kv|tt|qv|wv|mma|dan|ct)\s*(\d+[a-z]?)\b/g, '$1$2')
    .replace(/\b(?:el|al|il|the|ed|er|es|esh|ash|ad|ar|az|en|et|ez)\b/g, ' ')
    .replace(/\bdayr\b/g, 'deir').replace(/\b(?:tall|tel)\b/g, 'tell').replace(/\bkawm\b/g, 'kom')
    .replace(/\b(?:jabal|jebel|gabal)\b/g, 'gebel').replace(/\b(?:shaykh|sheik|shaikh|cheikh)\b/g, 'sheikh')
    .replace(/\babou\b/g, 'abu').replace(/\bwady\b/g, 'wadi').replace(/\bsaint\b/g, 'st')
    .replace(/\s+/g, ' ').trim();
}

/**
 * What the index knows of a record. `tier` says how well the record is known as a site: 0 for a monument and for
 * a place that the Pleiades gazetteer of the ancient world or its own kind marks as ancient, 1 for a place with
 * an article in the English Wikipedia or of a kind that is not a small settlement, 2 for a village, a hamlet or a
 * quarter that only the administrative list, GeoNames or a bare Wikidata entry knows. `gov` is true for a record
 * that the administrative tree of Egypt holds.
 */
export type Hit = { id: string; cls: string; kind: string; imp: number; ruler: boolean; tier: 0 | 1 | 2; geo?: [number, number]; gov: boolean };
type Entry = { hit: Hit; /** The name is the label of the record, not one of its other names. */ label: boolean };
export type Answer = { id?: string; why: 'ok' | 'none' | 'ambiguous'; ids?: string[] };

const LATIN = /^[\u0000-\u024f\u1e00-\u1eff\u02b0-\u02ff\u2010-\u201f]+$/;
const RULER_WORDS = /\b(?:pharaoh|king|queen|emperor|empress|sultan|caliph|khedive|ruler|viceroy|wali|high priest of amun)\b/i;
// "Queen consort", "prince ... likely to have been a son of Pharaoh Merenptah", "eldest son of pharaoh Amenhotep III":
// the word names the husband or the father. Such a person is a ruler only where the record gives an office of rule.
const OF_THE_HOUSE = /\bqueen consort\b|\bprince\b|\bson of (?:the )?pharaoh\b/i;
const OFFICES = new Set(ruleFile().offices.map((o) => o.id));

function isRuler(r: Rec): boolean {
  const rel = r.rel ?? [];
  if (rel.some((e) => e[0] === 'ruler_of' || (e[0] === 'held_office' && OFFICES.has(e[1])))) return true;
  if (OF_THE_HOUSE.test(r.desc ?? '')) return false;
  return RULER_WORDS.test(r.desc ?? '') || rel.some((e) => e[0] === 'member_of' && /^state\/.*dynasty/.test(e[1]));
}
export const INDEXED = ['place', 'monument', 'person', 'state'];
// Kinds of place that are small settlements of today. One of them is a known site only on other evidence.
const SMALL_PLACE = new Set(['village', 'hamlet', 'settlement', 'quarter', 'district', 'neighbourhood', 'locality']);

function tierOf(cls: string, r: Rec): 0 | 1 | 2 {
  if (cls !== 'place') return 0;
  const ext = r.ext ?? {};
  if (ext.pleiades || /^ancient|^archaeolog/.test(r.kind)) return 0;
  if (ext.enwiki || !SMALL_PLACE.has(r.kind)) return 1;
  return 2;
}

export class NameIndex {
  private map = new Map<string, Entry[]>();
  private dynasties = new Map<number, string[]>();
  /** The records that a record is part of or lies in. */
  private parents = new Map<string, string[]>();
  private geos = new Map<string, [number, number]>();
  private kinds = new Map<string, string>();

  /** Builds the index from records. Only places, monuments, persons and states are read. */
  static fromRecords(recs: Iterable<Rec>): NameIndex {
    const ix = new NameIndex();
    for (const r of recs) {
      const cls = r.id.slice(0, r.id.indexOf('/'));
      if (!INDEXED.includes(cls)) continue;
      const geo = Array.isArray(r.geo) && r.geo.length === 2 ? r.geo : undefined;
      const hit: Hit = {
        id: r.id, cls, kind: r.kind, imp: r.imp ?? 3,
        ruler: cls === 'person' && isRuler(r),
        tier: tierOf(cls, r), ...(geo ? { geo } : {}),
        gov: typeof (r.x as { gov?: unknown } | undefined)?.gov === 'string',
      };
      if (geo) ix.geos.set(r.id, geo);
      const names = new Set<string>([r.label]);
      for (const n of r.names ?? []) if (n.t && (n.lang.startsWith('en') || LATIN.test(n.t))) names.add(n.t);
      const labels = new Set([r.label, r.label.replace(/\s*\([^)]*\)\s*/g, ' ').trim()]);
      // The title of the article in the English Wikipedia is a name under which the record is well known, so it
      // counts as a label: the village San El-Hagar El-Qebliya has the article "Tanis", and El-Ashmouneen has
      // the article "Hermopolis".
      const wiki = r.ext?.enwiki;
      if (wiki && cls !== 'person') { names.add(wiki); labels.add(wiki); labels.add(wiki.replace(/\s*\([^)]*\)\s*/g, ' ').trim()); }
      ix.kinds.set(r.id, r.kind);
      for (const n of [...names]) {
        // "Amarna (Akhetaten)": the name without the part in brackets is a name too.
        const bare = n.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
        if (bare && bare !== n) names.add(bare);
        // "Shablul/Tene": a gazetteer writes two names of one place with a stroke between them.
        if (cls !== 'person' && n.includes('/')) for (const part of n.split('/')) if (part.trim().length > 2) names.add(part.trim());
      }
      for (const n of names) ix.add(n, hit, labels.has(n));
      const up = (r.rel ?? []).filter((e) => e[0] === 'part_of' || e[0] === 'located_in').map((e) => e[1]);
      if (up.length) ix.parents.set(r.id, up);
      const d = (r.x as { dynasty?: unknown } | undefined)?.dynasty;
      if (cls === 'state' && r.kind === 'dynasty' && typeof d === 'number') {
        ix.dynasties.set(d, [...(ix.dynasties.get(d) ?? []), r.id]);
      }
    }
    return ix;
  }

  add(name: string, hit: Hit, label = true): void {
    const k = normName(name);
    if (!k) return;
    const list = this.map.get(k) ?? [];
    const old = list.find((e) => e.hit.id === hit.id);
    if (old) old.label ||= label;
    else list.push({ hit, label });
    this.map.set(k, list);
  }

  /** Every record that answers to a name among the given classes, with whether the name is its label. */
  all(name: string, classes: string[], only?: (h: Hit) => boolean): { hit: Hit; label: boolean }[] {
    return (this.map.get(normName(name)) ?? []).filter((e) => classes.includes(e.hit.cls) && (!only || only(e.hit)));
  }

  /** The point of a record: its own, or that of the first record it is part of that has one (four steps at most). */
  point(id: string): [number, number] | undefined {
    let level = [id];
    for (let depth = 0; depth < 5 && level.length; depth++) {
      for (const x of level) { const g = this.geos.get(x); if (g) return g; }
      level = level.flatMap((x) => this.parents.get(x) ?? []);
    }
    return undefined;
  }

  /** The kind of a record of the index. */
  kindOf(id: string): string | undefined {
    return this.kinds.get(id);
  }

  /** The records that a record is directly part of or lies in. */
  parentsOf(id: string): string[] {
    return this.parents.get(id) ?? [];
  }

  /** True when `id` is `ancestor` or is part of it, directly or through at most four steps. */
  within(id: string, ancestor: string): boolean {
    let level = [id];
    for (let depth = 0; depth < 5 && level.length; depth++) {
      if (level.includes(ancestor)) return true;
      level = level.flatMap((x) => this.parents.get(x) ?? []);
    }
    return false;
  }

  /**
   * The one record that answers to a name among the given classes. When several records share the name, a
   * record whose label is the name wins over a record that only lists it among its other names; then the class
   * that stands first in `classes` wins, then a ruler (for persons), then the one record of the highest
   * importance. If that still leaves more than one, the answer is "ambiguous" and nothing is linked.
   */
  one(name: string, classes: string[], only?: (h: Hit) => boolean): Answer {
    const entries = (this.map.get(normName(name)) ?? []).filter((e) => classes.includes(e.hit.cls) && (!only || only(e.hit)));
    if (entries.length === 0) return { why: 'none' };
    const byLabel = entries.filter((e) => e.label);
    let hits = (byLabel.length ? byLabel : entries).map((e) => e.hit);
    if (hits.length > 1) {
      const cls = classes.find((c) => hits.some((h) => h.cls === c));
      hits = hits.filter((h) => h.cls === cls);
    }
    if (hits.length > 1 && hits.some((h) => h.ruler)) hits = hits.filter((h) => h.ruler);
    if (hits.length > 1) {
      const top = Math.min(...hits.map((h) => h.imp));
      hits = hits.filter((h) => h.imp === top);
    }
    if (hits.length === 1) return { id: hits[0].id, why: 'ok' };
    return { why: 'ambiguous', ids: hits.map((h) => h.id).sort() };
  }

  /** The dynasty record for a dynasty number, when exactly one record carries the number. */
  dynasty(n: number): string | undefined {
    const ids = this.dynasties.get(n) ?? [];
    return ids.length === 1 ? ids[0] : undefined;
  }
}

// ── Findspots ────────────────────────────────────────────────────────────────────────────────────────────

/** The findspot of an object in the source's own words. Every part is optional. */
export type Findspot = {
  /** How sure the source is and what the place is to the object: "From", "Probably from", "Made in". */
  type?: string;
  country?: string;
  region?: string;
  subregion?: string;
  locale?: string;
  locus?: string;
  excavation?: string;
  /** All parts joined, as a reader would say them. */
  text?: string;
};

// Museum spellings and the names they stand for, in the order they are tried. The left side is a string as a
// museum writes it; the right side lists names under which a record of this museum may be known. Both sides are
// compared in the normal form of `normName`, so "Deir el-Bahri" also covers "Deir el Bahri" and "Dayr al-Bahri".
const PLACE_TABLE: Record<string, string[]> = {
  // Regions of the Met. A region is used only when the record names nothing closer.
  // A wide name is never given the name of a narrower record: "Thebes" is not the Theban Necropolis, "Luxor" is
  // not Luxor Temple and "Dendera" is not the temple complex. Such a findspot waits for the record of the town.
  'Upper Egypt, Thebes': ['Thebes'],
  'Thebes': ['Thebes'],
  'Memphite Region': ['Memphite Region', 'Memphite Necropolis'],
  // "Fayum" in a museum record is the region, the oasis with its many sites; the city is "Medinet el-Fayum".
  'Fayum': ['Faiyum Oasis'],
  'Faiyum': ['Faiyum Oasis'],
  'Fayum District': ['Faiyum Oasis'],
  'Kharga Oasis': ['Kharga Oasis', 'Kharga', 'El Kharga'],
  'Dakhla Oasis': ['Dakhla Oasis', 'Dakhla'],
  'Eastern Delta': ['Eastern Delta', 'Nile Delta'],
  'Western Delta': ['Western Delta', 'Nile Delta'],
  'Delta': ['Nile Delta'],
  'Sinai': ['Sinai', 'Sinai Peninsula'],
  'Nubia': ['Nubia'],
  // Sites, as the Met and other museums spell them.
  'Deir el-Bahri': ['Deir el-Bahari'],
  'Deir el-Bahari': ['Deir el-Bahari'],
  'Malqata': ['Malkata', 'Malqata'],
  'Malkata': ['Malkata'],
  'Lisht North': ['Lisht North', 'Lisht', 'El Lisht'],
  'Lisht South': ['Lisht South', 'Lisht', 'El Lisht'],
  'Lisht': ['Lisht', 'El Lisht'],
  'Asasif': ['Asasif', 'El-Assasif', 'Assasif'],
  'el-Asasif': ['Asasif', 'El-Assasif', 'Assasif'],
  'Amarna (Akhetaten)': ['Amarna', 'Tell el-Amarna', 'Akhetaten'],
  'Tell el-Amarna': ['Amarna', 'Tell el-Amarna', 'Akhetaten'],
  'el-Amarna': ['Amarna', 'Tell el-Amarna', 'Akhetaten'],
  'Amarna': ['Amarna', 'Tell el-Amarna', 'Akhetaten'],
  'Sheikh Abd el-Qurna': ['Sheikh Abd el-Qurna', 'Sheikh Abd el-Gurna', 'Sheikh Abd el-Qurnah'],
  'Qurna': ['Qurna', 'Kurna', 'Gurna', 'El Qurna'],
  'Dra Abu el-Naga': ["Dra' Abu el-Naga'", 'Dra Abu el-Naga', 'Dra Abu el Naga'],
  "Dra' Abu el-Naga'": ["Dra' Abu el-Naga'", 'Dra Abu el-Naga'],
  'Khokha': ['El-Khokha', 'Khokha'],
  'el-Khokha': ['El-Khokha', 'Khokha'],
  'Qurnet Murai': ["Qurnet Murai", "Qurnet Mura'i"],
  'Deir el-Medina': ['Deir el-Medina', 'Deir el-Medineh'],
  'Valley of the Kings': ['Valley of the Kings', "Wadi al-Muluk", 'Biban el-Muluk'],
  'Valley of the Queens': ['Valley of the Queens'],
  // The Met's "Southern Asasif" is the valley with the tomb of Meketre, not the Asasif before Deir el-Bahri. No
  // record of this museum is that valley under that name, so such a findspot is as close as its tomb or Thebes.
  'Southern Asasif': ['Southern Asasif'],
  'Medinet Habu': ['Medinet Habu'],
  'Karnak': ['Karnak', 'Karnak Temple Complex'],
  'Luxor': ['Luxor'],
  'Wadi Gabbanat el-Qurud': ['Wadi Gabbanat el-Qurud', 'Wadi Qubbanet el-Qirud'],
  'Wadi D': ['Wadi Gabbanat el-Qurud'],
  'Ramesseum': ['Ramesseum'],
  'Tell Basta (Bubastis)': ['Bubastis', 'Tell Basta'],
  'Bubastis': ['Bubastis', 'Tell Basta'],
  'Hierakonpolis (Nekhen)': ['Hierakonpolis', 'Nekhen'],
  'Hierakonpolis': ['Hierakonpolis', 'Nekhen'],
  'Oxyrhynchus (Bahnasa)': ['Oxyrhynchus', 'El Bahnasa', 'Bahnasa'],
  'Oxyrhynchus': ['Oxyrhynchus', 'El Bahnasa'],
  'Bahnasa': ['Oxyrhynchus', 'El Bahnasa'],
  'Heliopolis (Iunu; On)': ['Heliopolis', 'Iunu'],
  'Heliopolis': ['Heliopolis', 'Iunu'],
  'Memphis (Mit Rahina)': ['Memphis', 'Mit Rahina'],
  'Mit Rahina': ['Mit Rahina', 'Memphis'],
  'Mit-Rahineh': ['Mit Rahina', 'Memphis'],
  'Mitrahineh': ['Mit Rahina', 'Memphis'],
  'Memphis': ['Memphis', 'Mit Rahina'],
  'Meidum': ['Meidum', 'Maidum', 'Meydum'],
  'Meydum': ['Meidum', 'Maidum'],
  'Medum': ['Meidum', 'Maidum'],
  'Giza': ['Giza'],
  'Gizeh': ['Giza'],
  'Saqqara': ['Saqqara'],
  'Sakkara': ['Saqqara'],
  'Saqqarah': ['Saqqara'],
  'Dahshur': ['Dahshur'],
  'Abusir': ['Abusir'],
  'Abydos': ['Abydos'],
  'Umm el-Qaab': ["Umm el-Qa'ab", 'Umm el-Qaab'],
  'Dendera': ['Dendera', 'Tentyris'],
  'Denderah': ['Dendera', 'Tentyris'],
  'Dendereh': ['Dendera', 'Tentyris'],
  'Naqada': ['Naqada', 'Nagada'],
  'Nagada': ['Naqada'],
  'Ballas': ['Deir el-Ballas', 'Ballas'],
  'Deir el-Ballas': ['Deir el-Ballas'],
  'Coptos': ['Qift', 'Coptos', 'Koptos'],
  'Koptos': ['Qift', 'Coptos', 'Koptos'],
  'Gebelein': ['Gebelein'],
  'Asyut': ['Asyut', 'Assiut', 'Lycopolis'],
  'Assiut': ['Asyut', 'Assiut'],
  'Meir': ['Meir'],
  'Deir el-Bersha': ['Deir el-Bersha', 'Dayr al-Barsha'],
  'Bersha': ['Deir el-Bersha'],
  'Beni Hasan': ['Beni Hasan', 'Beni Hassan'],
  'Hermopolis (Ashmunein)': ['Hermopolis', 'El Ashmunein', 'Hermopolis Magna'],
  'Hermopolis': ['Hermopolis', 'El Ashmunein', 'Hermopolis Magna'],
  'Haraga': ['Harageh', 'El-Harageh'],
  'Hiw': ['Diospolis Parva', 'Hiw'],
  'Mahasna': ['El Mahasna', 'Mahasna'],
  'Amra': ['El-Amrah', 'El Amra'],
  'Deir Rifa': ['Deir Rifeh', 'Rifeh'],
  'Rifeh': ['Deir Rifeh', 'Rifeh'],
  'Merimda Beni Salama': ['Merimde', 'Merimde Beni Salama', 'Merimda Beni Salama'],
  'Abadiya': ['Abadiya', 'Abadiyeh'],
  'Tell el-Balamun': ['Tell el-Balamun', 'Diospolis Inferior'],
  'Napata': ['Napata'],
  'Qift': ['Qift', 'Coptos', 'Koptos'],
  'Girga': ['Girga'],
  'Medinet el-Fayum': ['Faiyum', 'Crocodilopolis', 'Medinet el-Fayum'],
  'North Saqqara': ['Saqqara'],
  'South Saqqara': ['Saqqara'],
  'Abusir el-Meleq': ['Abusir el-Meleq'],
  'Thinis': ['Thinis'],
  // The Fitzwilliam writes "El-Arabeh (Abydos)": the village at Abydos after which the early excavators named the site.
  'El-Arabeh': ['Abydos'],
  'Ashmunein': ['Hermopolis', 'El Ashmunein'],
  'Tuna el-Gebel': ['Tuna el-Gebel'],
  'Akhmim': ['Akhmim', 'Panopolis'],
  'Panopolis': ['Akhmim', 'Panopolis'],
  'Edfu': ['Edfu', 'Tell Edfu'],
  'Esna': ['Esna'],
  'Elkab': ['El Kab', 'Elkab', 'Nekheb'],
  'el-Kab': ['El Kab', 'Elkab', 'Nekheb'],
  'Elephantine': ['Elephantine'],
  'Aswan': ['Aswan'],
  'Philae': ['Philae'],
  'Kom Ombo': ['Kom Ombo'],
  'Armant': ['Armant', 'Hermonthis'],
  'Tod': ['El-Tod', 'Tod'],
  'Medamud': ['Medamud', 'Madamud'],
  'Tanis (San el-Hagar)': ['Tanis', 'San el-Hagar'],
  'Tanis': ['Tanis', 'San el-Hagar'],
  'Qantir (Piramesse)': ['Pi-Ramesses', 'Qantir'],
  'Qantir': ['Qantir', 'Pi-Ramesses'],
  'Tell el-Yahudiya': ['Tell el-Yahudiyeh', 'Tell el-Yahudiya', 'Leontopolis'],
  'Tell el-Yahudiyeh': ['Tell el-Yahudiyeh', 'Tell el-Yahudiya'],
  'Naukratis': ['Naucratis', 'Naukratis'],
  'Naucratis': ['Naucratis', 'Naukratis'],
  'Sais (Sa el-Hagar)': ['Sais', 'Sa el-Hagar'],
  'Sais': ['Sais', 'Sa el-Hagar'],
  'Mendes': ['Mendes', 'Tell el-Ruba'],
  'Athribis': ['Athribis'],
  'Alexandria': ['Alexandria'],
  'Cairo': ['Cairo'],
  'Fustat': ['Fustat', 'Al-Fustat'],
  'Fostat': ['Fustat', 'Al-Fustat'],
  'Old Cairo': ['Old Cairo'],
  'Lahun': ['El Lahun', 'Lahun', 'Illahun'],
  'el-Lahun': ['El Lahun', 'Lahun', 'Illahun'],
  'Illahun': ['El Lahun', 'Lahun'],
  'Kahun': ['Kahun', 'El Lahun'],
  'Hawara': ['Hawara'],
  'Gurob': ['Gurob', 'Medinet Gurob'],
  'Harageh': ['Harageh', 'El-Harageh'],
  'Karanis': ['Karanis', 'Kom Aushim'],
  'Tebtunis': ['Tebtunis', 'Umm el-Baragat'],
  'Tarkhan': ['Tarkhan'],
  'Riqqeh': ['Riqqeh', 'Er-Riqqa'],
  'Sedment': ['Sedment', 'Sidmant'],
  'Herakleopolis': ['Heracleopolis Magna', 'Herakleopolis', 'Ihnasya el-Medina'],
  'Ehnasya': ['Heracleopolis Magna', 'Ihnasya el-Medina'],
  'Antinoe': ['Antinoöpolis', 'Antinoopolis', 'Sheikh Ibada'],
  'Antinoopolis': ['Antinoöpolis', 'Antinoopolis'],
  'Badari': ['El Badari', 'Badari'],
  'el-Badari': ['El Badari', 'Badari'],
  'Matmar': ['Matmar'],
  'Mostagedda': ['Mostagedda'],
  'Qau': ['Qau el-Kebir', 'Qaw el-Kebir', 'Antaeopolis'],
  'Qau el-Kebir': ['Qau el-Kebir', 'Qaw el-Kebir', 'Antaeopolis'],
  'Diospolis Parva': ['Diospolis Parva', 'Hu', 'Hiw'],
  'Hu': ['Diospolis Parva', 'Hiw'],
  'el-Amra': ['El-Amrah', 'El Amra'],
  'el-Mahasna': ['El Mahasna', 'Mahasna'],
  'Serabit el-Khadim': ['Serabit el-Khadim'],
  'Buhen': ['Buhen'],
  'Aniba': ['Aniba'],
  'Karanog': ['Karanog'],
  'Karanog Cemetery': ['Karanog'],
  'Akhmin': ['Akhmim', 'Panopolis'],
  'Tell Dafana': ['Tell Defenneh', 'Daphnae', 'Tell Dafana'],
  'Ghurob': ['Gurob', 'Medinet Gurob'],
  'Umm el Gaab': ["Umm el-Qa'ab", 'Umm el-Qaab'],
  'Dashur': ['Dahshur'],
  'Negadah': ['Naqada'],
  'el-Hibeh': ['El Hiba', 'El-Hibeh', 'Ankyronpolis'],
  'Mit Rahineh': ['Mit Rahina', 'Memphis'],
  'San el-Hagar': ['Tanis', 'San el-Hagar'],
  'Tell el-Amarna (Akhetaten)': ['Amarna', 'Tell el-Amarna', 'Akhetaten'],
  'Faras': ['Faras'],
  'Meroe': ['Meroë', 'Meroe'],
  'Kerma': ['Kerma'],
  'Wadi Natrun': ['Wadi El Natrun', 'Wadi Natrun', 'Scetis'],
  'Saqqara, Monastery of Apa Jeremias': ['Monastery of Apa Jeremias', 'Monastery of Saint Jeremiah', 'Saqqara'],
  'Bawit': ['Bawit', 'Monastery of Apa Apollo'],
  // The towns of Coptic and Islamic Egypt, as the departments of Islamic and of Medieval Art spell them.
  'Kus': ['Qus'],
  'Kuft': ['Qift'],
  'Erment': ['Armant'],
  'Eshmunein': ['El-Ashmouneen'],
  'Balyzeh': ['El-Balayza'],
  'Ahnas': ['Ihnasiya'],
  'Antinopolis': ['Antinoöpolis'],
  'Mitrahina': ['Mit Rahina', 'Memphis'],
  'Tuna al-Gebel': ['Tuna el-Gebel'],
  // Parts of sites that the Met names in the locale.
  'Temple of Hatshepsut': ['Mortuary Temple of Hatshepsut', 'Temple of Hatshepsut', 'Djeser-Djeseru'],
  'Temple of Mentuhotep II': ['Mortuary temple of Mentuhotep II', 'Temple of Mentuhotep II'],
  'Palace of Amenhotep III': ['Malkata', 'Palace of Amenhotep III'],
  'Pyramid Complex of Senwosret I': ['Pyramid of Senusret I'],
  'Pyramid Temple of Senwosret I': ['Pyramid of Senusret I'],
  'Pyramid Complex of Amenemhat I': ['Pyramid of Amenemhat I', 'Pyramid of Amenemhet I'],
  'Pyramid Temple of Amenemhat I': ['Pyramid of Amenemhat I', 'Pyramid of Amenemhet I'],
  'Pyramid Complex of Senwosret III': ['Pyramid of Senusret III'],
  'Great Aten Temple': ['Great Temple of the Aten'],
  'Great Temple of the Aten': ['Great Temple of the Aten'],
  'Temple of Hibis': ['Temple of Hibis', 'Hibis'],
  // The town, of which the temple is a part.
  'Hibis': ['Hibis'],
  'Monastery of Epiphanius': ['Monastery of Epiphanius'],
  'Palace of Apries': ['Palace of Apries'],
  'Bab el-Gasus': ['Bab el-Gasus'],
  'Small Aten Temple': ['Small Aten Temple', 'Small Temple of the Aten'],
  'Luxor Temple': ['Luxor Temple'],
  'Temple of Luxor': ['Luxor Temple'],
  'Temple of Karnak': ['Karnak', 'Karnak Temple Complex'],
  'Pyramid of Pepi II': ['Pyramid of Pepi II'],
  'Pyramid Complex of Pepi II': ['Pyramid of Pepi II'],
  'Step Pyramid Complex of Djoser': ['Pyramid of Djoser', 'Step Pyramid of Djoser'],
  'Pyramid Complex of Djoser': ['Pyramid of Djoser', 'Step Pyramid of Djoser'],
  'Pyramid Complex of Unis': ['Pyramid of Unas'],
  'Pyramid Complex of Teti': ['Pyramid of Teti'],
  'Pyramid Complex of Sahure': ['Pyramid of Sahure'],
  'Pyramid Complex of Khufu': ['Great Pyramid of Giza', 'Pyramid of Khufu'],
  'Pyramid Complex of Amenemhat III': ['Pyramid of Amenemhat III'],
  'Pyramid Complex of Senwosret II': ['Pyramid of Senusret II'],
  'Temple of Seti I': ['Temple of Seti I'],
  'Osireion': ['Osireion'],
  'Serapeum': ['Serapeum of Saqqara', 'Serapeum'],
};

// Names that are too wide to be a findspot. A record that names only one of these gets no `found_at` edge.
const TOO_WIDE = ['Egypt', 'Upper Egypt', 'Lower Egypt', 'Middle Egypt', 'East Desert', 'Libyan Desert', 'Not Given', 'Uncertain', 'Northern Upper Egypt', 'Southern Upper Egypt',
  'Eastern Desert', 'Western Desert', 'Sudan', 'Africa', 'Nile Valley', 'Unknown', 'Mediterranean', 'Near East',
  'Egypt or Sudan', 'Egypt and Sudan', 'North Africa', 'Levant', 'Syria', 'Greece', 'Italy', 'Turkey', 'Iran', 'Iraq'];

const table = new Map<string, string[]>(Object.entries(PLACE_TABLE).map(([k, v]) => [normName(k), v]));
const tooWide = new Set(TOO_WIDE.map(normName));

/** Tomb numbers in a text: "Tomb of Meketre (TT 280, MMA 1101)" gives TT280. Only numbers of the Theban lists. */
export function tombNumbers(text: string | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const m of text.matchAll(/\b(KV|TT|QV|WV)\s?(\d{1,3}[A-Z]?)\b/g)) out.push(`${m[1]}${m[2]}`);
  return [...new Set(out)];
}

/** True when the table of museum spellings knows the name. */
export function isListedPlace(name: string): boolean {
  return table.has(normName(name));
}

/** A name to try, and whether it comes from the table of museum spellings. */
type Try = { name: string; listed: boolean };

function triesFor(text: string): Try[] {
  const out: Try[] = [];
  const push = (s: string) => {
    const t = s.replace(/\s+/g, ' ').replace(/^[\s,;?"“”]+|[\s,;?"“”]+$/g, '');
    if (!t) return;
    const listed = table.get(normName(t));
    for (const n of listed ?? [t]) if (!out.some((x) => x.name === n)) out.push({ name: n, listed: !!listed });
  };
  const clean = text.replace(/\((?:uncertain|not certain|probably|possibly|near|at or near)\)/gi, ' ')
    .replace(/\b(?:probably|possibly|presumably|perhaps|said to be|originally|from|near|vicinity of|area of|region of)\b/gi, ' ').replace(/\?/g, ' ');
  push(clean);
  // "Tell Basta (Bubastis)": the name outside the brackets, then each name inside them.
  const inner = [...clean.matchAll(/\(([^)]*)\)/g)].flatMap((m) => m[1].split(/[;,]/));
  if (inner.length) {
    push(clean.replace(/\([^)]*\)/g, ' '));
    for (const s of inner) push(s);
  }
  // "Upper Egypt, Thebes": the last part is the closest place.
  const parts = clean.replace(/\([^)]*\)/g, ' ').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) for (const s of parts.reverse()) push(s);
  return out.filter((t) => !tooWide.has(normName(t.name)));
}

/** The names under which one string of a source is tried, most trusted first. */
export function namesFor(text: string): string[] {
  return triesFor(text).map((t) => t.name);
}

// Kinds of monument that are never the findspot of an object, whatever names they carry ("Luxor" is also a name
// of Luxor International Airport).
const NOT_A_FINDSPOT = new Set(['airport', 'stadium', 'street', 'bridge', 'dam', 'port', 'square', 'park', 'lighthouse', 'library']);
const SPOT_CLASSES = ['place', 'monument'];
const spotOnly = (h: Hit) => !(h.cls === 'monument' && NOT_A_FINDSPOT.has(h.kind));

// A locale that names a tomb, a burial or a house by its owner. Many people of ancient Egypt shared a name, so
// "Tomb of Wah (MMA 1102)" at Asasif is not the Theban tomb TT 22 of another Wah. Such a name is tried only as
// a whole, and only inside the site that the source names (see `ownerTomb`).
const BY_OWNER = /^(?:the )?(?:tombs?|burials?|pits?|shafts?|graves?|mastabas?|chapels?|coffins?|houses?|caches?|embalming caches?|foundation deposits?|chambers?) of\b/i;

/** The excavation numbers in a locale that name one tomb: "MMA 60", "CC 37". */
export function digNumbers(locale: string | undefined): string[] {
  if (!locale) return [];
  const out: string[] = [];
  for (const m of locale.matchAll(/\b(MMA|CC)\s?(\d{1,4}[A-Z]?)\b/g)) out.push(`${m[1]} ${m[2]}`, `Tomb ${m[1]} ${m[2]}`);
  return [...new Set(out)];
}

// Words that say that the object lay beside a tomb and not in it: "below TT 71", "near the Tomb of Dagi (TT 103)",
// "Workmen's Huts between KV 18 and KV 21", "slope above Merneptah (KV 8)", "radim" (the excavators' word for
// the debris thrown out of a tomb). With one of them the tomb is not the findspot; the site around it is.
const BESIDE = /\b(?:below|beneath|above|near|outside|between|beside|behind|opposite|adjacent|in front of|(?:north|south|east|west) of|slope|vicinity|radim)\b/i;

/** "Tomb of Dagi (MMA 807) and Tomb TT 66": two tombs. "Tomb of Hatnefer and Ramose" is one tomb of two people. */
const TWO_TOMBS = /\btombs?\b.*\band\s+(?:the\s+)?tombs?\b/i;
/** "El-Amrah and Abydos": two sites. "Tomb of Iniuia and Iuy, Saqqara" is one site; its two names are people. */
const TWO_SITES = /^(?!.*\b(?:tombs?|burials?|graves?|mastabas?|chapels?|temples?|houses?|pyramids?) of\b).*\S\s+(?:and|or)\s+\S/i;
/** "Upper Egypt, Thebes or Northern Upper Egypt": the source does not say in which of two regions a thing was found. */
const TWO_REGIONS = /\S\s+or\s+\S/i;

/**
 * True when a locale names exactly one tomb as the place of the object: one tomb number, and no word that puts
 * the object beside the tomb. "Tomb of Neferu or Khety (TT 319/311)" names two, and which one is not known.
 */
export function inOneTomb(locale: string | undefined): boolean {
  return !!locale && !BESIDE.test(locale) && !/\bor\b/i.test(locale) && !TWO_TOMBS.test(locale) && !/\b(?:TT|KV|QV|WV)\s?\d{1,3}[A-Z]?\s*\/\s*\d/.test(locale) && tombNumbers(locale).length === 1;
}

// ── The context of a findspot ────────────────────────────────────────────────────────────────────────────
//
// A bare name does not say which place is meant: Egypt has a Hermopolis in Middle Egypt and one in the Delta, and
// a hamlet of the Delta is called Nuri like the royal cemetery in Sudan. The source says more than the name: the
// country, and often the region before the name. A record is taken for a name only when it lies where the
// source says. The boxes are wide on purpose: they do not place anything, they only refuse a record on the wrong
// side of the country. [south, north, west, east] in degrees. The first pattern that fits a region wins, so
// the closer regions stand first. Every tool writes the statements that a box refused to its work file
// (`refusedByRegion`), and a person reads that list after every change of a box.
type Box = [number, number, number, number];
// `close` marks a region that is small enough to confirm a village of today's map: one valley, one oasis, one
// necropolis. "Upper Egypt" or "Eastern Delta" hold too many villages of one name for that.
const REGION_BOXES: { re: RegExp; box: Box; close?: boolean }[] = [
  { re: /\btheb(?:es|an)\b/i, box: [25.5, 25.95, 32.3, 32.95], close: true },
  { re: /\bmemphite\b/i, box: [29.2, 30.3, 30.8, 31.5], close: true },
  { re: /\bfa[iy]y?um\b/i, box: [28.9, 29.75, 30.2, 31.4], close: true },
  { re: /\beastern delta\b/i, box: [29.9, 31.7, 30.9, 32.7] },
  { re: /\bwestern delta\b|\balexandria region\b/i, box: [29.9, 31.7, 29.3, 31.2] },
  { re: /\bcentral delta\b/i, box: [30.0, 31.7, 30.5, 31.8] },
  { re: /\bdelta\b/i, box: [29.9, 31.7, 29.3, 32.7] },
  // The museums count the pyramid fields south of Cairo, down to Lisht and Meidum, with Lower Egypt.
  { re: /\blower egypt\b/i, box: [29.2, 31.7, 29.3, 32.7] },
  { re: /\bkharga\b/i, box: [24.3, 26.4, 30.0, 31.1], close: true },
  { re: /\bdakhla\b/i, box: [25.0, 26.2, 28.2, 29.8], close: true },
  { re: /\bwestern desert\b|\boas[ie]s\b/i, box: [22, 31.4, 25, 31.1] },
  { re: /\bsinai\b/i, box: [27.5, 31.4, 32.3, 35] },
  { re: /\b(?:1st|first) cataract\b/i, box: [23.8, 24.3, 32.6, 33.1], close: true },
  { re: /\blower nubia\b/i, box: [21.0, 24.2, 30.5, 33.6] },
  { re: /\bupper nubia\b/i, box: [15, 21.9, 29, 35] },
  { re: /\bnubia\b/i, box: [15, 24.2, 29, 35] },
  { re: /\bmiddle egypt\b/i, box: [26.5, 29.6, 30.0, 32.0] },
  { re: /\bnorthern upper egypt\b/i, box: [25.6, 27.7, 31.0, 33.3] },
  { re: /\bsouthern upper egypt\b/i, box: [23.5, 25.95, 32.0, 33.3] },
  { re: /\bupper egypt\b/i, box: [23.5, 29.9, 30.0, 33.6] },
];

/**
 * The boxes of a region statement. "Eastern Delta or Fayum" names two regions, and a record in either is taken.
 * "Western Desert; Kharga Oasis" and "Upper Egypt, Thebes" name a region and a part of it: the part counts.
 */
export function regionBoxes(region: string | undefined): { box: Box; close: boolean }[] {
  if (!region) return [];
  const out: { box: Box; close: boolean }[] = [];
  for (const either of region.split(/\s*(?:\/|\bor\b|\band\b)\s*/i)) {
    const parts = either.split(/\s*[;,:]\s*/).reverse();
    for (const part of parts) {
      const hit = REGION_BOXES.find((b) => b.re.test(part));
      if (hit) { out.push({ box: hit.box, close: !!hit.close }); break; }
    }
  }
  return out;
}
const inBox = (g: [number, number], [s, n, w, e]: Box) => g[0] >= s && g[0] <= n && g[1] >= w && g[1] <= e;

/** The south border of Egypt is the 22nd parallel; Faras and Buhen lie a little south and north of it, in Sudan. */
const SUDAN_NORTH = 22.3;
const EGYPT_WORD = /\begypt\b/i;
const SUDAN_WORD = /\bsudan\b|\bnubia\b|\bkush\b/i;

/**
 * Which countries a country statement names. "Egypt", "Sudan", "Egypt and Sudan", "Nubia (Sudan)"; "Egypt or
 * Italy" names Egypt among others. A statement with no word of Egypt or Sudan in it ("Greece", "Canaan") names
 * a place outside both, and no record of this museum answers for it.
 */
export function countryOf(country: string | undefined): 'egypt' | 'sudan' | 'both' | 'outside' | 'none' {
  const c = (country ?? '').trim();
  if (!c || /^(?:not given|unknown|uncertain|africa)$/i.test(c)) return 'none';
  const eg = EGYPT_WORD.test(c);
  const sd = SUDAN_WORD.test(c);
  return eg && sd ? 'both' : eg ? 'egypt' : sd ? 'sudan' : 'outside';
}

function km(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** How far a small place of today may lie from the site or the region record of the source and still be taken. */
const NEAR_KM = 40;
/** Records of one name that lie this close to each other are records of one site: the village and its ruins. */
const SAME_SITE_KM = 12;

/** A findspot with what some sources add to it. */
export type SpotIn = Findspot & {
  /** The town or the site itself, for a source that names it in one string. */
  site?: string;
  /** The sites of a source whose place field holds several names with no order. */
  sites?: string[];
  /** True when the source marks every one of `sites` as uncertain. */
  eitherOr?: boolean;
  /** The region is a governorate of today, and not a town of the same name. */
  regionIs?: 'governorate';
  /** The point that the source itself gives for the place: [latitude, longitude]. It never places a record; it only confirms one. */
  at?: [number, number];
};

export type Level = 'tomb' | 'locale' | 'subregion' | 'region' | 'site';
export type SpotAnswer =
  | {
    id: string; level: Level; via: string;
    /** The statement of the source that gave the link, in its own words: "Thebes (not certain)". */
    from: string;
    /** Other places that the source names beside this one, each as uncertain as this one. */
    or?: { id: string; via: string }[];
  }
  | { id?: undefined; why: 'none' | 'ambiguous' | 'too-wide' | 'outside' | 'unsure' | 'several'; tried: string };

type Context = { boxes: { box: Box; close: boolean }[]; sudan: boolean; /** The point that the source itself gives for the place. */ at?: [number, number] };
/** The north edge of Nubia in the boxes above: the First Cataract. */
const NUBIA_NORTH = 24.2;
type Picked = { id?: string; via?: string; why?: 'ambiguous' | 'unsure'; name?: string };

/**
 * The record for one statement of a findspot, among the records that lie where the source says.
 *
 * The names of the statement are tried in their order. For each name, every record that answers to it is
 * weighed:
 *  - a record outside the region of the source, or in Egypt when the source says Sudan, is not a candidate;
 *  - a record whose label is the name comes before a record that lists the name among its other names;
 *  - a monument or an ancient place comes before a town, and a town before a village or a hamlet of today's map:
 *    museums name excavation sites, and the gazetteers of today hold thousands of hamlets with the same names;
 *  - a village or a hamlet of today's map is taken only when its label is the name and the source confirms
 *    where it lies: it is near the record of the site or the region above it, or inside the box of a small
 *    region, or inside the box of a wide region when no other record carries the name;
 *  - records of one name that lie within a few kilometres are one site, and there the place comes before the
 *    monument, and then the importance decides; records far apart are told apart by the records above them, then
 *    by a clear difference of importance; if more than one is left, nothing is linked.
 */
function pick(ix: NameIndex, names: string[], ctx: Context, anchors: string[], ok?: (id: string) => boolean): Picked {
  let failed: Picked = {};
  for (const name of names) {
    let c = ix.all(name, SPOT_CLASSES, spotOnly).filter((e) => !ok || ok(e.hit.id)).map((e) => ({ ...e, at: ix.point(e.hit.id) }));
    // A name that one record alone carries in all of the museum.
    const alone = c.length === 1;
    c = c.filter((e) => {
      // "Sudan": a record south of the border, or an ancient site of Nubia (old lists write Sudan for all of Nubia).
      if (ctx.sudan) return !!e.at && ((!e.hit.gov && e.at[0] < SUDAN_NORTH) || (e.hit.tier === 0 && e.at[0] <= NUBIA_NORTH));
      if (ctx.boxes.length) return e.at ? ctx.boxes.some((b) => inBox(e.at!, b.box)) : e.hit.tier === 0;
      return true;
    });
    if (c.length === 0) continue;
    const byLabel = c.some((e) => e.label);
    if (byLabel) c = c.filter((e) => e.label);
    const nearAnchor = (e: (typeof c)[number]) => (!!ctx.at && !!e.at && km(ctx.at, e.at) <= NEAR_KM) || anchors.some((a) => {
      if (ix.within(e.hit.id, a)) return true;
      const p = ix.point(a);
      return !!p && !!e.at && km(p, e.at) <= NEAR_KM;
    });
    if (c.some((e) => e.hit.tier < 2)) c = c.filter((e) => e.hit.tier < 2);
    else {
      // Only villages and hamlets of today's map answer. One is taken when the source confirms where it lies:
      // it is near the site above it, or in a small region, or in a wide region and no other record has its name.
      c = c.filter((e) => e.label && ((!!e.at && ctx.boxes.some((b) => (b.close || alone) && inBox(e.at!, b.box))) || nearAnchor(e)));
      if (c.length === 0) { failed = failed.why ? failed : { why: 'unsure', name }; continue; }
    }
    if (c.length > 1) {
      const oneSite = c.every((e) => e.at && c[0].at && km(e.at, c[0].at) <= SAME_SITE_KM);
      const top = () => { const best = Math.min(...c.map((e) => e.hit.imp)); c = c.filter((e) => e.hit.imp === best); };
      const known = () => { const best = Math.min(...c.map((e) => e.hit.tier)); c = c.filter((e) => e.hit.tier === best); };
      if (oneSite) {
        // The village and its ruins: the place comes before the monument, then the importance decides, and
        // between two records that carry the name as their label, the ancient one.
        if (c.some((e) => e.hit.cls === 'place')) c = c.filter((e) => e.hit.cls === 'place');
        top();
        if (c.length > 1 && byLabel) known();
      } else {
        // Two places of one name far apart: the one near the site above. Without a site above, a well-known site is
        // taken before an obscure one (Tanis of the Delta, not Tanis of the Fayum), but two sites of about the same
        // weight are not told apart: "Athribis" alone is the one of the Delta or the one of Upper Egypt.
        if (c.some(nearAnchor)) c = c.filter(nearAnchor);
        const best = Math.min(...c.map((e) => e.hit.imp));
        if (c.every((e) => e.hit.imp === best || e.hit.imp >= best + 2)) top();
      }
    }
    if (c.length === 1) return { id: c[0].hit.id, via: name };
    if (!failed.why || failed.why === 'unsure') failed = { why: 'ambiguous', name };
  }
  return failed;
}

/**
 * The record for a findspot. The closest statement that names one record wins: a tomb number in the locale, the
 * name of the locale, the site, the subregion, the region.
 *
 * The statements are read from the widest to the closest, and each is read in the light of those above it:
 * "Middle Egypt, Hermopolis" is the city in Middle Egypt, "Sudan, Nuri" is no village of the Delta. A source that
 * names a country other than Egypt and Sudan gets no link at all.
 *
 * A locale is a part of a site ("Temple of Amun", "Western Cemetery"), and many sites have a part of the same
 * name. So the name of a locale is taken only when it stands in the table of museum spellings, or when the
 * record it names is a part of the record that the site, the subregion or the region names.
 *
 * `site` is the place string of a source that names the town or the site itself (Penn, the Fitzwilliam, the
 * Smithsonian). `sites` is for a source whose place field holds several names with no order (Penn): they are
 * one place when their records are one record or lie one inside the other; otherwise the source names several
 * places, and nothing is linked, unless it marks each as uncertain: then each is given, as uncertain as it is.
 */
export function resolveFindspot(ix: NameIndex, f: SpotIn): SpotAnswer | undefined {
  const any = [f.site, ...(f.sites ?? []), f.subregion, f.region, f.country].find((s) => s && s.trim());
  const land = countryOf(f.country);
  const named = [f.site, ...(f.sites ?? []), f.subregion, f.region].filter((s): s is string => !!s && namesFor(s).length > 0);
  if (land === 'outside') return { why: 'outside', tried: [f.country, ...named].filter(Boolean).join(', ') };
  // A source that says Nubia is held to Nubia, whatever country of today it names; one that says only Sudan
  // is held to the land south of the border.
  const boxes = regionBoxes(f.region).length ? regionBoxes(f.region) : regionBoxes(f.country);
  const ctx: Context = { boxes, sudan: land === 'sudan' && boxes.length === 0, ...(f.at ? { at: f.at } : {}) };
  let failed: Picked = {};
  type Got = { id: string; level: Level; via: string; from: string };
  const level = (lv: Level, from: string | undefined, names: string[], anchors: string[], ok?: (id: string) => boolean): Got | undefined => {
    const p = pick(ix, names, ctx, anchors, ok);
    if (p.id) return { id: p.id, level: lv, via: p.via!, from: from ?? '' };
    if (p.why && (!failed.why || (failed.why === 'unsure' && p.why === 'ambiguous'))) failed = p;
    return undefined;
  };
  // The region is not held to its own box: the box stands for it. A region that is a governorate of today
  // ("Egypt: Giza, Al Manṣūrīyah") is the governorate, and not the city of the same name.
  const whole = ctx.boxes;
  ctx.boxes = [];
  const region = f.regionIs === 'governorate'
    ? level('region', f.region, f.region ? [f.region, `${f.region} Governorate`] : [], [], (id) => ix.kindOf(id) === 'governorate')
    : level('region', f.region, f.region ? namesFor(f.region) : [], []);
  ctx.boxes = whole;
  const up = (...hits: ({ id: string } | undefined)[]) => hits.filter((h): h is Got => !!h).map((h) => h.id);
  if (f.region && TWO_REGIONS.test(f.region) && !isListedPlace(f.region)) return { why: 'several', tried: f.region };
  // "El-Amrah and Abydos", "Lahun or Haraga": two sites in one string, and no word on which.
  if ([f.site, f.subregion].some((s) => !!s && TWO_SITES.test(s) && !isListedPlace(s))) {
    return region ?? { why: 'several', tried: (f.site && TWO_SITES.test(f.site) ? f.site : f.subregion)! };
  }
  const subregion = level('subregion', f.subregion, f.subregion ? namesFor(f.subregion) : [], up(region));
  let site = level('site', f.site, f.site ? namesFor(f.site) : [], up(subregion, region));
  let or: { id: string; via: string }[] | undefined;
  if (f.sites && f.sites.length) {
    const each = f.sites.map((s) => level('site', s, namesFor(s), up(subregion, region)));
    const got = each.filter((h): h is Got => !!h);
    const ids = [...new Set(got.map((h) => h.id))];
    if (got.length === each.length) {
      // One place under several names, or a place and a part of it: the innermost record is the findspot.
      const inner = ids.filter((id) => ids.every((o) => o === id || ix.within(id, o) || sameSpot(ix, id, o)));
      const inmost = inner.find((id) => ids.every((o) => o === id || ix.within(id, o))) ?? inner[0];
      if (inmost && inner.length) site = got.find((h) => h.id === inmost);
      else if (f.eitherOr) { site = got[0]; or = ids.filter((id) => id !== got[0].id).map((id) => ({ id, via: got.find((h) => h.id === id)!.via })); }
      // Several places and no word on which: the region is still true, when the source names one.
      else return region ?? { why: 'several', tried: f.sites.join(' | ') };
    } else if (f.sites.length > 1) {
      return region ?? { why: got.length ? 'several' : failed.why ?? 'none', tried: f.sites.join(' | ') };
    }
  }
  const wider = site ?? subregion ?? region;
  const locale = f.locale ?? '';
  const tries = triesFor(locale);
  const plain = tries.filter((t) => !BY_OWNER.test(t.name));
  const anchors = up(site, subregion, region);
  // "below the Tomb of Senenmut (TT 71)", "Tomb of Senenmut (TT 71), below": the object lay beside what the locale
  // names, so nothing that the locale names is its findspot. "Tomb of Hatnefer and Ramose (below TT 71)" names
  // its own tomb outside the brackets and the neighbour inside them.
  const beside = BESIDE.test(locale.replace(/\([^)]*\)/g, ' '));
  const oneTomb = inOneTomb(locale);
  const either = BESIDE.test(locale) || /\bor\b/i.test(locale) || TWO_TOMBS.test(locale);
  const notATomb = (t: Try) => oneTomb || !/^(?:TT|KV|QV|WV)\s?\d/i.test(t.name);
  const closer = beside ? undefined : (oneTomb ? level('tomb', locale, tombNumbers(locale), anchors) : undefined) ??
    (either ? undefined : level('locale', locale, digNumbers(locale), anchors)) ??
    level('locale', locale, plain.filter((t) => t.listed).map((t) => t.name), anchors) ??
    (wider ? level('locale', locale, plain.filter((t) => !t.listed && notATomb(t)).map((t) => t.name), anchors, (id) => ix.within(id, wider.id)) : undefined) ??
    ownerTomb(ix, locale, site ?? subregion);
  const hit = closer ?? wider;
  if (hit) return or && hit === site ? { ...hit, or } : hit;
  if (!any) return undefined;
  // What the report shows for an unlinked findspot: the closest statement that is a real place.
  const closest = named[0];
  if (failed.why) return { why: failed.why, tried: closest ?? failed.name! };
  if (closest) return { why: 'none', tried: closest };
  return { why: 'too-wide', tried: any };
}

/** Two records of one spot: the village Mit Rahina and the ruins of Memphis under it. Gurob, 4 km from Lahun, is another site. */
function sameSpot(ix: NameIndex, a: string, b: string): boolean {
  const pa = ix.point(a);
  const pb = ix.point(b);
  return !!pa && !!pb && km(pa, pb) <= 2;
}

/**
 * A tomb that the source names by its owners: "Tomb of Hatnefer and Ramose (below TT 71)". It is taken only when
 * one tomb record carries the whole name, and that record lies in the very site that the source names. A name
 * that two tombs of the site share names neither.
 */
function ownerTomb(ix: NameIndex, locale: string, site: { id: string } | undefined): { id: string; level: Level; via: string; from: string } | undefined {
  if (!site) return undefined;
  const name = locale.replace(/\([^)]*\)/g, ' ').split(/[,;]/)[0].replace(/\s+/g, ' ').trim();
  if (!BY_OWNER.test(name) || !/^(?:the )?tombs? of\b/i.test(name)) return undefined;
  const c = ix.all(name, ['monument']).filter((e) => ix.parentsOf(e.hit.id).includes(site.id));
  return c.length === 1 ? { id: c[0].hit.id, level: 'tomb', via: name, from: locale } : undefined;
}

// ── Reigns ───────────────────────────────────────────────────────────────────────────────────────────────

// Museum spellings of rulers' names and the names under which a record may be known.
const RULER_TABLE: Record<string, string[]> = {
  'Senwosret I': ['Senusret I', 'Sesostris I'],
  'Senwosret II': ['Senusret II', 'Sesostris II'],
  'Senwosret III': ['Senusret III', 'Sesostris III'],
  'Amenemhat I': ['Amenemhat I', 'Amenemhet I'],
  'Amenemhat II': ['Amenemhat II', 'Amenemhet II'],
  'Amenemhat III': ['Amenemhat III', 'Amenemhet III'],
  'Amenemhat IV': ['Amenemhat IV', 'Amenemhet IV'],
  'Mentuhotep II': ['Mentuhotep II', 'Nebhepetre Mentuhotep II'],
  'Montuhotep II': ['Mentuhotep II'],
  'Mentuhotep III': ['Mentuhotep III'],
  'Ahmose': ['Ahmose I'],
  'Haremhab': ['Horemheb'],
  'Aya': ['Ay'],
  'Snefru': ['Sneferu'],
  'Unis': ['Unas'],
  'Isesi': ['Djedkare Isesi', 'Djedkare'],
  'Niuserre': ['Nyuserre Ini', 'Niuserre'],
  'Khasekhemui': ['Khasekhemwy'],
  'Raneb': ['Nebra', 'Raneb'],
  'Aha': ['Hor-Aha', 'Aha'],
  'Amasis': ['Amasis II', 'Ahmose II'],
  'Taharqo': ['Taharqa'],
  'Shabaqo': ['Shabaka'],
  'Shebitqo': ['Shebitku'],
  'Sheshonq I': ['Shoshenq I'],
  'Painedjem I': ['Pinedjem I'],
  'Painedjem II': ['Pinedjem II'],
  'Sebekhotep II': ['Sobekhotep II'],
  'Sebekhotep III': ['Sobekhotep III'],
  'Sebekhotep IV': ['Sobekhotep IV'],
  'Merneferre Aya': ['Merneferre Ay'],
  'Tawosret': ['Twosret', 'Tausret'],
  'Necho II': ['Necho II', 'Nekau II'],
  'Ptolemy II': ['Ptolemy II Philadelphus'],
  'Ptolemy III Euergetes I': ['Ptolemy III Euergetes'],
  'Ramses II': ['Ramesses II'],
  'Rameses II': ['Ramesses II'],
  'Ramses III': ['Ramesses III'],
  'Tuthmosis III': ['Thutmose III'],
  'Thutmosis III': ['Thutmose III'],
  'Amenophis III': ['Amenhotep III'],
  'Sety I': ['Seti I'],
  'Sety II': ['Seti II'],
  'Khafre': ['Khafre', 'Khafra'],
  'Pepi I': ['Pepi I', 'Pepi I Meryre'],
  'Pepi II': ['Pepi II', 'Pepi II Neferkare'],
  'Merenre': ['Merenre Nemtyemsaf I', 'Merenre I'],
  'Merenre I': ['Merenre Nemtyemsaf I', 'Merenre I'],
  'Radjedef': ['Djedefre', 'Radjedef'],
  'Horaha': ['Hor-Aha'],
  'Tuthmose IV': ['Thutmose IV'],
  'Sethnakht': ['Setnakhte', 'Sethnakht'],
  'Smendes I': ['Smendes'],
  'Tanwetamani': ['Tantamani', 'Tanutamun'],
  'Apophis': ['Apepi', 'Apophis'],
  'Khayan': ['Khyan'],
  'Nekau II': ['Necho II'],
  'Pasebakhenniut I': ['Psusennes I'],
  'Ptolemy II Philadelphos': ['Ptolemy II Philadelphus'],
  'Shoshonq IV': ['Shoshenq IV'],
  'Sheshonq III': ['Shoshenq III'],
  'Seankhkare Mentuhotep III': ['Mentuhotep III'],
  'Neferirkare': ['Neferirkare Kakai', 'Neferirkare'],
  'Menkaure': ['Menkaure'],
  'Nebhepetre Mentuhotep II': ['Mentuhotep II'],
  'Amenhotep IV': ['Akhenaten'],
  'Nyuserre': ['Nyuserre Ini', 'Nyuserre'],
};

// Spellings of the first name of a ruler, each with the spelling that the records use.
const RESPELL: [RegExp, string][] = [
  [/^(?:Thutmosis|Tuthmosis|Tuthmose|Thothmes|Tuthmoses)\b/i, 'Thutmose'],
  [/^(?:Amenophis|Amenhotpe)\b/i, 'Amenhotep'],
  [/^(?:Sesostris|Senwosret|Senostris|Senusert|Senwosre)\b/i, 'Senusret'],
  [/^(?:Psametik|Psammetichus|Psamtek|Psammetik)\b/i, 'Psamtik'],
  [/^(?:Ramses|Rameses|Ramesses)\b/i, 'Ramesses'],
  [/^Sety\b/i, 'Seti'],
  [/^Amenemhet\b/i, 'Amenemhat'],
  [/^Merenptah\b/i, 'Merneptah'],
  [/^(?:Shosheng|Sheshonq|Sheshonk|Shoshonq)\b/i, 'Shoshenq'],
];

/** The names under which a ruler may be known: the name itself, its entry in the table, and its usual spelling. */
export function rulerNames(name: string): string[] {
  const out: string[] = [];
  const push = (n: string) => { for (const x of rulers.get(normName(n)) ?? [n]) if (!out.includes(x)) out.push(x); };
  push(name);
  for (const [re, to] of RESPELL) if (re.test(name)) push(name.replace(re, to));
  return out;
}
const rulers = new Map<string, string[]>(Object.entries(RULER_TABLE).map(([k, v]) => [normName(k), v]));

/**
 * The rulers named in a reign text. "Joint reign of Hatshepsut and Thutmose III" gives both names; "reign of
 * Thutmose II–Early Joint reign" gives Thutmose II. `uncertain` is true when the source hedges ("possibly",
 * "or later", a question mark, "or" between two names).
 */
export function reignNames(text: string | undefined): { names: string[]; uncertain: boolean } {
  if (!text) return { names: [], uncertain: false };
  const uncertain = /\?|\b(?:possibly|probably|perhaps|likely|or|at earliest|slightly)\b/i.test(text);
  const cleaned = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:the |early |late |later |mid-?|middle |sole |joint |co-?)?(?:reigns?|regency|coregency|pontificate|time|years?(?: \d+)?) of\b/gi, ' ')
    .replace(/\b(?:early|late|later|mid|middle|sole|joint reign|joint|reign|possibly|probably|perhaps|likely|slightly|after|before|the death|death|at earliest|or later|or earlier|or slightly later|high priest|king|queen|pharaoh|emperor|year \d+|of)\b/gi, ' ')
    .replace(/\?/g, ' ');
  const names = cleaned.split(/\s*(?:–|—|-(?=[A-Z])|,|;|\/|\band\b|\bor\b|\bto\b)\s*/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => /^[A-Z]/.test(s) && s.length > 2);
  return { names: [...new Set(names)], uncertain };
}

/** The ruler record for a name as a museum writes it. Only a person whose record says that they ruled is taken. */
export function resolveRuler(ix: NameIndex, name: string): Answer {
  let last: Answer = { why: 'none' };
  for (const n of rulerNames(name)) {
    const a = ix.one(n, ['person'], (h) => h.ruler);
    if (a.id) return a;
    if (a.why === 'ambiguous') last = a;
  }
  return last;
}
