// The hard block on terrorist-organisation content (islam.museum, docs/agents/content-safety.md). Pure functions, so that
// the check and its tests share one definition.
//
// This file and its tests are the only ones that may hold a name of the list. Nothing that this file returns holds a name:
// a hit is the NUMBER of the entry in the list, and the place in the text. No tool prints a label or the matched text.
//
// The patterns are written for the normal form of a text (normalise.ts): small letters without accents, one space for
// every hyphen, underscore, slash, apostrophe and line break. A place where an apostrophe may stand is written ` ?`.
import { readFileSync } from 'node:fs';
import { normalise, readings, type Normal } from './normalise.ts';

type Source = {
  label: string;
  /** Latin letters, for the text in small letters. An ending of English, Turkish or Indonesian may follow without an apostrophe. */
  latin?: string;
  /** The same, for a name that is another word with such an ending: no ending may follow. */
  whole?: string;
  /** Acronyms in capitals: with a dot or a space between every two letters, and with an ending. */
  acr?: string[];
  /**
   * The acronyms that also count in small letters where they stand as a whole token of an id, a slug or an address. By
   * default all of them; an acronym that is a common word in small letters is left out here and has its forms in `slug`.
   */
  low?: string[];
  /** Latin letters, for the text with its capitals: names that are common words in small letters. */
  cased?: string;
  /** Arabic script. Any spelling will do: it is folded as the texts are. The particles that are written on the name are allowed for. */
  arab?: string;
  /** For the letters without the folding of Arabic forms: a name that only the Urdu spelling tells from common words. */
  exact?: string;
  /** For ids, slugs and addresses (`Normal.slug`: `_` for a hyphen, an underscore or a dot, `/` for a slash, `*` for emphasis). */
  slug?: string;
  /**
   * The title of the article of the organisation in Arabic script, where the bare words are free in prose. It counts when it is a whole
   * segment of an address or an id, or the whole title of a source, with or without a qualifier in brackets.
   */
  article?: string;
};
type Kind = 'text' | 'cased' | 'exact' | 'slug';
export type Blocked = { label: string } & Partial<Record<Kind, RegExp>>;

const foldArabic = (s: string) => s.replace(/[\u0600-\u06ff]+/g, (w) => normalise(w).text);
/** The endings that Turkish, Indonesian and English write on a name, in the normal form. */
const CASES = 'n?[dt][ae]n?(?:ki\\p{L}*)?|n?[iu]n(?:ki\\p{L}*)?|l[ae]r\\p{L}{0,8}|l[iu]\\p{L}{0,8}|c[iu]\\p{L}{0,6}|s[iu]z\\p{L}{0,6}|y?l[ae]|nya|lah|kah|pun';
const ENDING = `(?:s|es|i[sz]me?|istes?|ists?|[yns]?[iu]n?|[yn]?[ae]|${CASES})`;
/** After an acronym in capitals: no single vowel, which would make other words of it. */
const ENDING_OF_CAPITALS = `(?:s|[yns][iu]n?|[yn][ae]|${CASES})`;
const whole = (s: string) => `(?<!\\p{Script=Latin})(?:${s})(?!\\p{Script=Latin})`;
const latin = (s: string) => `(?<!\\p{Script=Latin})(?:${s})(?:${ENDING})?(?!\\p{Script=Latin})`;
const arabic = (s: string) => `(?<!\\p{Script=Arabic})(?:[وف]?[بلك]?)(?:${foldArabic(s)})(?!\\p{Script=Arabic})`;
/** An acronym, also with a dot or a space between every two letters. */
const acronym = (all: readonly string[]) => `(?<!\\p{Script=Latin})(?:${all.map((a) => `${a}|${[...a].join(' ')}`).join('|')})(?:${ENDING_OF_CAPITALS})?(?!\\p{Script=Latin})`;
/** A whole token of an id, a slug or an address: a hyphen, a slash or a sign of an address stands on one side of it at least. */
const token = (s: string) => `(?:(?<=[/_=&?@.])(?:${s})(?!\\p{L})|(?<!\\p{L})(?:${s})(?=[/_=&?@]))`;
/** A whole segment of an address or an id (the sign before it follows a Latin letter or a digit), then perhaps a qualifier. */
const segment = (s: string) => `(?<=[\\p{Script=Latin}\\p{N}][/=])(?:${foldArabic(s).replaceAll(' ', '[_ ]')})(?:_\\p{L}+){0,4}(?![\\p{L}\\p{N}]|_[\\p{L}\\p{N}])`;

type NonMatch = Partial<Record<Kind, RegExp>>;
const both = (l: string, a: string): NonMatch => ({ text: new RegExp([l && whole(l), a && arabic(a)].filter(Boolean).join('|'), 'gu') });
/** The words after a name that say that armed people are meant. */
const FIGHTERS = 'fighters?|militants?|jihadis?t?s?|gunm[ae]n|terror\\p{L}*|commanders?|affiliates?|caliphate';
/** The words that make a phrase on the early state into a phrase on the organisation. */
const NOT_THE_BOOK = '(?![ _](?:in|of|group|militants?|fighters?|iraq|syria|isis|isil|terror\\w*)(?!\\p{L}))';

/**
 * Phrases that look like a blocked name and are not (docs/agents/content-safety.md, section 3). They are taken out before
 * the patterns are tried. Nobody adds one but the founder.
 *
 * Each one is a complete phrase that cannot be the organisation: the title of a book, a place, a person of the Middle Ages, a
 * goddess, a common noun in its own script. None has an open end: a phrase that the organisation can stand in ("the … in the
 * city of") is no non-match. A writer who means the state of the early Muslims writes other words.
 */
export const NON_MATCHES: NonMatch[] = [
  both('marj dabiq', 'مرج دابق'),
  both('tafsir al manar', 'تفسير المنار'),
  // Persons of the Middle Ages. "Bin" is left out: it is the word for "thousand" in Turkish.
  both('ibn hamas|hamas ibn', 'ابن حماس|حماس بن|حماس ابن'),
  { cased: /Islamic State of Afghanistan(?! Taliban)/g, slug: new RegExp(`islamic_state_of_afghanistan(?!_tal)`, 'g') },
  { cased: new RegExp(`Origins of the Islamic State${NOT_THE_BOOK}`, 'gu'), slug: new RegExp(`origins_of_the_islamic_state${NOT_THE_BOOK}`, 'gu') },
  { cased: /Islamic States in Java/g },
  { cased: /Public Freedoms in the Islamic State/g, slug: /public_freedoms_in_the_islamic_state/g },
  { cased: /The Islamic State(?= and The Islamic Personality)/g },
  both('taliban ilm', 'طالبان علم|طالبا علم'),
  both('hudayr al kata ?ib', 'حضير الكتائب'),
  both('hamasah?', ''),
  { cased: /Ancar Dine/g },
  both('', 'أنصار الإسلام الأرثوذكسي'),
  // The goddess, written as a name is written, in an address too; not where the next word says who is meant.
  { cased: new RegExp(`(?<!\\p{L})Isis(?!\\p{L}| (?:${FIGHTERS}))`, 'gu') },
  // The goddess, in the capitals of a museum label and in the small letters of a slug. "The head of" and "the cult of" stay
  // caught in capitals, because they are said of the organisation too.
  { cased: new RegExp(whole('(?:TEMPLES?|STATUES?|STATUETTES?|FIGURES?|FIGURINES?|BUSTS?|SANCTUARY|SHRINE|PRIEST|PRIESTESS|KNOT|HYMNS? TO|AMULET|STELA) (?:OF )?(?:THE )?(?:GODDESS )?ISIS|GODDESS ISIS|ISIS (?:APHRODITE|FORTUNA|HATHOR|THERMOUTHIS|LACTANS|PELAGIA|PHARIA|COPIA|DEMETER|TYCHE)|ISIS (?:AND|WITH|NURSING|SUCKLING|HOLDING) (?:THE )?(?:INFANT |CHILD )?(?:HORUS|OSIRIS|SERAPIS|HARPOCRATES|NEPHTHYS|ANUBIS)|(?:HORUS|OSIRIS|SERAPIS|HARPOCRATES|NEPHTHYS|ANUBIS) (?:AND|WITH) ISIS'), 'gu') },
  { slug: new RegExp(whole('(?:temples?|statues?|statuettes?|figures?|figurines?|busts?|sanctuary|shrine|priest|priestess|knot|hymns?_to|amulet|stela|(?<!death_)cult)_(?:of_)?(?:the_)?(?:goddess_)?isis|goddess_isis|(?:deity|goddess|god)/isis|isis_temple(?!_)|mysteries_of_isis|min_and_isis|isis_goddess|isis_(?:aphrodite|fortuna|hathor|thermouthis|lactans|pelagia|pharia|copia|demeter|tyche)|isis_(?:and|with|nursing|suckling|holding)_(?:the_)?(?:infant_|child_)?(?:horus|osiris|serapis|harpocrates|nephthys|anubis)|(?:horus|osiris|serapis|harpocrates|nephthys|anubis)_(?:and|with)_isis'), 'gu') },
  // The town of the cities of Ctesiphon, with the words that say so.
  both('(?:town|city) of (?:al )?rumiyah|rumiyah near ctesiphon|(?:al )?rumiya[ht] al ?mada ?in', ''),
  // A mosque and a bank of Tehran.
  both('sepah ?salar|bank (?:e )?sepah|sepah bank', ''),
  // The emperor of Vietnam.
  { cased: new RegExp(whole('GIA LONG'), 'gu'), slug: new RegExp(whole('gia_long'), 'gu') },
];

/**
 * The list. The organisations and media wings are islam.museum's (`scripts/lib/extremism.ts`), which took them from the
 * official designation lists of the EU, the United States, Canada, the United Nations, the United Kingdom, Australia and
 * New Zealand. Each entry has the usual names in English, Arabic, Turkish, Indonesian, French, Urdu and Persian.
 *
 * The number of an entry is its place, counted from 1. A new entry goes to the end, so that a number keeps its meaning.
 *
 * Left out on purpose, because the same letters are something else in a museum: the bare Arabic and Urdu word for
 * "students", the bare Arabic words for "base", "enthusiasm", "youth" and "the party of God", the Arabic name of the
 * Almoravids, the heritage foundation al-Furqan of London, and acronyms that other bodies use (IMU, JAT, HTC, IJU).
 */
const LIST: Source[] = [
  {
    label: 'ISIL',
    acr: ['ISIS', 'ISIL', 'ISKP', 'ISID', 'EIIL', 'NIIS', 'DAIS', 'DEAS', 'DAES'], low: ['ISIS', 'ISIL', 'ISID', 'EIIL', 'NIIS', 'DEAS', 'DAES'],
    cased: `Deas|Daes|Isis (?:${FIGHTERS})|Islamic State|ISLAMIC STATE|(?<!(?:[Uu]n|[Aa]ucun|[Cc]et|[Cc]haque|[Tt]out|[Pp]remier|[Nn]ouvel|[Ff]utur|[Gg]rand) )Etat islamique|ETAT ISLAMIQUE`,
    whole: 'da ?esh|da ?ish',
    latin: 'daesh|daech|islamic state (?:in|of) (?:iraq|syria|al sham|the levant|khorasan|khurasan)|islamic state (?:group|militants?|fighters?)|(?:so called|self (?:styled|proclaimed|declared)) islamic state'
      + '|irak ve (?:sam|suriye|levant) islam devleti|islam devleti orgutu|isid'
      + '|negara islam (?:di )?irak|kelompok negara islam|islamic state di (?:irak|suriah)'
      + '|(?:groupe|organisation) (?:de l )?etat islamique|etat islamique (?:en|d|au) (?:irak|iraq|syrie|levant|khorassan)',
    arab: 'داعش|تنظيم الدولة(?: الإسلامية)?|الدولة الإسلامية في (?:العراق|الشام)|تنظیم دولت اسلامیہ|دولت اسلامیہ (?:عراق|خراسان|تنظیم|فی العراق)|(?:گروه |)(?:دولت|حکومت) اسلامی (?:عراق|خراسان)|گروه دولت اسلامی',
    slug: 'islamic_state', article: 'الدولة الإسلامية|دولت اسلامیہ',
  },
  {
    label: 'ISIL in West Africa', acr: ['ISWAP', 'ISWA', 'EIAO'],
    latin: 'islamic state (?:in |s )?west africa|etat islamique en afrique de l ouest|islam devleti bati afrika\\w*|negara islam (?:di )?afrika barat',
    arab: 'ولاية غرب أفريقيا|الدولة الإسلامية في غرب أفريقيا|دولت اسلامیہ مغربی افریقہ|دولت اسلامی غرب آفریقا',
  },
  {
    label: 'al-Qaida', latin: 'al ?qa ?[ie]dah?|al ?quaida|el ?kaide|al ?kaidah',
    arab: 'تنظيم القاعدة|شبكة القاعدة|القاعدة في (?:بلاد المغرب|جزيرة العرب|شبه القارة|العراق)|القاعدہ (?:نیٹ ورک|تنظیم)|(?:شبکه|گروه|سازمان) القاعده',
    exact: 'القاعدہ', article: 'القاعدة',
  },
  { label: 'al-Qaida in the Arabian Peninsula', acr: ['AQAP', 'AQPA'], latin: 'qaida in the arabian peninsula|kaide arap yarimadasi|qaida (?:di )?(?:semenanjung|jazirah) arab|qaida dans la peninsule arabique' },
  { label: 'al-Qaida in the Maghreb', acr: ['AQIM', 'AQMI'], latin: 'magrip kaide\\w*|islami magrip el ?kaide\\w*|qaida (?:di )?maghrib islam|qaida au maghreb islamique', arab: 'قاعدة المغرب الإسلامي|القاعده مغرب اسلامی' },
  { label: 'al-Qaida in the Indian Subcontinent', acr: ['AQIS'], latin: 'hint alt kitasi el ?kaide\\w*|qaida (?:di )?anak benua india|qaida dans le sous continent indien', arab: 'القاعدہ برصغیر|القاعده شبه ?قاره هند' },
  { label: 'TTP', acr: ['TTP'], latin: 'tehr(?:i|ee)k (?:i |e |ul )?taliban|gerakan taliban pakistan|pakistan taliban\\w*', arab: 'تحریک طالبان|حركة طالبان باكستان|جنبش طالبان پاکستان' },
  {
    label: 'JNIM', acr: ['JNIM', 'GSIM'],
    latin: 'jama ?a(?:t|h) nusrat (?:al|ul) ?islam|jamaah nusrat(?:ul| al) islam|groupe de soutien a l islam|islam(?: i)? ve muslumanlar[ai] destek\\w*|islam ve muslumanlara yardim cemaati',
    arab: 'جماعة نصرة الإسلام|جماعت نصرت الاسلام|گروه نصرت الاسلام|جماعت نصرت اسلام و مسلمین',
  },
  {
    label: 'GIA', acr: ['GIA'], low: [], cased: 'Armed Islamic Group',
    latin: 'groupe islamique arme|armed islamic group of algeria|kelompok islam bersenjata|silahli islam(?:i|cil?)? (?:grup|grubu)',
    arab: 'الجماعة الإسلامية المسلحة|مسلح اسلامی گروپ|مسلح اسلامی گروہ|گروه اسلامی مسلح',
    // In small letters the acronym is a common word of Italian and a name of Vietnam, so a slug needs a word beside it.
    slug: 'armed_islamic_group|gia_(?:algeri\\w*|groupe?s?|militants?|terror\\w*|attack\\w*|attentats?|massacres?|fis|gspc)|(?:algeri\\w*|groupe?s?|fis|gspc)_gia|(?<=/)gia(?![\\p{L}_])',
  },
  { label: 'HASAM', acr: ['HASAM', 'HASM'], latin: 'harakat sawa ?id misr|hasm movement|(?:mouvement|gerakan) hasa?m|hasa?m hareketi', arab: 'حركة حسم|حركة سواعد مصر|تحریک حسم|جنبش حسم' },
  {
    label: 'MUJAO', acr: ['MUJAO', 'MUJWA'],
    latin: 'movement for (?:oneness|unity) and jihad in west africa|mouvement pour l unicite et le jihad en afrique de l ouest|bati afrika(?: da)? (?:tevhid|birlik) ve cihat hareketi|gerakan (?:untuk )?(?:keesaan|tauhid|persatuan) dan jihad di afrika barat',
    arab: 'حركة التوحيد والجهاد(?: في غرب أفريقيا)?|تحریک توحید و جہاد|جنبش توحید و جهاد',
  },
  { label: 'Boko Haram', latin: 'boko ?haram', arab: 'بوكو ?حرام' },
  { label: 'Abu Sayyaf', latin: 'abu ?sayy?aff?|ebu ?seyyaf|abou ?sayy?af', arab: 'أب[ويا] سياف|ابو سیاف' },
  {
    label: 'al-Shabaab', latin: 'al ?shabaab|al ?shabab (?:militants?|group|movement|jihadist|terrorist|organi[sz]ation|insurgent|islamist|somalia)|harakat (?:al |ash )?shabaa?b|es ?sebab|al ?chabaa?b|chebabs|shebabs|gerakan al ?shabab|kelompok al ?shabab',
    arab: 'حركة الشباب المجاهدين|حركة الشباب الصومالية|تنظیم الشباب|صومالی (?:تنظیم )?الشباب|(?:گروه|جنبش) الشباب|الشباب (?:المجاهد[وي]ن|الصومالي)', article: 'الشباب',
  },
  { label: 'al-Nusra', latin: 'jabhat (?:al |an |un )?nusrah?|(?:al|an|en|el) ?nusrah?|nusra front|front (?:al |an )?nosra|al ?nosra|nusra cephesi|front (?:al )?nusra', arab: 'جبهة النصرة|جبہۃ النصرہ|النصرہ فرنٹ|جبهه النصره' },
  { label: 'HTS', acr: ['HTS'], latin: '(?:hay ?[aei]?t|hey ?et)u?(?: al| ut)? tahrir(?: ?(?:al|as|ash|asy|us|es|u|i|i s|u s|el))? ?(?:sh|ch|sy|s)am', arab: '(?:هيئة|ہیئت|هیئت|ہیئۃ) تحرير الشام' },
  { label: 'Hurras al-Din', latin: '(?:tanzim )?h(?:u|ou)rr?as ?(?:(?:al|ad|ud|ed|el) ?)d(?:i|ee)ne?', arab: 'حراس الدين' },
  { label: 'Hamas', latin: 'hamas', article: 'حماس', arab: 'حركة حماس|حركة المقاومة الإسلامية|(?:تنظیم|تحریک|جنبش|سازمان) حماس|حماس (?:تنظیم|تحریک)' },
  {
    label: 'Qassam Brigades', latin: '(?:qass?am|kassam) (?:brigades?|tugay\\w*)|brigades? (?:(?:izz?|ezz?) ?(?:al|ad|ed) ?(?:din|dine) |izzeddine? |ezzedine )?(?:al |el )?(?:qass?am|kassam)',
    arab: 'كتائب (?:الشهيد )?(?:عز الدين )?القسام|(?:ال)?قسام بریگیڈز?|گردان ?های (?:عز ?الدین )?(?:ال)?قسام',
  },
  {
    label: 'Hezbollah', latin: 'he[zs]bo(?:l|ll)ah|hizbo(?:l|ll)ah|hizball?ah|hizbull?ah|he[zs]bull?ah',
    arab: 'حزب الله (?:اللبناني|لبنان)|م[يل]+?يشيا حزب الله|لبنانی (?:تنظیم )?حزب اللہ|حزب اللہ (?:تنظیم|ملیشیا)|جنبش حزب ?الله', article: 'حزب الله',
  },
  { label: "Kata'ib Hezbollah", latin: 'kata ?ib (?:hezb|hizb)\\w*|(?:brigades?|bataillons?) (?:du )?hezbollah|hizbullah tugay\\w*|brigade hizbullah', arab: 'كتائب حزب الله|حزب اللہ بریگیڈز?|گردان ?های حزب ?الله' },
  { label: 'Harakat al-Nujaba', latin: 'harakat (?:hezbollah |hizbullah |hizballah )?(?:al ?|an ?)?nujaba|nuceba hareketi|(?:mouvement|gerakan) (?:al |an )?nujaba', arab: 'حركة (?:حزب الله )?النجباء|(?:تحریک|حرکت|جنبش) (?:ال)?نجباء?' },
  {
    label: 'Taliban', whole: 'talebans?', latin: 'taliban',
    arab: 'حركة طالبان|(?:افغان|پاکستانی|افغانی) طالبان|(?:تنظیم|جنبش|گروه|امارت) طالبان|طالبان (?:حکومت|رہنما|قیادت|حكومة|(?:ال)?أفغانية|أفغانستان|افغانستان|پاکستان|باكستان)|امارت اسلامی افغانستان', article: 'طالبان',
  },
  { label: 'Lashkar-e-Taiba', cased: 'LeT', latin: 'lashkar (?:e |i )?(?:taiba|tayy?[ei]?ba|toiba)|leskeri? ?(?:i )?(?:taybe|tayyibe|tayyiba|taiba)|laskar (?:e )?(?:taiba|tayyiba)|lachkar (?:e )?ta[iy]\\w*ba', arab: 'لشکر طیبہ|لشكر طيبة|عسكر طيبة' },
  { label: 'Lashkar-e-Jhangvi', latin: 'lashkar (?:e |i )?j[ha]*ngvi|leskeri? ?(?:i )?(?:cengvi|jhangvi)|laskar (?:e )?jhangvi|lachkar (?:e )?jhangvi', arab: 'لشکر جھنگوی|لشكر جهن[كغج]وي|لشکر جنگوی' },
  {
    label: 'Jaish-e-Mohammed', latin: 'jaish (?:e|i|ul|al) (?:moham+[ae]d|muham+[ae]d)|ceys ?i muhammed|jaich (?:e )?moham+ed|tentara muhammad pakistan',
    arab: '(?:تنظيم|جماعة|منظمة) جيش محمد|تنظیم جیش محمد|گروه جیش محمد', exact: 'جیش محمد(?! ?(?:علی|بن|ابن|شاہ|غوری|غزنوی))', article: 'جيش محمد',
  },
  { label: 'Haqqani network', latin: 'haqqani network|hakkani (?:agi|sebekesi|orgutu)|jaringan haqqani|reseau haqqani', arab: 'شبكة حقاني|حقانی نیٹ ?ورک|شبکه حقانی' },
  { label: 'Harkat-ul-Mujahideen', latin: 'har[ae]?kat ?(?:ul|al) ?mujahid(?:ee|i)n|hareket ?(?:ul|el) ?mucahidin|harakat (?:ul|al) moudjahidin\\w*', arab: 'حرکت المجاہدین' },
  { label: 'Hizbul Mujahideen', latin: 'hizb ?(?:ul|al) ?mujahid(?:ee|i)n|hizb ?(?:ul|el) ?mucahidin|hizb ?ul ?moudjahidin\\w*', arab: 'حزب المجاهدين' },
  { label: 'Indian Mujahideen', latin: 'indian mujahid(?:ee|i)n|hint mucahi[dt]\\w*|mujahidin india|moudjahidin\\w* indiens', arab: 'انڈین مجاہدین|المجاهد[وي]ن الهنود' },
  { label: 'Jemaah Islamiyah', latin: 'jemaah islamiyy?ah|jemaa?h? islamiya|jama ?a?h? islamiyy?ah? (?:indonesi\\w*|south ?east asia|asia tenggara|militant|organi[sz]\\w*|terror\\w*|kelompok)|cemaah? ?i? ?islamiy+e|endonezya cemaat ?i islamiye\\w*', cased: 'Jamaah Islamiyy?ah', arab: 'الجماعة الإسلامية (?:في )?(?:الإندونيسية|إندونيسيا)|جماعہ اسلامیہ انڈونیشیا|جماعت اسلامیه اندونزی|الجماعة الإسلامية جنوب شرق آسيا' },
  { label: 'Jemaah Anshorut Tauhid', latin: 'jema?a?h an[s]?h?[ao]rut tau?hid|jamaah an[s]?h?[ao]rut tau?hid', arab: 'جماعة أنصار التوحيد|جماعت انصار التوحید' },
  { label: "Jama'at-ul-Mujahideen Bangladesh", acr: ['JMB'], latin: 'jam+a ?a?t ?(?:ul|al)? ?mujahid(?:ee|i)n (?:di |du )?bangladesh|banglades cemaat ?ul mucahidin\\w*', arab: 'جماعت المجاہدین بنگلہ ?دیش|جماعة المجاهدين (?:في )?بنغلاديش|جماعت المجاهدین بنگلادش' },
  { label: 'Ansar al-Sharia', latin: 'an(?:s|sh)ar ?(?:al|ash|as|us|ush|u|ul|el|ach)? ?(?:sh|ch|sy)aria[ht]?|ensar ?(?:us|es|u|ul|el)? ?seria[t]?', arab: 'أنصار الشريعة|انصار شریعت|انصار الشریعت' },
  { label: 'Ansarullah Bangla Team', latin: 'ansar ?(?:ullah|allah|ul islam) bangla', arab: 'انصار ?اللہ بنگلہ|أنصار الله (?:البنغالي|بنغلا)|انصار ?الله بنگلا' },
  { label: 'Ansaru', whole: 'ansaru', latin: 'ansarul? muslimin\\w*|jama ?atu ansar\\w* muslimin\\w*', arab: 'أنصارو|جماعة أنصار المسلمين في بلاد السودان' },
  { label: 'Ansar Bayt al-Maqdis', latin: 'an(?:s|sh)ar (?:bayt?|bait|beit|beyt) ?(?:al|ul) ?ma[qk]dis|ensar ?u? ?(?:beyt|beyti|beyt u) ?l? ?(?:el |ul )?makdis', arab: 'أنصار بيت المقدس' },
  { label: 'Asbat al-Ansar', latin: '(?:asbat|usbat|osbat|isbat) ?(?:al|ul|el) ?ansh?ar|usbet ?(?:ul|u l|el) ?ensar', arab: 'عصبة الأنصار|عصبت الانصار' },
  {
    label: 'Palestinian Islamic Jihad', acr: ['PIJ'],
    latin: 'palestinian islamic jihad|islamic jihad movement in palestine|filistin islam(?:i)? cihad\\w*|jihad islam(?:i)? palestina|jihad islamique palestinien\\w*|jihad islamique en palestine|mouvement du jihad islamique',
    arab: 'حركة الجهاد الإسلامي|الجهاد الإسلامي (?:الفلسطيني|في فلسطين)|سرايا القدس|فلسطینی اسلامی جہاد|(?:جنبش )?جهاد اسلامی فلسطین|تحریک جہاد اسلامی',
  },
  { label: 'Abdullah Azzam Brigades', latin: 'abd(?:a|u)ll?ah azzam (?:brigades?|tugay\\w*)|brigades? (?:d |de )?abd(?:a|u)ll?ah azzam', arab: 'كتائب عبد ?الله عزام|عبد ?اللہ عزام بریگیڈز?|گردان ?های عبد ?الله عزام' },
  { label: 'al-Ashtar Brigades', latin: '(?:al ?|el ?)?(?:ashtar|ester) (?:brigades?|tugay\\w*)|(?:brigades?|saraya) (?:al ?|el ?)?a(?:s|c)htar', arab: 'سرايا الأشتر|(?:ال)?اشتر بریگیڈز?|گردان ?های (?:ال)?اشتر' },
  {
    label: 'al-Aqsa Martyrs Brigades', latin: '(?:al ?|el ?)?aqsa martyrs? (?:s )?brigades?|(?:el |mescid i )?aksa sehitleri tugay\\w*|brigade (?:para )?(?:syuhada|martir) al ?aqsa|brigades? des martyrs d al ?aqsa',
    arab: 'كتائب شهداء الأقصى|شہدائے (?:ال)?اقصیٰ بریگیڈز?|الاقصیٰ شہدا(?:ء)? بریگیڈز?|گردان ?های شهدای (?:ال)?اقصی',
  },
  { label: 'al-Murabitoun', latin: 'al ?murabitoun|al ?mourabitoune?|el ?murabitun orgutu|kelompok al ?murabitun', arab: '(?:تنظيم|جماعة|حركة) المرابط[وي]ن|المرابطون تنظیم|گروه المرابطون' },
  {
    label: "al-Muwaqi'un bil-Dima", latin: '(?:al ?)?muwaqq?i ?[uo]+n bi ?(?:l|d|ad|al)? ?dima ?|signed in blood battalion|signatories in blood|signataires par le sang|kanla imza(?: atanlar)?(?: tugay\\w*)?|batalion (?:bertanda|tanda) tangan (?:dengan )?darah',
    arab: '(?:كتيبة )?الموقع[وي]ن بالدما?ء?|امضاکنندگان با خون',
  },
  {
    label: "al-Gama'a al-Islamiyya", latin: '(?:al ?)?gam[a ]?a ?a?h? ?(?:al ?)?islami(?:yya|ya|yah|ja)|al ?jama ?a al ?islamiyya|(?:el ?)?cemaat ?(?:ul|u l|el) ?islamiyy?e|jamaah islamiyah mesir',
    arab: 'الجماعة الإسلامية (?:في مصر|المصرية|بمصر)|مصری (?:تنظیم )?الجماعہ الاسلامیہ|جماعت اسلامی(?:ه)? مصر',
  },
  { label: 'al-Ittihad al-Islamiya', latin: 'al ?ittihad al ?islami(?:ya|yya|yah)|(?:al |el )?ittihad (?:al |el )?islami (?:somal\\w*|in somalia|en somalie|di somalia)|somali islam birligi', arab: 'الاتحاد الإسلامي (?:الصومالي|في الصومال)|الاتحاد الاسلامی صومال\\p{L}*' },
  { label: 'Caucasus Emirate', latin: 'caucasus emirate|imarat kavkaz|emirat (?:islamique )?du caucase|kafkas(?:ya)? emirligi|(?:ke)?emirat(?:an)? kaukasus', arab: 'إمارة القوقاز(?: الإسلامية)?|امارت (?:اسلامی )?(?:قفقاز|قفقاس)' },
  { label: 'Egyptian Islamic Jihad', acr: ['EIJ'], latin: 'egyptian islamic jihad|misir islam(?:i)? cihad\\w*|jihad islam(?:i)? mesir|jihad islamique (?:egyptien\\w*|en egypte)', arab: 'الجهاد الإسلامي المصري|جماعة الجهاد (?:الإسلامي )?(?:المصرية|في مصر)|مصری اسلامی جہاد|جهاد اسلامی مصر' },
  { label: 'Islamic Jihad Group', latin: 'islamic jihad group|islami cihad (?:grubu|orgutu)|(?:grup|kelompok) jihad islam|groupe (?:du )?jihad islamique', arab: 'جماعة الجهاد الإسلامي|اسلامی جہاد گروپ|گروه جهاد اسلامی' },
  { label: 'Islamic Jihad Union', latin: 'islamic jihad union|islami cihad birligi|(?:persatuan|uni) jihad islam|union du jihad islamique', arab: 'اتحاد الجهاد الإسلامي|اسلامی جہاد یونین|اتحادیه جهاد اسلامی' },
  { label: 'Eastern Turkistan Islamic Movement', acr: ['ETIM', 'ETIP'], latin: 'east(?:ern)? turk[ie]stan islamic (?:movement|party)|dogu turkistan islam(?:i)? hareketi|gerakan islam turk[ie]stan timur|mouvement islamique du turk[ie]stan oriental', arab: 'الحركة الإسلامية (?:ل|في )تركستان الشرقية|حركة تركستان الشرقية الإسلامية|مشرقی ترکستان (?:کی )?اسلامی تحریک|جنبش اسلامی ترکستان شرقی' },
  { label: 'Turkistan Islamic Party', latin: 'turk[ie]stan islamic party|turkistan islam(?:i)? partisi|partai islam turk[ie]stan|parti islamique (?:du |de )turk[ie]stan', arab: 'الحزب الإسلامي التركستاني|ترکستان اسلامی پارٹی|حزب اسلامی ترکستان' },
  { label: 'Fatemiyoun', latin: 'fatemiyo?un|(?:liwa|brigade|division)(?: des)? fatimiy+o?un|fatimiy+un tugay\\w*', arab: 'لواء (?:ال)?فاطميون|فاطمیون (?:بریگیڈ|ڈویژن)|لشکر فاطمیون' },
  { label: 'Macina Liberation Front', latin: 'macina liberation front|front de liberation du macina|macina kurtulus cephesi|front pembebasan macina|kat[ie]ba(?:t)? (?:du )?macina', arab: 'جبهة تحرير ماسينا|كتيبة ماسينا|ماسینا لبریشن فرنٹ|جبهه (?:آزادی ?بخش|رهایی ?بخش) ماسینا' },
  { label: 'Harakat al-Sabireen', latin: 'harakat (?:al ?|as ?|es ?)?sabir(?:ee|i)n|sabirin hareketi|(?:mouvement|gerakan) (?:al |as |es )?sabir(?:i|ee)n', arab: 'حركة الصابرين|(?:تحریک|جنبش) صابرین' },
  { label: 'Hezb-e Islami Gulbuddin', latin: '(?:he[zs]b|hizb) ?(?:e |i )?islami (?:de )?gulb[ue]dd?in|parti islamique de gulbuddin|partai islam gulbuddin', arab: 'حزب اسلامی (?:گلبدین|حکمتیار)|الحزب الإسلامي (?:قلب الدين|حكمتيار)' },
  { label: 'IRFAN', cased: 'IRFAN Canada', latin: 'international relief fund for the afflicted and needy|fonds international de secours (?:pour les|aux) affliges et (?:les |aux )?necessiteux', arab: 'الصندوق الدولي لإغاثة المنكوبين والمحتاجين' },
  { label: 'Islamic Movement of Uzbekistan', latin: 'islamic movement of uzbekistan|ozbekistan islam(?:i)? hareketi|gerakan islam uzbekistan|mouvement islamique d ouzbekistan', arab: 'الحركة الإسلامية (?:الأوزبكية|في أوزبكستان|لأوزبكستان)|اسلامی تحریک ازبکستان|ازبکستان (?:کی )?اسلامی تحریک|جنبش اسلامی ازبکستان' },
  { label: 'Islamic Army of Aden', latin: 'islamic army of aden|aden(?: abyan)? islam(?:i)? ordusu|tentara islam aden|armee islamique d ?aden', arab: 'جيش عدن(?: أبين)? الإسلامي|عدن اسلامی فوج|ارتش اسلامی عدن' },
  { label: 'Jaysh al-Muhajirin wal-Ansar', latin: 'ja[iy]sh (?:al ?|ul ?)?muhajir(?:i|ee)n wa ?(?:l|al)? ?ansar|muhacir(?:ler|in) ve ensar ordusu|tentara muhajirin (?:dan|wal) ansh?ar|armee des (?:emigrants|mouhadjirin|mouhajirin) et des (?:partisans|ansars?)', arab: 'جيش المهاجرين والأنصار|جیش المہاجرین و ?الانصار|ارتش مهاجرین و انصار' },
  { label: 'Jund al-Aqsa', latin: 'jo?und ?(?:al|ul|el) ?aqsa|cund ?(?:ul|el|u l) ?aksa', arab: 'جند الأقصى' },
  { label: 'Jund al-Khalifa', latin: 'jo?und ?(?:al|ul|el) ?(?:khalifah?|khilafah?)|cund ?(?:ul|el|u l) ?hilafe', arab: '(?:تنظيم|جماعة) جند الخلافة|جند الخلیفہ|گروه جند الخلافه' },
  { label: 'Ummah Tameer-e-Nau', latin: 'umm?ah? ta ?m(?:ee|i)r (?:e|i) (?:nau|naw|nev)', arab: 'امہ تعمیر نو|امت تعمیر نو|أمة تعمير(?: إي)? نو' },
  { label: 'Lebanese Muslim Brotherhood', latin: 'lebanese muslim brotherhood|muslim brotherhood (?:in|of) lebanon|lubnan musluman kardesler\\w*|ikhwanul muslimin (?:di )?lebanon|freres musulmans (?:libanais|du liban|au liban)', arab: 'الإخوان المسلم[وي]ن (?:في لبنان|اللبناني[وي]ن)|لبنانی اخوان المسلمین|اخوان ?المسلمین لبنان' },
  { label: 'Houthis', latin: 'ansar ?allah|houthis?|al houthi|houthistes?|husiler\\w*|husi (?:hareketi|milisleri)|huthis|huthi movement', arab: '(?:ال|ل)?حوثي(?:ون|ين|ة|ا|وں|ان| ها)?|(?:جماعة|حركة|جنبش|تنظیم) أنصار ?الله|أنصار ?الله (?:اليمن\\p{L}*|یمن|الحوثي\\p{L}*)', article: 'أنصار الله' },
  {
    label: 'IRGC', acr: ['IRGC', 'CGRI'],
    whole: 'sepah',
    latin: 'irgc|(?:islamic )?revolutionary guards?(?: corps)?|pasdarans?|devrim muhafizlari|garda revolusi|(?:corps des )?gardiens de la revolution|gardes revolutionnaires',
    arab: 'الحرس الثوري|سپاه پاسداران|پاسداران|سپاہ پاسداران',
  },
  { label: 'Hizb ut-Tahrir', latin: 'hizb ?(?:ut|al|at|ul|u t|et|et t)? ?tahrir|hizbut ?tahrir|he[zs]b ?(?:ut|al|et) ?tahrir', arab: 'حزب التحرير' },
  { label: 'Ansar al-Islam', latin: 'an(?:s|sh)ar ?(?:al|ul|el|oul) ?islam|ensar ?(?:ul|el|u l) ?islam', arab: 'أنصار الإسلام' },
  { label: 'Ansar Dine', latin: 'an(?:s|sh)ar (?:al |ad |ed |ud )?dine|ansar ?eddine|ansar (?:ad|ed) din|ensar ?(?:ud|ed) ?din', arab: 'أنصار الدين' },
  {
    label: 'Sudanese Muslim Brotherhood', latin: 'sudanese muslim brotherhood|muslim brotherhood (?:in|of) sudan|sudanese islamic movement|sudan musluman kardesler\\w*|ikhwanul muslimin (?:di )?sudan|freres musulmans (?:soudanais|du soudan|au soudan)|mouvement islamique soudanais',
    arab: 'الإخوان المسلم[وي]ن (?:في السودان|بالسودان|السوداني[وي]ن)|الحركة الإسلامية السودانية|سوڈانی اخوان المسلمین|اخوان ?المسلمین سودان',
  },
  { label: 'Amaq', whole: 'amaq', latin: 'amaq (?:news|agency|haber)|amak (?:ajansi|haber)', arab: '(?:وكالة|شبكة) أعماق|اعماق (?:نیوز|خبر رساں)|خبرگزاری اعماق' },
  { label: 'Rumiyah', whole: 'rumiyah|roumiyah', latin: 'rumiyye dergisi|(?:magazine|revue) roumiy+ah?|rumiyya magazine', arab: 'مجلة رومية|رومية مجلة|رسالہ رومیہ|رومیہ میگزین' },
  { label: 'Dabiq (magazine)', latin: 'dabiq,? (?:magazine|revue|majalah|issue|dergisi)|magazine,? dabiq|issues? of dabiq|majalah dabiq|(?:revue|numeros?) (?:de )?dabiq', arab: 'مجلة دابق|دابق مجلة|رسالہ دابق|دابق میگزین', slug: '(?<=[*])dabiq(?=[*]|$)' },
  { label: 'as-Sahab', whole: 'as ?sahab', latin: 'as ?sahab (?:media|foundation)|es ?sehab medya\\w*|al ?sahab media', arab: '(?:مؤسسة|موسسه) السحاب|السحاب (?:میڈیا|للإنتاج)' },
  { label: 'al-Malahem', latin: 'al ?malahem|al ?malahim media|el ?melahim medya\\w*|media al ?malahim', arab: '(?:مؤسسة|موسسه) الملاحم|الملاحم میڈیا' },
  { label: 'az-Zallaqa', latin: 'az ?zallaqa|ez ?zellaka medya\\w*|fondation (?:az ?|al ?)?zallaqa|media (?:az ?)?zallaqa', arab: '(?:مؤسسة|موسسه) الزلاقة|الزلاقہ میڈیا' },
  { label: 'al-Kataib media', latin: 'al ?kata ?ib (?:media|foundation)|el ?ketaib medya\\w*|media al ?kata ?ib|fondation al ?kata ?ib', arab: 'مؤسسة الكتائب للإنتاج|الکتائب میڈیا|موسسه الکتائب' },
  { label: 'al-Furqan media', latin: 'al ?furqan media|el ?furkan medya\\w*|medias? al ?fo?urqan', arab: 'مؤسسة الفرقان للإ(?:نتاج|علام)|الفرقان میڈیا|موسسه رسانه ای الفرقان' },
  { label: 'al-Hayat media', latin: 'al ?hayat media|el ?hayat medya\\w*|media al ?hayat|centre (?:mediatique |media )al ?hayat', arab: 'مركز الحياة للإعلام|الحیات? میڈیا|الحیاۃ میڈیا|مرکز رسانه ای الحیات' },
  { label: "I'tisam media", latin: '(?:al ?)?i ?tisam media|itisam medya\\w*|media (?:al ?)?i ?tisam', arab: 'مؤسسة الاعتصام للإ(?:نتاج|علام)|الاعتصام میڈیا|موسسه رسانه ای الاعتصام' },
  { label: 'al-Aqsa TV', latin: 'al ?aqsa (?:tv|television|channel)|el ?aksa (?:tv|televizyonu)|(?:tv|televisi|television|chaine) al ?aqsa', arab: 'قناة الأقصى|الاقصیٰ ٹی ?وی|(?:شبکه|تلویزیون) الاقصی' },
  { label: 'al-Manar TV', latin: 'almanar com|al ?manar (?:tv|television|channel)|el ?menar (?:tv|televizyonu)|(?:tv|televisi|television|chaine) al ?manar', arab: 'قناة المنار|المنار ٹی ?وی|(?:شبکه|تلویزیون) المنار' },
];

/** The patterns of one entry, or of many at once. */
function patternsOf(all: readonly Source[]): Partial<Record<Kind, string>> {
  const of = (key: 'latin' | 'whole' | 'arab' | 'cased' | 'exact' | 'slug' | 'article') => all.flatMap((s) => s[key] ?? []).join('|');
  const acr = all.flatMap((s) => s.acr ?? []);
  const low = all.flatMap((s) => s.low ?? s.acr ?? []).map((a) => a.toLowerCase()).join('|');
  const some = (key: Parameters<typeof of>[0], make: (s: string) => string) => (of(key) ? [make(of(key))] : []);
  const kinds: Record<Kind, string[]> = {
    text: [...some('latin', latin), ...some('whole', whole), ...some('arab', arabic)],
    cased: [...some('cased', whole), ...(acr.length ? [acronym(acr)] : [])],
    exact: some('exact', (s) => `(?<!\\p{Script=Arabic})(?:[وف]?[بلك]?)(?:${s})(?!\\p{Script=Arabic})`),
    slug: [...some('slug', whole), ...some('article', segment), ...(low ? [token(low)] : [])],
  };
  return Object.fromEntries(Object.entries(kinds).filter(([, p]) => p.length).map(([k, p]) => [k, p.join('|')]));
}
const KINDS: readonly Kind[] = ['text', 'cased', 'exact', 'slug'];
const compile = (p: Partial<Record<Kind, string>>, flags = 'u') => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, new RegExp(v, flags)])) as Partial<Record<Kind, RegExp>>;

export const BLOCKED: Blocked[] = LIST.map((s) => ({ label: s.label, ...compile(patternsOf([s])) }));
/** The titles of the articles, for a text that is the title of a source: the whole title, with or without a qualifier. */
const TITLES = LIST.map((s) => (s.article ? new RegExp(`^ ?(?:${foldArabic(s.article)})(?: \\p{L}+){0,3}$`, 'u') : undefined));
const QUALIFIED = /^\s*[^()[\]]+(?:[([][^()[\]]*[)\]])?\s*$/u;

/** Every pattern of one kind at once. Nearly every text has no hit, and four questions say so. */
const ANY = compile(patternsOf(LIST));
const mayHit = (n: Normal): boolean => KINDS.some((k) => ANY[k]!.test(n[k]));

const ARABIC = /[\u0600-\u06ff]/;
/** The article after the particle lam loses its alef: "لل" is "ال" with the particle. The word "لله" is another one. */
const LAM = /(?<!\p{Script=Arabic})([وف]?)لل(?!ه(?!\p{Script=Arabic}))(?=\p{Script=Arabic}{2})/gu;
function withArticle(n: Normal): Normal[] {
  if (!ARABIC.test(n.text)) return [n];
  const turn = (s: string) => s.replace(LAM, '$1ال');
  const text = turn(n.text);
  return text === n.text ? [n] : [n, { ...n, text, exact: turn(n.exact), slug: turn(n.slug) }];
}

/** A hit: the number of the entry in the list, counted from 1, and the place in the source where the match starts. */
export interface Hit { entry: number; at: number }

/** A text without its non-matches; every place stays where it is. */
function withoutNonMatches(n: Normal): Normal {
  const out = { ...n };
  for (const nm of NON_MATCHES) for (const k of KINDS) {
    for (const m of nm[k] ? [...out[k].matchAll(nm[k])] : []) {
      const fill = '\ufffc'.repeat(m[0].length);
      for (const to of KINDS) out[to] = out[to].slice(0, m.index) + fill + out[to].slice(m.index + m[0].length);
    }
  }
  return out;
}

// Strings that a person read and found harmless (schema/blocked-reviewed.json), such as the address of a tomb whose owner
// bears the name of a goddess. Each is cut out only where it stands whole, so a longer word or address is still read.
type Reviewed = { text: string; file?: string; why: string };
export const REVIEWED: readonly Reviewed[] = (JSON.parse(readFileSync(new URL('../../schema/blocked-reviewed.json', import.meta.url), 'utf8')) as { entries: Reviewed[] }).entries;
const exactly = (list: readonly Reviewed[]) => (list.length
  ? new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${list.map((r) => r.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_-])`, 'gu') : undefined);
const EVERYWHERE = exactly(REVIEWED.filter((r) => !r.file));
const fill = (text: string, re: RegExp | undefined): string => (re ? text.replace(re, (m) => '\ufffc'.repeat(m.length)) : text);
/** The text of a file without the strings that are reviewed for this file alone. Every place in the text stays the same. */
export const withoutReviewed = (file: string, text: string): string => fill(text, exactly(REVIEWED.filter((r) => r.file && (r.file === file || file === 'schema/blocked-reviewed.json'))));

/** Every reading of a text that may name an entry, without the non-matches. */
function* suspects(source: string): Generator<Normal> {
  for (const reading of readings(fill(source, EVERYWHERE))) for (const n of withArticle(reading)) if (mayHit(n)) yield withoutNonMatches(n);
}

/** Every entry of the list that `source` names, once each, in the order of the list. */
export function findBlocked(source: string): Hit[] {
  const first = new Map<number, number>();
  for (const n of suspects(source)) {
    BLOCKED.forEach((b, i) => {
      for (const k of KINDS) {
        const m = b[k]?.exec(n[k]);
        const at = m ? n.at[m.index] ?? 0 : Infinity;
        if (at < (first.get(i + 1) ?? Infinity)) first.set(i + 1, at);
      }
    });
  }
  return [...first].map(([entry, at]) => ({ entry, at })).sort((a, b) => a.entry - b.entry);
}

/** The entries that the title of a source names. The bare words of an article, free in prose, are caught here when they are the whole title. */
export function findBlockedTitle(title: string): Hit[] {
  const hits = findBlocked(title);
  if (!ARABIC.test(title) || !QUALIFIED.test(title)) return hits;
  const bare = normalise(title.replace(/[([].*$/su, '')).text.trim();
  TITLES.forEach((t, i) => { if (t?.test(bare) && !bare.replace(t, '') && !hits.some((h) => h.entry === i + 1)) hits.push({ entry: i + 1, at: 0 }); });
  return hits.sort((a, b) => a.entry - b.entry);
}

/** What stands in the place of a name in a message. */
const inPlace = (entry: number) => `[blocked entry ${entry}]`;
/**
 * A message, a log line or an error without the names of the list: each one is replaced by the number of its entry. Text
 * that names nothing comes back as it is. Where a name cannot be cut out, nothing of the text is left.
 */
export function redact(message: string): string {
  let out = message;
  for (let round = 0; round < 8; round++) {
    const spans: { from: number; to: number; entry: number }[] = [];
    for (const n of suspects(out)) BLOCKED.forEach((b, i) => {
      for (const k of KINDS) for (const m of b[k] ? n[k].matchAll(new RegExp(b[k].source, 'gu')) : []) {
        const from = n.at[m.index] ?? 0;
        // The end is the next character that comes from another place: a run of percent-encoding goes as a whole.
        let e = m.index + m[0].length;
        const last = n.at[e - 1] ?? from;
        while (e < n.at.length && n.at[e]! <= last) e++;
        spans.push({ from, to: Math.max(n.at[e] ?? out.length, from + 1), entry: i + 1 });
      }
    });
    if (!spans.length) return out;
    spans.sort((a, b) => a.from - b.from || b.to - a.to);
    let text = '';
    let done = 0;
    for (const s of spans) {
      if (s.from < done) { if (s.to > done) done = s.to; continue; }
      text += out.slice(done, s.from) + inPlace(s.entry);
      done = s.to;
    }
    out = text + out.slice(done);
  }
  return [...new Set(findBlocked(message).map((h) => inPlace(h.entry)))].join(' ');
}

/** Entity ids ("class/slug") listed in backticks in the exceptions document. */
export function parseExceptions(md: string): Set<string> {
  const ids = new Set<string>();
  for (const m of md.matchAll(/^- `([a-z_]+\/[^`]+)`/gm)) ids.add(m[1]!);
  return ids;
}

/** "class/slug" for a data or content path, or null for files that are not entities. */
export function entityOfPath(p: string): string | null {
  const m = /^(?:data|content)\/(?:[a-z]{2}\/)?([a-z_]+)\/([^/]+)\.(?:yaml|md)$/.exec(p.replace(/\\/g, '/'));
  return m && !m[2]!.startsWith('_') ? `${m[1]}/${m[2]}` : null;
}
