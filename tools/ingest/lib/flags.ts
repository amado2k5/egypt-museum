// Two handling flags that are decided from the words of a source record.
//
// `human-remains`: the picture shows the remains of a person. The page shows it only behind a notice (D30).
// `prophet-depiction`: the object is a figurative depiction of a prophet or of a Companion of the Prophet
// Muhammad. The rule comes from islam.museum and is strict: such a picture is never shown, historical art
// included. The record and its text stay; the picture is not derived, not packed and not shown.
//
// Both are text classifiers. They cannot see the picture, so they lean to the safe side where the words leave a
// doubt, and every run prints samples for a person to review.

export type FlagText = {
  /** The source's name for the kind of thing ("Mummy", "Stela", "Icon"). */
  name?: string;
  title?: string;
  medium?: string;
  /** Longer text of the source. Only its clear statements count. */
  desc?: string;
};

const ANIMAL = '(?:animal|bat|camel|cat|kitten|dog|puppy|jackal|ibis|falcon|hawk|bird|crocodile|baboon|monkey|ape|fish|snake|' +
  'serpent|cobra|lizard|shrew|mouse|rat|ram|sheep|goat|gazelle|antelope|bull|calf|cow|ox|cattle|duck|goose|pigeon|' +
  'eagle|vulture|scarab|beetle|ichneumon|mongoose|lion|horse|donkey|pig|hippopotamus|turtle|frog|eel|beef|meat|food|' +
  'shrewmouse|shrewmice|shrews|canid|feline|reptile|rodent|ibises|fishes|leviathan|mammoth|mastodon|whale|elephant|' +
  'dinosaur|fossil)';

// Phrases that hold the word "mummy" or "skull" and are not the remains of a person. They are taken out of the
// text before the test.
const HARMLESS: RegExp[] = [
  // Things made for a mummy or found on one.
  /\bmumm(?:y|ies)[- ](?:masks?|boards?|bandages?|bands?|wrappings?|cloths?|labels?|tags?|tickets?|cases?|portraits?|shrouds?|covers?|coverings?|cartonnages?|nets?|netting|trappings|amulets?|beads?|coffins?|linen|pits?|chambers?|caches?|brown|plaques?|foot ?cases?|beds?|biers?|decorations?|ornaments?|pectorals?|collars?|aprons?|sandals?|figures?|figurines?|statuettes?|goods|braces|straps?|stolas?|tapes?|ties|pads?|padding|binding|stuffing|packing|dust|pigment|paint)\b/g,
  /\bmummiform\b/g, /\bmummy-?shaped\b/g,
  // Figures of grain and mud, and models.
  /["“']?\b(?:corn|grain|pseudo|false|sham|model|toy|miniature|wax|wooden|osiris)[- ]mumm(?:y|ies)\b["”']?/g,
  // Animals.
  new RegExp(`\\b(?:sacred )?${ANIMAL}s? mumm(?:y|ies)\\b`, 'g'),
  new RegExp(`\\bmumm(?:y|ies) of (?:an? |the )?(?:sacred )?${ANIMAL}s?\\b`, 'g'),
  new RegExp(`\\bmummified (?:[a-z]+ ){0,2}${ANIMAL}s?\\b`, 'g'),
  new RegExp(`\\b(?:${ANIMAL}(?:'?s)?|bucrania) (?:skulls?|skeletons?|crani(?:um|a))\\b`, 'g'),
  new RegExp(`\\b(?:skulls?|skeletons?|crani(?:um|a)) of (?:an? |the )?${ANIMAL}s?\\b`, 'g'),
  // A thing that came from a mummy is not the mummy: "Bracelet from mummy of …", "Turban from the head of a mummy".
  /\b(?:from|for|on|with|of) (?:the |an? )?(?:(?:head|body|neck|wrists?|arms?|hands?|fingers?|foot|feet|legs?|chest|breast|wrappings?|bandages?|coffin|burial|tomb) of )(?:the |an? )?mumm(?:y|ies)\b(?: of\b)?/g,
  /\bfrom (?:the |an? )?mumm(?:y|ies)\b(?: of\b)?/g,
  // Death drawn as a skeleton in a print is not the remains of a person.
  /\b(?:ghostly|dancing|allegorical|grinning) skeletons?\b/g,
  /\bskeletons? (?:representing|symboli[sz]ing|personifying|trying|holding|dancing|playing|as death)\b/g,
  /\bdeath (?:as|in the form of) a skeleton\b/g,
  /\bskull[- ]?caps?\b/g,
  new RegExp(`\\b(?:skulls?|skeletons?) of (?:an? |the )?(?:[a-z]+ ){0,2}${ANIMAL}s?\\b`, 'g'),
];
// Object names that say the thing is a picture or a figure made in antiquity, so a "mummy" in its title is the
// subject of the picture ("Stela showing Anubis and a mummy on a bed", a facsimile of a tomb painting).
const PICTURE_NAME = /^\s*(?:facsimile|painting|relief|stela|stele|papyrus|vignette|ostracon|shabti|ushabti|shawabti|amulet|scarab|figurine|statuette|statue|plaque|pectoral|book of the dead|tile|model|sketch)\b/;

// Words for the remains of a person, tested after the harmless phrases are taken out.
const REMAINS: RegExp[] = [
  /\bmumm(?:y|ies)\b/,
  /\bmummified\b/,
  /\bskulls?\b/, /\bskeletons?\b/, /\bcrani(?:um|a)\b/,
  /\bembalmed (?:bod(?:y|ies)|heads?|remains|corpses?|man|woman|child)\b/,
];
// Plain statements. "Human head" and "human feet" are not among them: they describe the shape of a jar lid or
// of a bowl ("Canopic jar with human head", "Bowl with human feet").
const EXPLICIT = /\bhuman (?:remains?|bones?|skulls?|skeletons?|hair|teeth|tooth|tissue|skin|mandibles?|jaws?|crani(?:um|a)|mumm(?:y|ies))\b|\bmummified human\b|\((?:probably|possibly) human\)/;
// A wig and a bundle of hair extensions are things made of cut hair and worn in life. The hair in them does not make
// the object the remains of a person (decision D135); a plain "human remains" still does. A loose braid is not such a
// thing: it is the hair of a person, and it stands behind the notice (D308, D357).
const HAIR_WORK = /\bwigs?\b|\bhair ?pieces?\b|\bhair extensions?\b|\bextensions? of hair\b|\bfalse (?:hair|beards?)\b|\bhair ?nets?\b/;
const HAIR_WORDS = /\b(?:human )?hair\b(?: \((?:probably|possibly) human\))?/g;
const ANIMAL_REMAINS = new RegExp(`\\banimal remains\\b|\\bsacred animal\\b|\\banimal mumm|\\b${ANIMAL}s? bones?\\b`);
// A title that names the remains first, or says that the object holds them.
const TITLE_LEAD = /^\s*(?:(?:the|an?|[a-z]{3,}(?:ian|ean|ish|ese|itic|[nq]i)|partial|unwrapped|wrapped|naturally|contracted|upper|lower|part of an?) ){0,3}(?:(?:head|hands?|foot|feet|arms?|legs?|body|face|skull|remains) of (?:an? |the )?(?:[a-z]+ )?)?(?:human )?(?:mumm(?:y|ies)|mummified|skulls?|skeletons?|embalmed)\b/;
const TITLE_HOLDS = /\b(?:and|with|containing|contains|including|holding|enclosing)\s+(?:the |an? |its |his |her |their )?(?:[a-z]+ ){0,2}?(?:mumm(?:y|ies)|mummified (?:bod|remains|human|man|woman|child)|skeletons?|skulls?)\b/;

function strip(text: string): string {
  let t = ` ${text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ')} `;
  for (const re of HARMLESS) t = t.replace(re, ' ');
  return t;
}

/**
 * True when the words say that the object is, or the picture shows, the remains of a person.
 *
 * The order of trust: the medium ("Mummified human body, linen"), then a plain statement in the object name
 * ("human remains", "Human Skull"), then the first term of the object name ("Mummy", but not "Mummy mask" and not
 * "Turban, mummy of a child"), then a title that names the remains first ("Mummy of Hapimen") or says that the
 * object holds them ("Coffin with the mummy of …"). A mummy that is only the subject of a scene ("Stela showing
 * Anubis and a mummy on a bed") or the place where a thing was found ("Bracelet from the mummy of Wah") does not
 * count. An animal mummy is not the remains of a person, and neither is a wig of cut hair. A loose braid is.
 */
export function isHumanRemains(x: FlagText): boolean {
  const worked = HAIR_WORK.test(` ${(x.name ?? '').toLowerCase()} `) || HAIR_WORK.test(` ${(x.title ?? '').toLowerCase()} `);
  const text = (t: string | undefined) => (worked ? strip(t ?? '').replace(HAIR_WORDS, ' ') : strip(t ?? ''));
  const medium = text(x.medium);
  const name = text(x.name);
  const title = text(x.title);
  if (EXPLICIT.test(medium) || /\bhuman\b/.test(medium) && REMAINS.some((re) => re.test(medium))) return true;
  if (EXPLICIT.test(name) || EXPLICIT.test(title)) return true;
  if (ANIMAL_REMAINS.test(medium) || ANIMAL_REMAINS.test(` ${(x.name ?? '').toLowerCase()} `) ||
    ANIMAL_REMAINS.test(` ${(x.title ?? '').toLowerCase()} `)) return false;
  // The first term of an object name says what the thing is: "Mummy, Artemidora" against "Turban, mummy of a child".
  const head = name.split(/[,;(]/)[0];
  if (REMAINS.some((re) => re.test(head))) {
    // "Mummy, ibis": a later term names the animal. "mummies" with the title "Mummified cat": the title does.
    if (new RegExp(`\\b${ANIMAL}s?\\b`).test(name)) return false;
    const rawTitle = ` ${(x.title ?? '').toLowerCase()} `;
    if (REMAINS.some((re) => re.test(rawTitle)) && !REMAINS.some((re) => re.test(title))) return false;
    return true;
  }
  if (PICTURE_NAME.test(head)) return false;
  // A lock of hair of a person: the object is named "Hair" and nothing else.
  if (!worked && /^\s*(?:human )?hair(?: samples?| locks?)?\s*$/.test(head)) return true;
  if (TITLE_LEAD.test(title) || TITLE_HOLDS.test(title)) return true;
  // Of the longer text only the opening words count: "Mummy of a child, wrapped in linen. …".
  const lead = strip((x.desc ?? '').split(/[.;]/)[0].slice(0, 80));
  if (TITLE_LEAD.test(lead) && !ANIMAL_REMAINS.test(lead)) return true;
  return false;
}

/**
 * True when the words say that a thing of the kind "mummy" is not the body of a person: the remains of an
 * animal, a figure of grain, or a thing made for a mummy ("Mummy band"). The object tools ask this before they
 * veil a picture only because its object is of the kind "mummy".
 */
export function saysNotHumanMummy(x: FlagText): boolean {
  const raw = ` ${[x.name, x.title, x.medium].filter(Boolean).join(' | ').toLowerCase()} `;
  if (EXPLICIT.test(raw)) return false;
  if (ANIMAL_REMAINS.test(raw) || new RegExp(`\\b${ANIMAL}s?\\b`).test(raw)) return true;
  // Every "mummy" of the name and the title stands in a harmless phrase: "Tab from Mummy Band", "Corn mummy".
  const left = strip([x.name, x.title].filter(Boolean).join(' | '));
  return !REMAINS.some((re) => re.test(left));
}

// The caption of a photograph or of a plate, and a category of Wikimedia Commons, name what the picture shows.
// So there a mummy counts wherever it is named ("Egyptian views. Pharaoh's mummy in Cairo Museum",
// "Seti I (mummy)", "Momie de femme", "Mumienhändler"), and so do a skeleton, a corpse and an execution.
const ANIMAL_FR = '(?:ibis|oiseaux?|chats?|chiens?|chacals?|crocodiles?|serpents?|singes?|animaux|animal|poissons?|' +
  'taureaux?|béliers?|mammifères?|quadrupèdes?|éperviers?|faucons?)';
const HARMLESS_CAPTION: RegExp[] = [
  // "Momies d'ibis", "Momies et détails de crocodile".
  new RegExp(`\\bmomies? (?:et [a-zéè]+ )?d(?:e |'|es |u )(?:l')?${ANIMAL_FR}\\b`, 'g'),
  // "Peintures d'enveloppes de momies", "bandelette de momie": the wrapping, not the body.
  /\b(?:enveloppes?|bandelettes?|cercueils?|caisses?|masques?|toiles?|bo[iî]tes?) (?:[a-zéèà']+ ){0,3}?d(?:e |es |'une |'un )momies?\b/g,
  // "Sarcophage en forme de momie": the shape of a coffin.
  /\ben forme de momies?\b/g,
  // "A monument based on the skeleton of a Mirage aircraft".
  /\bskeletons? of (?:an? |the )?(?:[a-z]+ )?(?:aircraft|plane|airplane|ship|boat|building|tank|vehicle|car|bus)\b/g,
];
const CAPTION_REMAINS = /\bmumm(?:y|ies)\b|\bmummified\b|\bmomies?\b|\bmumien?|\bcorpses?\b|\bdead bod(?:y|ies)\b|\bcadavres?\b|\bexécutions? capitales?\b|\b(?:public )?executions? (?:in|of|by)\b/;

const CAPTION_BONES = /\bskulls?\b|\bskeletons?\b|\bcrani(?:um|a)\b/;

/**
 * The same question for the caption of a photograph or of a plate, or for a category: true when it names the
 * remains of a person anywhere. An animal mummy and a thing made for a mummy do not count.
 * A skull or a skeleton counts in a caption; in a category only with the word "human", because the plates of
 * animals stand under names such as "Taphozous skeletons".
 */
export function isHumanRemainsCaption(text: string, of: 'caption' | 'category' = 'caption'): boolean {
  let t = strip(text);
  for (const re of HARMLESS_CAPTION) t = t.replace(re, ' ');
  if (EXPLICIT.test(t)) return true;
  if (ANIMAL_REMAINS.test(t)) return false;
  return CAPTION_REMAINS.test(t) || of === 'caption' && CAPTION_BONES.test(t);
}

// ── Prophets and Companions ──────────────────────────────────────────────────────────────────────────────

// Names that stand for a prophet when they stand alone in a scene. Each is also an everyday name of people
// (David Roberts, Moses Maimonides, Joseph Bonomi, the scribe Mose), so a bare name counts only in a scene.
// "Lot" and "Job" are also plain English words, so they count only in the fixed phrases below.
const PROPHETS = ['adam', 'noah', 'abraham', 'isaac', 'ishmael', 'ismael', 'jacob', 'joseph', 'moses', 'aaron',
  'joshua', 'samuel', 'david', 'solomon', 'jonah', 'jonas', 'elijah', 'elias', 'elisha', 'isaiah', 'jeremiah',
  'ezekiel', 'daniel', 'zechariah', 'zacharias', 'zachariah', 'enoch'];
// The same prophets under the Arabic forms of their names, and the prophets named only in the Qur'an.
const ARABIC = ['muhammad', 'mohammed', 'mohammad', 'mahomet', 'musa', 'isa', 'yusuf', 'ibrahim', 'nuh', 'sulayman',
  'suleiman', 'dawud', 'daud', 'yahya', 'harun', 'yunus', 'ayyub', 'ilyas', 'idris', 'zakariyya', 'hud', 'salih',
  'shuayb', 'lut', 'ismail', 'ishaq', 'yaqub', 'adam', 'lot', 'job'];
const P = `(?:${PROPHETS.join('|')})`;

// Phrases that mean a figurative picture of a prophet or of a Companion wherever they stand, in a title or in
// longer text.
const ALWAYS: RegExp[] = [
  /\bchrist[- ]child\b/, /\b(?:infant|child|baby|young|dead|risen|crucified) (?:jesus|christ|saviour|savior)\b/,
  /\b(?:jesus|christ) (?:child|enthroned|in majesty|blessing|carrying|crucified|on the cross|crowned|before|among|and the|with the|healing|preaching|appearing|washing|driving|teaching)\b/,
  /\blife of (?:jesus|christ|the virgin|moses|joseph)\b/, /\bpassion of (?:jesus|christ|our lord)\b/,
  /\b(?:mocking|flagellation|scourging|baptism|birth|death|burial|body|face|head|bust|figure|image|icon|portrait|presentation|temptation|miracles?|resurrection|ascension|entombment|lamentation|deposition|circumcision|adoration|arrest|betrayal|trial) of (?:the )?(?:infant |child |young |dead |risen )?(?:jesus|christ|our lord)\b/,
  /\bmadonna\b/, /\bvirgin (?:and|with)(?: the)? child\b/, /\bvirgin mary\b/, /\bblessed virgin\b/, /\bholy virgin\b/,
  /\bthe virgin\b(?! goddess)/, /\bvirgin (?:enthroned|hodegetria|annunciate|orans|nursing)\b/, /\btheotokos\b/,
  /\bmother of god\b/, /\bmaria lactans\b/, /\bgalaktotrophousa\b/,
  /\bholy family\b/, /\bnativity\b/, /\bcrucifixion\b/, /\bcrucifix(?:es)?\b/, /\bcrucified\b/, /\bpiet[aà]\b/,
  /\bman of sorrows\b/, /\becce homo\b/, /\blast supper\b/, /\bpantocrator\b/, /\bsalvator mundi\b/,
  /\bflight (?:in)?to egypt\b/, /\brest on the flight\b/, /\badoration of the (?:magi|shepherds|kings|child)\b/,
  /\bannunciation\b/, /\bpresentation in the temple\b/, /\btransfiguration\b/, /\bdescent from the cross\b/,
  /\bentry into jerusalem\b/, /\braising of lazarus\b/, /\bmassacre of the innocents\b/,
  /\bgod the father\b/, /\bholy trinity\b/,
  // John the Baptist and Zechariah.
  /\bjohn the baptist\b/, /\bst\.? john baptist\b/, /\bthe baptist\b/,
  // The words "prophet" and "patriarch" before a name; the Arabic forms.
  // "Prophet" is also the usual English word for an Egyptian priest ("Second Prophet of Amun", "the prophet
  // Horemakhbit"), so the word counts only before the name of a prophet, or where "the Prophet" stands alone.
  new RegExp(`\\bprophets? (?:${P}|${ARABIC.filter((n) => !/^m[ou]ham|^mahom/.test(n)).join('|')})\\b`),
  /\bthe prophet (?:riding|ascending|receiving|preaching|praying|enthroned|seated|on buraq|and his companions)\b/,
  /\bpatriarch (?:abraham|isaac|jacob|joseph|noah)\b/,
  new RegExp(`\\b(?:nabi|hazrat|hadrat) (?:${ARABIC.join('|')}|ali|umar|abu bakr|uthman)\\b`), /\bmahomet\b/,
  /\bqisas al-anbiya\b/, /\bstories of the prophets\b/,
  /\blot and his daughters\b/, /\blot'?s wife\b/, /\blot (?:fleeing|leaving|and the angels)\b/,
  /\bjob (?:and his|on the dunghill|mocked|visited)\b/, /\bpatience of job\b/,
  /\bmi[ʿ'‘’]?raj\b/, /\bburaq\b/, /\bnight journey\b/,
  /\byusuf (?:and|wa|u|va|o) zula[iy]kha\b/, /\bzula[iy]kha\b/, /\bbilqis\b/, /\bqueen of sheba\b/,
  // Scenes of the Hebrew Bible that are named without the word "prophet".
  /\badam and eve\b/, /\bcreation of (?:adam|eve|man)\b/, /\bexpulsion from (?:paradise|eden|the garden)\b/,
  /\bgarden of eden\b/, /\bnoah'?s ark\b/, /\bthe ark of noah\b/, /\bsacrifice of (?:isaac|abraham|ishmael)\b/,
  /\bbinding of isaac\b/, /\bjacob'?s (?:ladder|dream)\b/, /\bburning bush\b/, /\bfinding of moses\b/,
  /\bmoses in the bulrushes\b/, /\bking (?:david|solomon)\b/,
  /\bdavid and goliath\b/, /\bjudge?ment of solomon\b/, /\bjonah and the (?:whale|fish|great fish)\b/,
  /\bdaniel in the lions'? den\b/, /\bchariot of fire\b/, /\bjoseph'?s (?:coat|dream|dreams|brothers|brethren)\b/,
  /\bpotiphar\b/, /\bpharaoh'?s dreams?\b/,
  // The Companions, by the forms of their names that are not everyday names.
  /\bcompanions? of the prophet\b/, /\bsahaba\b/, /\brashidun caliphs?\b/, /\brightly[- ]guided caliphs?\b/,
  /\babu bakr al-siddiq\b/, /\b(?:caliph|khalifa) (?:abu bakr|umar|omar|uthman|othman|ali)\b/,
  /\b(?:umar|omar) (?:ibn|b\.|bin) al-khattab\b/, /\b(?:uthman|othman) (?:ibn|b\.|bin) affan\b/,
  /\bali (?:ibn|b\.|bin) abi talib\b/, /\bimam (?:ali|hasan|hassan|husayn|hussein|husain)\b/,
  /\b(?:al-)?(?:husayn|hussein|husain|hasan|hassan) (?:ibn|b\.|bin) ali\b/, /\bfatima al-zahra\b/,
  /\bfatima,? (?:the )?daughter of\b/, /\baisha (?:bint|b\.) abi bakr\b/, /\bkhadija (?:bint|b\.) khuwaylid\b/,
  /\bbilal (?:ibn|b\.|bin) rabah\b/, /\bamr (?:ibn|b\.|bin) al-[ʿ'‘’]?as\b/, /\bkhalid (?:ibn|b\.|bin) al-walid\b/,
  /\bhamza (?:ibn|b\.|bin) abd al-muttalib\b/, /\bamir hamza\b/, /\bhamzanama\b/, /\bsalman al-farisi\b/,
  /\bbattle of (?:badr|uhud|the camel|siffin|karbala)\b/, /\bzulfiqar\b/, /\bdhu'?l-fiqar\b/,
];

// Phrases that count in a title or an object name only. In longer text they are also said of other things
// ("Osiris, god of resurrection", "the king as the good shepherd", "the pharaoh of the Exodus").
const IN_TITLE: RegExp[] = [
  // Jesus. "Christian" and "Christmas" are other words; "before Christ" is a date and is taken out first.
  /\bjesus\b/, /\bchrist\b/,
  new RegExp(`\\bprophets? (?:muhammad|mohammed|mohammad)\\b`),
  /\bresurrection\b/, /\bascension\b/, /\bentombment\b/, /\blamentation over\b/, /\bdeposition\b/, /\bgood shepherd\b/,
  /\bour lord\b/, /\bcircumcision of\b/, /\btablets of the law\b/, /\bten commandments\b/,
  /\bcrossing (?:of )?the red sea\b/, /\bparting of the red sea\b/, /\bgolden calf\b/, /\bbrazen serpent\b/,
  /\bplagues? of egypt\b/, /\bthe israelites\b/, /\bchildren of israel\b/, /\bthe exodus\b/, /\bpassage of the red sea\b/,
];

// Words that say that a text describes what a picture shows. In longer text the name of Jesus or of the Prophet
// Muhammad counts only after one of them ("the panel shows Christ between two angels"), because such text also
// says "the teachings of Christ" or "a saying of the Prophet Muhammad" of things that show no figure.
const SHOWS = '(?:depict(?:s|ing|ed)?|show(?:s|ing|n)?|represent(?:s|ing|ed)?|portray(?:s|ing|ed)?|illustrat(?:es|ing|ed)|' +
  'image|figure|bust|scene|scenes|portrait|icon) (?:of )?';
const IN_PROSE: RegExp[] = [
  new RegExp(`\\b${SHOWS}(?:[a-z,'-]+ ){0,6}?(?:jesus|christ|the prophet muhammad|the prophet mohammed|the virgin)\\b`),
];

// A bare prophet name counts when the words around it make a scene: "Moses receiving the law", "Joseph and his
// brothers", "The story of Joseph", "Figure of Jonah". It does not count in a person's name ("Moses Maimonides",
// "David Roberts", "the scribe Mose") or in the name of a place ("the Well of Joseph").
const SCENE_AFTER = '(?:and|with|in|on|at|before|among|between|under|by|receiving|striking|parting|crossing|leading|found|saved|rescued|sold|' +
  'interpreting|praying|kneeling|preaching|sacrificing|about|slaying|killing|playing|enthroned|blessing|giving|holding|breaking|' +
  'presenting|meeting|telling|cast|thrown|escaping|being|is|as|reunited|embracing|embraces|hugs|kisses|greets|welcomes|blesses|explaining|distributing|sitting|seated|' +
  'standing|returning|entering|fleeing|carried|lowered|showing|shows|making|taking|ordering|commanding|summoning|' +
  'anointing|anointed|dancing|fighting|building|dreaming|sleeping|wrestling|lamenting|mourning|weeping|recogni[sz]ed|' +
  'reveals|revealing|makes|made|brings|bringing|turns|turning|changes|changing|stretches|stretching|smites|smiting|' +
  'gives|sells|meets|sees|tells|goes|comes|arrives|leaves|enters|receives|visits|speaks|appears|rides|flees|prays|kills|' +
  'finds|takes|orders|asks|marries|dreams|interprets|explains|was|reads|walks|looks|sits|stands|leads|strikes|parts)';
const SCENE_NOUN = '(?:story|stories|life|history|scenes?|cycle|sacrifice|finding|infancy|childhood|birth|death|dream|vision|' +
  'burial|calling|call|triumph|temptation|trial|judge?ment|anointing|coronation|meeting|marriage|departure|return|legend|' +
  'adoration|blessing|testing|ordeal|ascent|miracles?|staff|rod|deeds|acts|exploits)';
const DEPICTION_NOUN = '(?:figure|image|portrait|bust|head|statue|statuette|icon|depiction|representation|miniature|picture|medallion)';
const BARE: RegExp[] = [
  // The name and then a word of a scene.
  new RegExp(`\\b${P}(?:'s)? ${SCENE_AFTER}\\b`),
  // A noun of a scene, "of", the name.
  new RegExp(`\\b${SCENE_NOUN} of (?:the )?(?:saint |st\\.? |prophet |king |patriarch )?(?:young |child |infant |aged )?${P}\\b`),
  // A noun of a depiction, "of", the name, and no second name after it ("Portrait of Joseph Bonomi" is a person).
  new RegExp(`\\b${DEPICTION_NOUN} of (?:the )?(?:saint |st\\.? |prophet |king |patriarch )?(?:young |aged )?${P}\\b(?! (?:[a-z]+(?:,|$)|ben\\b|ibn\\b|bin\\b|bar\\b|b\\.|[ivx]+\\b|pasha\\b|bey\\b))`),
  // "depicting Moses", "showing Jonah", "represents Abraham".
  new RegExp(`\\b(?:depict(?:s|ing|ed)?|show(?:s|ing|n)?|represent(?:s|ing|ed)?|portray(?:s|ing|ed)?|illustrat(?:es|ing|ed)) (?:the |a |an )?(?:[a-z]+ ){0,3}?${P}\\b`),
  // In a title, the name anywhere, once the names of ordinary people and of places are taken out: "The mother
  // of Moses abandons her child", "Sarah demands that Abraham evict Hagar". A letter of any alphabet ends a word:
  // the plant "Jacobæa" is not Jacob.
  new RegExp(`(?<!\\p{L})${P}(?!\\p{L})`, 'u'),
  // The Arabic forms are everyday names too, so in a title they count only in a scene: "Yusuf gives a banquet",
  // "Yusuf's beauty".
  new RegExp(`\\b(?:${ARABIC.filter((n) => !['adam', 'lot', 'job'].includes(n)).join('|')}) ${SCENE_AFTER}\\b`),
  new RegExp(`\\b(?:${ARABIC.filter((n) => !['adam', 'lot', 'job'].includes(n)).join('|')})'s (?:beauty|dream|dreams|coat|shirt|brothers|staff|ascension|ascent|night journey)\\b`),
];
/** Which of the rules above hold in longer text: only the fourth; the others are for titles. */
const BARE_IN_PROSE = [3];

// Titles before a name that make it the name of an ordinary person.
const PERSON_TITLE = '(?:scribe|priest|overseer|official|steward|vizier|general|lady|rabbi|sir|dr\\.?|mr\\.?|mrs\\.?|lord|' +
  'sheikh|shaykh|sultan|emir|amir|pasha|bey|effendi|professor|captain|colonel|major|bishop|abbot|father|brother|monk|apa|' +
  'abba|anba|amba|mar|mari|abu|abou)';
// Places and buildings named after a prophet or a Companion: a picture of the place is not a picture of the person.
const BUILDING = '(?:mosques?|church(?:es)?|cathedrals?|monaster(?:y|ies)|convents?|chapels?|synagogues?|tombs?|shrines?|' +
  'mausole(?:um|a)|wells?|springs?|mount|mountain|gate|street|road|canal|bridge|house|school|madrasa|hospital|basilica|' +
  'temple|fountain|baths?|rock|pool|granar(?:y|ies)|prison|throne|stables?|pillar|cave|palace|tower|city|khan|wikala|' +
  'sabil|zawiya|khanqah|complex|quarter|market|bazaar|square|station|library|college|cemetery|dome|minaret|mihrab|' +
  'maqam|mashhad|qubba|deir|dayr|jebel|gebel|jabal|ain|ayn|ayun|wadi|bahr|bir|birket|tell|kom|island|bay|cape|valley|hall|' +
  'trees?|oak|pools|reservoirs?|grotto|arch|cupola|iwan|diwan|divan)';
// The same in French, Dutch and German, as the titles of old photographs and plates have them: "Puits de Joseph",
// "Tombeau de David", "Poort van David", "Chêne d'Abraham".
const BUILDING_FOREIGN = '(?:puits|divan|tombeaux?|tombes?|portes?|chêne|vasques|réservoirs?|grotte|arc|coupole|églises?|' +
  'mosquées?|couvent|fontaine|citerne|tour|rue|mont|chapelle|maison|bains|graf|graftombe|graven|bron|poort|eik|grot|' +
  'torens?|waterbekken|kerk|boom|grab|brunnen|turm|tor|moschee|kirche|quelle)';
const NAMED = '(?:the |holy |blessed |saint |st\\.? |prophet |nabi |sultan |imam |sayyid(?:a|na)? |sidi |sitt |abu |al-|el-)*';
const HOLY = `(?:${P}|christ|jesus|virgin(?: mary)?|nativity|ascension|resurrection|annunciation|transfiguration|holy family|` +
  'john the baptist|baptist|saviour|savior|redeemer|amr(?: (?:ibn|b\\.|bin) al-[ʿ\'‘’]?as)?|husayn|hussein|husain|hasan|hassan|' +
  'ali|umar|omar|uthman|othman|abu bakr|aisha|fatima|khadija|bilal|hamza|khalid(?: (?:ibn|b\\.|bin) al-walid)?|' +
  'musa|isa|yusuf|ibrahim|nuh|sulayman|suleiman|dawud|daud|yahya|harun|yunus|ayyub|ilyas|idris|zakariyya)';
const NOT_A_PICTURE: RegExp[] = [
  // "Mosque of Amr ibn al-As", "Church of the Virgin", "Monastery of Saint Jeremiah", "Well of Joseph".
  new RegExp(`\\b${BUILDING} (?:of|to|at) ${NAMED}${HOLY}\\b`, 'g'),
  // "Joseph's Well", "Moses' Spring", "al-Husayn Mosque", "Christ Church".
  new RegExp(`\\b${NAMED}${HOLY}(?:'s?|s')? ${BUILDING}\\b`, 'g'),
  // "Puits de Joseph", "Tombeau de David", "Église de la Nativité", "Poort van David", "Graftombe van koning David".
  new RegExp(`\\b${BUILDING_FOREIGN} (?:de la |de l'|de |du |des |d'|van de |van het |van |des |der |von )` +
    `(?:koning |roi |saint |st\\.? |sainte |könig |heiligen? )?(?:${P}|salomon|salomo|moïse|mozes|jérémie|jeremia|nativité|ascension|` +
    `transfiguration|vierge|christ|jésus)\\b`, 'g'),
  // The arch and the convent in Jerusalem that carry the words "Ecce Homo" are buildings.
  /\b(?:arch|arc|boog|convent|couvent|church|basilica)(?: (?:of|de|van))?(?: the| l'| de)? ?ecce homo\b/g,
  /\becce homo[- ](?:arch|boog|convent|church|basilica)\b/g,
  // French "ascension" of a pyramid is a climb.
  /\bascension (?:de|du|des|of) (?:la |les |the )?(?:grande? |great )?p[yi]ramides?\b/g,
  // "the scribe Moses", "Rabbi Moses ben Maimon", "Apa Jeremias".
  new RegExp(`\\b${PERSON_TITLE} (?:${P}|${ARABIC.join('|')})\\b`, 'g'),
  // The owner of a thing, the writer of a letter, a parent, an artist: "Stela of Moses", "Letter from Joseph",
  // "Isaac, son of Abraham". A stela "of" a person is that person's tombstone, not a picture of
  // a prophet; a depiction is named "Stela with …" or "Icon of …".
  new RegExp(`\\b(?:stelae?|steles?|epitaph|tombstone|gravestone|grave|ostraca|ostracon|letter|receipt|contract|will|seal|` +
    `signature|ring|coffin|sarcophagus|estate|archive|property|papyrus|document|deed|account|order|petition|cone|shabti|` +
    `ushabti|statue base|offering table|lintel|doorjamb|jar label|label|tag|ticket|stamp|sealing|scarab|amulet) ` +
    `(?:of|from|to|for|by) (?:the )?(?:[a-z]+ )?${P}\\b`, 'g'),
  new RegExp(`\\b(?:son|daughter|servant|slave|heirs?) of ${P}\\b`, 'g'),
  new RegExp(`\\b${P},? (?:the )?(?:son|daughter|monk|deacon|priest|scribe|potter|weaver|carpenter|elder|younger|notary) `, 'g'),
  new RegExp(`\\b(?:engraved by|drawn by|painted by|published by|printed by|collection of|gift of) ${P}\\b`, 'g'),
  // A later saint with the name of a prophet and a byname: "Saint Moses the Black", "Saint Samuel of Qalamun".
  new RegExp(`\\b(?:saint|st\\.?) ${P} (?=(?:the|of) )`, 'g'),
  /\bpharaoh of the exodus\b/g,
  // A person with two names: "Moses Maimonides", "David Roberts", "Joseph ben Jacob". Tested on the original
  // capitals, before the text is lowered: see `maskPersonNames`.
  // Dates.
  /\b(?:before|after) christ\b/g, /\bbirth of christ\b(?= \d)/g,
  // Orders, books and feasts that carry a name.
  /\bpsalms? of david\b/g, /\bsong of solomon\b/g, /\bbook of [a-z]+\b/g, /\bstar of david\b/g, /\bseal of solomon\b/g,
  /\bsolomon'?s seal\b/g, /\bshield of david\b/g, /\bcity of david\b/g, /\bhouse of david\b/g, /\bjob lot\b/g,
];

/**
 * Takes a person's two-part name out of text that still has its capitals: a prophet's name followed by a
 * capitalised family name, by "ben", "ibn", "bar", or by a ruler's number. "Moses Maimonides", "David Roberts",
 * "Joseph ben Jacob", "David II". A following word that belongs to a scene is kept ("Moses Receiving the Law").
 */
function maskPersonNames(text: string): string {
  const scene = new RegExp(`^${SCENE_AFTER}$`, 'i');
  // A given name of two parts ("Joseph-Philibert Girault de Prangey") and a name with an initial ("David M. Satterfield").
  const joined = new RegExp(`\\b(?:${P}|${ARABIC.join('|')})(?:-\\p{Lu}\\p{L}+|(?: \\p{Lu}\\.)+ \\p{Lu}\\p{L}+)`, 'giu');
  const start = text.replace(joined, (all) => (all[0] === all[0].toUpperCase() ? ' ' : all));
  return start.replace(new RegExp(`(?<![\\p{L}])(${P}|${ARABIC.join('|')})(?![\\p{L}])(\\s+)(ben|ibn|bin|bar|b\\.|[IVX]+\\b|\\p{Lu}[\\p{L}'’-]+)`, 'giu'), (all, name: string, _gap: string, next: string) => {
    if (name[0] !== name[0].toUpperCase()) return all;
    if (/^(ben|ibn|bin|bar|b\.)$/i.test(next) || /^[IVX]+$/.test(next)) return ' ';
    if (next[0] !== next[0].toUpperCase()) return all;
    if (scene.test(next) || /^(And|With|In|On|At|Before|The|Of|From|To|Among|Between)$/.test(next)) return all;
    // A gerund or a past form in a title written with capitals is a scene: "Moses Striking the Rock".
    if (/(ing|ed)$/.test(next)) return all;
    return ' ';
  });
}

/** The rule of BARE that takes a name anywhere in a title. */
const ANYWHERE = 4;
/**
 * How a text is read. `title`: the title of one object. `prose`: longer text. `heading`: a short text that often
 * holds the names of people and places, such as a category of Wikimedia Commons ("David Elazar", "Joseph-Philibert
 * Girault de Prangey"): there a name counts in a scene, or when it is the whole heading ("Moses", "Joseph (Genesis)").
 */
type Mode = 'title' | 'prose' | 'heading';

function first(list: RegExp[], text: string): string | undefined {
  for (const re of list) {
    const m = re.exec(text);
    if (m) return m[0].trim();
  }
  return undefined;
}

/** The words that make the text a depiction of a prophet or of a Companion, or nothing. */
function prophetIn(text: string, mode: Mode): string | undefined {
  if (!text.trim()) return undefined;
  let t = ` ${maskPersonNames(text).toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ')} `;
  for (const re of NOT_A_PICTURE) t = t.replace(re, ' ');
  t = t.replace(/\s+/g, ' ');
  // In longer text a bare name counts only after a word that says what the picture shows (the fourth rule).
  const bare = mode === 'title' ? BARE : mode === 'prose' ? BARE_IN_PROSE.map((i) => BARE[i]) : BARE.filter((_, i) => i !== ANYWHERE);
  return first(ALWAYS, t) ?? first(mode === 'prose' ? IN_PROSE : IN_TITLE, t) ?? first(bare, t.trim()) ??
    (mode === 'heading' ? first([new RegExp(`^${P}(?: \\([^)]*\\))?$`)], t.trim()) : undefined);
}

/** The words that make the object a depiction of a prophet or of a Companion, or nothing. For lists to review. */
export function prophetWords(x: FlagText): string | undefined {
  return prophetIn(x.title ?? '', 'title') ?? prophetIn(x.name ?? '', 'title') ?? prophetIn(x.desc ?? '', 'prose');
}

/** True when the words say that the object is a figurative depiction of a prophet or of a Companion. */
export function isProphetDepiction(x: FlagText): boolean {
  return prophetWords(x) !== undefined;
}

/** The same for a heading: a category or another short text that often holds the names of people and places. */
export function prophetWordsInHeading(heading: string): string | undefined {
  return prophetIn(heading, 'heading');
}

/** The handling flags of a record, in a fixed order. */
export function flagsFor(x: FlagText): string[] {
  const out: string[] = [];
  if (isHumanRemains(x)) out.push('human-remains');
  if (isProphetDepiction(x)) out.push('prophet-depiction');
  return out;
}
