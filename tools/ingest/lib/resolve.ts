// Links the words of a museum record to records of this museum: a findspot to a place or a monument, a reign to a
// ruler, a dynasty number to a dynasty.
//
// The index is built from the records that are in `data/` when a tool runs. A place that has no record today gets
// its edge on the first run after its record arrives, with no change to this code. The resolver is conservative:
// it links a name only when one record answers to it. Everything it cannot link is counted, and the tools write
// the counts to a work file for a person to read.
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

export type Hit = { id: string; cls: string; kind: string; imp: number; ruler: boolean };
type Entry = { hit: Hit; /** The name is the label of the record, not one of its other names. */ label: boolean };
export type Answer = { id?: string; why: 'ok' | 'none' | 'ambiguous'; ids?: string[] };

const LATIN = /^[\u0000-\u024f\u1e00-\u1eff\u02b0-\u02ff\u2010-\u201f]+$/;
const RULER_WORDS = /\b(?:pharaoh|king|queen|emperor|empress|sultan|caliph|khedive|ruler|viceroy|wali|high priest of amun)\b/i;
export const INDEXED = ['place', 'monument', 'person', 'state'];

export class NameIndex {
  private map = new Map<string, Entry[]>();
  private dynasties = new Map<number, string[]>();
  /** The records that a record is part of or lies in. */
  private parents = new Map<string, string[]>();

  /** Builds the index from records. Only places, monuments, persons and states are read. */
  static fromRecords(recs: Iterable<Rec>): NameIndex {
    const ix = new NameIndex();
    for (const r of recs) {
      const cls = r.id.slice(0, r.id.indexOf('/'));
      if (!INDEXED.includes(cls)) continue;
      const hit: Hit = {
        id: r.id, cls, kind: r.kind, imp: r.imp ?? 3,
        ruler: cls === 'person' && (RULER_WORDS.test(r.desc ?? '') ||
          (r.rel ?? []).some((e) => e[0] === 'ruler_of' || (e[0] === 'member_of' && /^state\/.*dynasty/.test(e[1])))),
      };
      const names = new Set<string>([r.label]);
      for (const n of r.names ?? []) if (n.t && (n.lang.startsWith('en') || LATIN.test(n.t))) names.add(n.t);
      for (const n of [...names]) {
        // "Amarna (Akhetaten)": the name without the part in brackets is a name too.
        const bare = n.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
        if (bare && bare !== n) names.add(bare);
      }
      const labels = new Set([r.label, r.label.replace(/\s*\([^)]*\)\s*/g, ' ').trim()]);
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
  'Fayum': ['Faiyum', 'Fayum', 'Faiyum Oasis', 'Al Fayyum'],
  'Fayum District': ['Faiyum', 'Fayum', 'Faiyum Oasis', 'Al Fayyum'],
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
  'Southern Asasif': ['South Asasif', 'Asasif', 'El-Assasif'],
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
  'Girga': ['Girga', 'Thinis'],
  'Medinet el-Fayum': ['Faiyum', 'Crocodilopolis', 'Medinet el-Fayum'],
  'North Saqqara': ['Saqqara'],
  'South Saqqara': ['Saqqara'],
  'Abusir el-Meleq': ['Abusir el-Meleq'],
  'Thinis': ['Thinis', 'Girga'],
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
  'Hibis': ['Temple of Hibis', 'Hibis'],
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
  const clean = text.replace(/\b(?:probably|possibly|perhaps|said to be|near|vicinity of|area of|region of)\b/gi, ' ').replace(/\?/g, ' ');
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
// "Tomb of Wah (MMA 1102)" at Asasif is not the Theban tomb TT 22 of another Wah. Such a name is never tried.
const BY_OWNER = /^(?:the )?(?:tombs?|burials?|pits?|shafts?|graves?|mastabas?|chapels?|coffins?|houses?|caches?|embalming caches?|foundation deposits?|chambers?) of\b/i;

/** The excavation numbers in a locale that name one tomb: "MMA 60", "CC 37". */
export function digNumbers(locale: string | undefined): string[] {
  if (!locale) return [];
  const out: string[] = [];
  for (const m of locale.matchAll(/\b(MMA|CC)\s?(\d{1,4}[A-Z]?)\b/g)) out.push(`${m[1]} ${m[2]}`, `Tomb ${m[1]} ${m[2]}`);
  return [...new Set(out)];
}

export type Level = 'tomb' | 'locale' | 'subregion' | 'region' | 'site';
export type SpotAnswer =
  | { id: string; level: Level; via: string }
  | { id?: undefined; why: 'none' | 'ambiguous' | 'too-wide'; tried: string };

/**
 * The record for a findspot. The closest statement is tried first: a tomb number in the locale, the name of the
 * locale, the subregion, the region. The first one that names exactly one record wins.
 *
 * A locale is a part of a site ("Temple of Amun", "Western Cemetery"), and many sites have a part of the same
 * name. So the name of a locale is taken only when it stands in the table of museum spellings, or when the
 * record it names is a part of the record that the subregion or the region names.
 *
 * `site` is the place string of a source that names the town or the site itself (Penn, the Fitzwilliam, the
 * Smithsonian). It is the closest statement of such a source, so it is tried before the subregion.
 */
export function resolveFindspot(ix: NameIndex, f: Findspot & { site?: string }): SpotAnswer | undefined {
  let ambiguous: string | undefined;
  const first = (level: Level, names: string[], ok?: (id: string) => boolean): SpotAnswer | undefined => {
    for (const n of names) {
      const a = ix.one(n, SPOT_CLASSES, spotOnly);
      if (a.id && (!ok || ok(a.id))) return { id: a.id, level, via: n };
      if (a.why === 'ambiguous' && !ambiguous) ambiguous = n;
    }
    return undefined;
  };
  const wider = first('site', f.site ? namesFor(f.site) : []) ??
    first('subregion', f.subregion ? namesFor(f.subregion) : []) ??
    first('region', f.region ? namesFor(f.region) : []);
  const locale = f.locale ?? '';
  const tries = triesFor(locale).filter((t) => !BY_OWNER.test(t.name));
  const closer = first('tomb', tombNumbers(locale)) ??
    first('locale', digNumbers(locale)) ??
    first('locale', tries.filter((t) => t.listed).map((t) => t.name)) ??
    (wider?.id ? first('locale', tries.filter((t) => !t.listed).map((t) => t.name), (id) => ix.within(id, wider.id!)) : undefined);
  const hit = closer ?? wider;
  if (hit) return hit;
  // What the report shows for an unlinked findspot: the closest statement that is a real place.
  const closest = [f.site, f.subregion, f.region].find((s) => s && namesFor(s).length > 0);
  if (ambiguous) return { why: 'ambiguous', tried: closest ?? ambiguous };
  if (closest) return { why: 'none', tried: closest };
  const any = [f.site, f.subregion, f.region, f.country].find((s) => s && s.trim());
  return any ? { why: 'too-wide', tried: any } : undefined;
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
