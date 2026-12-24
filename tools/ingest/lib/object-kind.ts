// Decides the kind of a museum object from the words of its source record.
//
// Museums name their objects in their own ways: "Shabti, worker, Nauny" (the Met), "figurines; statuettes" (the
// Walters), "Amulet Mold" (Penn), a title only (Cleveland). The classifier reads the texts in the order of trust:
// the first term of the object name, the whole object name, the title, the classification. In each text the rule
// that matches nearest to the start of the text wins, so "Relief fragment with a jar" is a relief. When two rules
// match at the same place, the rule that stands first in the list wins: this is why "shabti box" stands before
// "shabti". When nothing fits, the kind is `artefact`.

export type KindText = {
  /** The source's name for the kind of thing: "Canopic jar", "Scarab; Maatkare". */
  name?: string;
  title?: string;
  /** A broad class of the source: "Jewelry", "Sculpture". Used last. */
  classification?: string;
  /**
   * The collection that holds the thing, in the words of the source: "National Numismatic Collection". It never
   * decides the kind alone: it tells what a bare name means ("Note" there is paper money).
   */
  collection?: string;
};

// [kind, pattern]. Patterns are tested on lower-case text. The order matters only for matches at the same place.
const RULES: [string, RegExp][] = [
  // Compound names that would be read wrongly by their first word.
  ['statue', /\bblock statues?\b/],
  // A leather band or brace that lay on a wrapped mummy is a thing of its own, and not a mummy.
  ['artefact', /\bmummy[- ](?:bands?|braces|straps?)\b/],
  // A bell krater is a wine bowl in the shape of a bell, and no bell.
  ['vessel', /\b(?:ring|pot|jar|vessel)[- ]stands?\b|\btumblers?\b|\b(?:bell|calyx|column|volute)[- ]kraters?\b/],
  ['mould', /\b(?:(?:bread|amulet|shawabti|shabti|ushabti|bead|ring|pendant|inlay|figurine|scarab|coin|brick|jewelry|jewellery|bezel|plaque|tile|rosette|cartouche|open|casting) )?mou?lds?\b/],
  ['sealing', /\b(?:(?:jar|clay|mud|bulla|papyrus|box|door|seal) )?(?:sealings?|seal impressions?|bullae?)\b|\bstopper with seal/],
  ['box', /\b(?:shabti|shawabti|ushabti|canopic|cosmetic|toilet|jewelry|jewellery|game|scribe's|writing)? ?(?:box(?:es)?|chests?|caskets?|coffers?)\b|\bpyxi(?:s|des)\b/],
  ['canopic-jar', /\bcanopic\b|\bviscera\b|\bfour sons of horus\b/],
  ['coffin', /\b(?:(?:shabti|shawabti|ushabti|model|mummy|animal|cat|ibis|falcon) )?(?:coffins?|sarcophag(?:us|i)|mummy[- ](?:cases?|boards?))\b/],
  ['mask', /\b(?:mummy|funerary|cartonnage|plaster|portrait)[- ]masks?\b|\bmasks?\b/],
  ['sculptors-model', /\bsculptor'?s'? (?:models?|trial|stud(?:y|ies))\b|\btrial pieces?\b|\bartist'?s'? (?:trial|sketch)\b/],
  // A boat in a collection is a model of one, made for a tomb.
  ['model', /\b(?:tomb |funerary |wooden )?models?\b(?! of the mastaba)|\b(?:travell?ing |sailing |rowing |funerary |solar )?boat\b(?![- ]shaped)/],
  ['false-door', /\bfalse[- ]doors?\b/],
  ['offering-table', /\boffering[- ](?:tables?|trays?|slabs?|basins?|stands?)\b|\bsoul houses?\b|\blibation (?:tables?|basins?)\b/],
  ['cosmetic-vessel', /\b(?:kohl|cosmetic|ointment|unguent|perfume|toilet|make-?up)[- ](?:jars?|tubes?|pots?|vessels?|vases?|box(?:es)?|spoons?|dish(?:es)?|containers?|bottles?|flasks?|sets?|objects?|pot lids?)\b|\bcosmetic (?:spoons?|containers?|objects?)\b|\bpersonal grooming\b|\balabastr(?:on|a)\b|\bunguentari(?:um|a)\b|\baryball(?:os|oi)\b/],
  ['game', /\bgame[- ]?(?:pieces?|boards?|box(?:es)?)?\b|\bgaming (?:pieces?|boards?|discs?)\b|\bgameboards?\b|\bdic?e\b|\bknucklebones?\b|\bsenet\b|\bgaming\b/],
  ['seal', /\b(?:cylinder|stamp|button|scarab|signet)[- ]seals?\b|\bseals?\b(?! (?:impression|ring))|\bintaglios?\b|\bglyptic\b|\bcowroids?\b|\bseal[- ]amulets?\b|\bdesign amulets?\b/],
  ['scarab', /\b(?:heart |commemorative |winged |finger ring with )?scarabs?\b|\bscaraboids?\b/],
  ['shabti', /\b(?:worker |overseer |reis )?(?:shabtis?|shawabt[iy]s?|ushabt[iy]s?|ushebtis?|shawabty)\b|\bfunerary figur(?:e|ine)s?\b/],
  ['amulet', /\bamulets?\b|\bamuletic\b|\bwedjat\b|\bdjed pillars?\b|\btyet\b|\bfinger stalls?\b|\btoe stalls?\b/],
  ['bead', /\bbeads?\b|\bstring of beads\b|\bbead strings?\b|\bspacers?\b/],
  ['jewellery', /\b(?:finger[- ]|seal |signet |hair[- ]|ear[- ]?)?rings?\b|\bpendants?\b|\bnecklaces?\b|\bbracelets?\b|\bbangles?\b|\banklets?\b|\barmlets?\b|\bearrings?\b|\bear ?(?:studs?|plugs?|ornaments?)\b|\b(?:broad |wesekh )?collars?\b|\bpectorals?\b|\bdiadems?\b|\bgirdles?\b|\bclasps?\b|\bbrooch(?:es)?\b|\bfibulae?\b|\bjewell?ery\b|\bring bezels?\b|\bbezels?\b|\bmenat\b|\bcounterpoise\b|\bhair ?pins?\b|\btorques?\b|\bcrowns?\b|\bcirclets?\b|\bfillets?\b/],
  ['stela', /\bstel(?:a|ae|e|es|as)\b|\bcipp(?:us|i)\b|\btombstones?\b|\bgravestones?\b/],
  ['relief', /\breliefs?\b|\btalatat\b|\bwall (?:decoration|carving)s?\b/],
  ['cone', /\b(?:funerary )?cones?\b/],
  ['ostracon', /\bostrac(?:on|a)\b|\bostrak(?:on|a)\b/],
  ['papyrus', /\bpapyr(?:us|i)\b|\bbook of the dead\b|\bamduat\b/],
  ['codex', /\bcod(?:ex|ices)\b/],
  ['manuscript', /\b(?:illuminated )?manuscripts?\b|\bfolios?\b|\bqur'?ans?\b|\bkorans?\b|\bscrolls?\b|\bleaf from\b|\bbifoli(?:um|a)\b/],
  ['book', /\bbooks?\b(?! of the dead)|\bbookbindings?\b|\bvolumes?\b/],
  ['document', /\bdocuments?\b|\bletters?\b|\bcontracts?\b|\breceipts?\b|\bwriting[- ](?:boards?|tablets?)\b|\bfirmans?\b|\bdeeds?\b|\bpermits?\b|\bhandbills?\b|\bleaflets?\b|\bbroadsides?\b/],
  ['inscription', /\binscriptions?\b|\binscribed (?:stones?|fragments?|blocks?|slabs?)\b|\bname[- ]stones?\b|\b(?:mummy|jar|wine|oil)[- ]?(?:labels?|tags?|tickets?)\b|\blabels?\b|\btablets?\b|\bgraffit[io]\b|\bcartouches?\b|\bfoundation deposit plaques?\b/],
  ['icon', /\bicons?\b/],
  ['painting', /\b(?:panel|wall|mural|ceiling|tomb|oil|tempera|watercolou?r|mummy|fayum)[- ]?(?:paintings?|portraits?)\b|\bpaintings?\b|\bfacsimiles?\b|\bwatercolou?rs?\b|\bgouaches?\b|\bfrescos?\b|\bminiature paintings?\b|\bportraits?\b/],
  ['drawing', /\bdrawings?\b|\bsketch(?:es)?\b|\bpencil\b|\bchalk\b|\bpen and ink\b|\bcrayon\b/],
  ['photograph', /\bphotographs?\b|\bphotos?\b|\balbumen\b|\bcalotypes?\b|\bdaguerreotypes?\b|\bstereo(?:graph|view|card)s?\b|\blantern slides?\b|\bnegatives?\b|\bcartes?[- ]de[- ]visite\b|\bphotoprints?\b|\bphotogravures?\b|\bprocess prints?\b|\bcollotypes?\b|\bpostcards?\b/],
  ['print', /\bprints?\b|\bengravings?\b|\betchings?\b|\blithographs?\b|\bchromolithographs?\b|\bwoodcuts?\b|\baquatints?\b|\bmezzotints?\b|\bposters?\b|\bstipple\b|\bcrayon-manner\b|\bwood engravings?\b|\bhalftones?\b|\blinocuts?\b/],
  ['map', /\bmaps?\b|\bplans?\b|\bcharts?\b/],
  ['banknote', /\bbank ?notes?\b|\bpaper money\b|\bcurrency notes?\b|\blegal tender notes?\b|\bspecimen notes?\b/],
  ['coin', /\bcoins?\b|\btetradrachms?\b|\bdrachms?\b|\bdinars?\b|\bdirhams?\b|\bfals\b|\bfulus\b|\bobols?\b|\bstaters?\b|\bdenari(?:us|i)\b|\bsolid(?:us|i)\b|\bnumismatics?\b|\bpiast(?:er|re)s?\b|\bmilliemes?\b|\bparas?\b|\bfollis\b|\bnummus\b|\bhemidrachms?\b|\bdiobols?\b|\bobverse\b/],
  ['medal', /\bmedals?\b|\bmedallions?\b|\bdecorations?\b(?= of honou?r)|\btokens?\b|\bjetons?\b|\bbadges?\b|\btesserae?\b/],
  ['stamp', /\bpostage stamps?\b|\bstamps?\b(?! seal)/],
  ['weight', /\b(?:coin |glass |balance |scale |loom )?weights?\b/],
  ['mirror', /\bmirrors?\b/],
  ['palette', /\bpalettes?\b/],
  ['lamp', /\b(?:oil |mosque )?lamps?\b|\blanterns?\b|\bcandlesticks?\b(?! unguent)|\blampstands?\b/],
  ['musical-instrument', /\bsistr(?:um|a)\b|\bclappers?\b|\bflutes?\b|\blyres?\b|\bharps?\b|\blutes?\b|\bcymbals?\b|\bbells?\b|\brattles?\b|\bdrums?\b|\btrumpets?\b|\bcastanets?\b|\bouds?\b|\bmusical instruments?\b|\bmusic\b|\bpipes?\b(?= \((?!smoking))|\b(?:double|single|shepherd'?s?|reed|pandean) pipes?\b|\bpan'?s?[- ]?pipes?\b|\btambourines?\b/],
  ['weapon', /\barrow ?(?:heads?|points?|shafts?|tips?)?\b|\bspears?(?: ?heads?| points?| butts?)?\b|\bjavelins?\b|\bax(?:e|es)?(?: ?heads?| blades?)?\b|\bbattle[- ]ax(?:e|es)?\b|\bbows?\b|\bmace ?heads?\b|\bmaces?\b|\bdaggers?\b|\bswords?\b|\bthrow(?:ing)?[- ]?sticks?\b|\bboomerangs?\b|\barmou?r\b|\barms and armou?r\b|\bshields?\b|\bhelmets?\b|\bsling(?: ?stones?| bullets?)?\b|\bquivers?\b|\bscimitars?\b|\bkhopesh\b|\bprojectile points?\b|\bsabers?\b|\bsabres?\b|\bpistols?\b|\brifles?\b|\bguns?\b|\bbayonets?\b|\bclubs?\b/],
  ['instrument', /\bastrolabes?\b|\bsundials?\b|\bquadrants?\b|\bcompass(?:es)?\b|\bwater[- ]clocks?\b|\bclepsydras?\b|\bscales?\b(?! (?:armou?r|of))|\bbalances?\b|\bsurgical instruments?\b|\bmeasuring (?:rods?|vessels?|instruments?)\b|\bcubit (?:rods?|measures?)\b|\bshadow clocks?\b|\bglobes?\b|\bmicroscopes?\b|\btelescopes?\b|\bscientific instruments?\b/],
  ['tool', /\btools?\b|\bimplements?\b|\bkni(?:fe|ves)\b|\bchisels?\b|\badzes?\b|\bneedles?\b|\bsickles?(?: blades?)?\b|\bawls?\b|\bscrapers?\b|\bflakes?\b|\bflints?\b|\bblades?\b|\bmallets?\b|\brazors?\b|\btweezers\b|\bfish ?hooks?\b|\bspind(?:le|les)(?: whorls?)?\b|\bwhorls?\b|\bspatulas?\b|\bwhetstones?\b|\b(?:grinding|rubbing|polishing|hammer|pounding)[- ]?stones?\b|\bpestles?\b|\bmortars?\b|\bpens?\b|\bkeys?\b|\bnails?\b|\breels?\b|\bcombs?\b|\bkohl[- ]sticks?\b|\bhoes?\b|\bhammers?\b|\bsaws?\b|\bdrills?\b|\bborers?\b|\bburins?\b|\bhand ?ax(?:e|es)?\b|\bbifaces?\b|\bcores?\b|\bmicroliths?\b|\bpounders?\b|\bquerns?\b|\bgrinders?\b|\bploughs?\b|\bplows?\b|\bwinnow(?:er|ing)\b|\bshuttles?\b|\blooms?\b|\bbobbins?\b|\bnet(?:ting)? (?:needles?|sinkers?|floats?)\b|\bsinkers?\b|\bplumb[- ]bobs?\b|\bsquares?\b(?= \()|\bstrainers?\b|\bladles?\b|\bspoons?\b|\bscoops?\b|\bfunnels?\b|\btongs\b|\bshears\b|\bscissors\b|\bpins?\b|\bstyl(?:us|i)\b|\bscribe'?s? (?:palettes?|kits?)\b|\bbrush(?:es)?\b|\bpounder\b|\bwedges?\b|\bpicks?\b|\bfire ?(?:drills?|sticks?)\b|\btools and equipment\b|\bburnishers?\b|\bpoints?\b|\bpercussors?\b|\bchoppers?\b|\bdenticulates?\b|\bbladelets?\b|\bhooks?\b|\bbodkins?\b|\bgravers?\b|\bpiercers?\b|\bcelts?\b|\blithics?\b|\bsharpeners?\b|\bsieves?\b|\bharpoons?\b|\butensils?\b/],
  ['furniture', /\bfurniture\b|\bhead ?rests?\b|\bstools?\b|\bchairs?\b|\bbeds?\b|\bfurniture (?:legs?|fragments?|elements?|attachments?|fittings?)\b|\btables?\b|\bthrones?\b|\bfootstools?\b|\bcouch(?:es)?\b|\bbed legs?\b|\bcabinets?(?: doors?)?\b|\bminbars?\b|\bkursis?\b/],
  ['architectural-element', /\barchitectur(?:e|al)\b|\barch(?:es)?\b|\bbricks?\b|\bcolumns?\b|\bcapitals?\b|\blintels?\b|\bdoor ?(?:jambs?|frames?|posts?|ways?|bolts?|sockets?|leaf|leaves|panels?|knockers?)?\b|\bjambs?\b|\bcornices?\b|\bfriezes?\b|\bblocks?\b|\bwall (?:fragments?|blocks?|panels?)\b|\bwindow(?: fragments?| grilles?| screens?)?\b|\bscreens?\b|\bmastabas?\b|\bpyramidions?\b|\bobelisks?\b|\barchitraves?\b|\bpillars?\b|\bpilasters?\b|\bniches?\b|\bshrines?\b|\bnaos\b|\bnaoi\b|\bgargoyles?\b|\bwater ?spouts?\b|\bpavements?\b|\bpaving\b|\bthresholds?\b|\bcolumn (?:bases?|drums?|fragments?)\b|\bmashrabiyy?as?\b|\bmihrabs?\b|\bmuqarnas\b|\bcorbels?\b|\bbalustrades?\b|\bceilings?\b|\bgrilles?\b|\bcasing stones?\b|\bbuilding (?:stones?|elements?)\b|\bfoundation deposits?\b/],
  ['textile', /\btextiles?\b|\blinens?(?: marks?| sheets?| cloths?| fragments?)?\b|\bsheets?\b|\bshrouds?\b|\bcloths?\b|\btapestr(?:y|ies)\b|\bclav(?:us|i)\b|\borbicul(?:us|i)\b|\btiraz\b|\bbandages?\b|\bweavings?\b|\bembroider(?:y|ies)\b|\bfabrics?\b|\bmummy[- ](?:cloths?|wrappings?|bandages?)\b|\bwrappings?\b|\bsamplers?\b|\bcurtains?\b|\bhangings?\b|\bnets?\b|\bnetting\b|\bcords?\b|\bropes?\b|\bthreads?\b|\byarn\b|\blace\b|\bneedlework\b|\bbands?\b|\bkiswa\b|\bshawls?\b(?= fragment)|\bpads?\b(?=,)/],
  ['carpet', /\bcarpets?\b|\brugs?\b|\bkilims?\b|\bprayer mats?\b/],
  ['clothing', /\bsandals?\b|\bshoes?\b|\bboots?\b|\bslippers?\b|\bgarments?\b|\btunics?\b|\bdress(?:es)?\b|\bheaddress(?:es)?\b|\bwigs?\b|\bkilts?\b|\bloincloths?\b|\bcloaks?\b|\bshawls?\b|\bcaps?\b|\bhats?\b|\bturbans?\b|\bgloves?\b|\bsocks?\b|\bshirts?\b|\brobes?\b|\bbelts?\b|\bsash(?:es)?\b|\bcostumes?\b|\bveils?\b|\bcoats?\b|\bjackets?\b|\btrousers\b|\bfez(?:zes)?\b|\btarboush\b|\bclothing\b|\bfootwear\b/],
  ['tile', /\btiles?\b(?: inlays?| fragments?)?/],
  ['inlay', /\binlays?\b|\binlaid\b|\bmosaic (?:glass|inlays?)\b|\battachments?\b|\bappliqu[eé]s?\b|\bfittings?\b|\bmounts?\b(?! from)/],
  ['plate', /\bplates?\b(?= from)/],
  ['mummy', /\b(?:animal |human |sacred animal |cat |ibis |falcon |crocodile |child )?mumm(?:y|ies)\b(?! (?:beads?|covers?|braces|goods|masks?|labels?|cloths?|cases?|boards?|portraits?|bandages?|wrappings?|nets?|shrouds?|tags?|trappings))|\bmummified\b/],
  ['sample', /\banimal (?:skulls?|bones?|horns?|remains|teeth)\b/],
  ['human-remains', /\bhuman (?:remains?|bones?|skulls?|skeletons?|hair|teeth|mandibles?)\b|\bskeletal remains?\b|\bskeletons?\b|\bskulls?\b|\bcrani(?:um|a)\b/],
  ['glass', /\bglass(?: fragments?| rods?| canes?| vessels?| ingots?)?\b|\bglassware\b/],
  ['ceramic', /\b(?:pot)?sherds?\b|\bshards?\b|\bpottery\b|\bceramics?\b|\bfaience\b(?= fragment)|\bterracottas?\b(?= fragment)|\bearthenware\b|\bstoneware\b|\bporcelain\b|\bwasters?\b|\bkiln\b/],
  ['vessel', /\bvessels?\b|\bjars?\b|\bbowls?\b|\bvases?\b|\bcups?\b|\bdish(?:es)?\b|\bjugs?\b|\bjuglets?\b|\bbottles?\b|\bchalices?\b|\bbeakers?\b|\bsitulae?\b|\bpots?\b|\bflasks?\b|\bamphora[es]?\b|\bamphoriskos\b|\bpitchers?\b|\bewers?\b|\bbasins?\b|\bgoblets?\b|\bplatters?\b|\bjar (?:lids?|stoppers?|handles?|stands?|fragments?)\b|\blids?\b|\bstoppers?\b|\bhandles?\b|\bstands?\b|\bhes[- ]vases?\b|\bnemset\b|\brhyt(?:on|a)\b|\boinocho(?:e|ai)\b|\blekyth(?:os|oi)\b|\bkraters?\b|\bskyphos\b|\bkantharos\b|\bkylix\b|\bbuckets?\b|\bcauldrons?\b|\btrays?\b|\bcanteens?\b|\bpilgrim (?:flasks?|bottles?)\b|\btankards?\b|\bbraziers?\b|\bincense burners?\b|\bcensers?\b|\btureens?\b|\bsaucers?\b|\bteapots?\b|\bcoffee ?pots?\b|\bcontainers?\b|\bcrucibles?\b|\boffering dish(?:es)?\b|\bpans?\b|\burns?\b|\bcosmetic objects\b|\bplates?\b|\bhydria\b|\bmugs?\b/],
  ['statue', /\bstatues?\b|\bstatuary\b|\bblock statues?\b|\bsphinx(?:es)?\b|\bbusts?\b|\bsculptures?\b|\bcoloss(?:us|i|al)\b|\bstatue (?:groups?|fragments?|bases?|heads?)\b|\bgroup statues?\b|\bdyads?\b|\btriads?\b|\bpair statues?\b|\b(?:head|torso|bust|face|arm|hand|foot|leg|body|elbow|knee|ear|eye|nose|beard|uraeus|fist|finger|toe|wing) (?:of|from) (?:an? |the )?/],
  ['figurine', /\bstatuettes?\b|\bfigurines?\b|\bfigures?\b|\bpaddle dolls?\b|\bdolls?\b|\bterracotta figures?\b|\bbronzes?\b(?= of)|\bstatuary groups?\b|\bfigure vases?\b/],
  ['metalwork', /\bmetalwork\b|\bmetal (?:fragments?|objects?|fittings?)\b|\bgold (?:leaf|foil)\b|\bcopper fragments?\b|\bfoil fragments?\b|\bwire\b|\bchains?\b|\brivets?\b|\bferrules?\b|\bbronze (?:fragments?|objects?)\b|\bingots?\b|\bsilver\b(?= \()|\bfinials?\b|\bhinges?\b|\bbronze vessels? fittings?\b|\b(?:bronze|copper|silver|gold|metal) mounts?\b/],
  ['woodwork', /\bwoodwork\b|\bwood(?:en)? (?:fragments?|panels?|objects?|carvings?)\b|\bpanels?\b|\bcarved wood\b|\bwood\b(?=$| \()/],
  ['sample', /\bsamples?\b|\bspecimens?\b|\bpigments?\b|\braw materials?\b|\bores?\b|\bresins?\b|\bseeds?\b|\bgrain\b|\bbread\b|\bfruits?\b|\bfood\b|\bshells?\b(?![- ](?:pendants?|beads?|amulets?|necklaces?|bracelets?|rings?|inlays?))|\bpebbles?\b|\bbotanical\b|\bdry fruit\b|\bnatural (?:stone|object)\b/],
  ['ornament', /\bornaments?\b|\bplaques?\b|\brosettes?\b|\bdecorative (?:elements?|fragments?)\b|\bpommels?\b|\bknobs?\b|\bstuds?\b|\bbuttons?\b|\bdis[ck]s?\b|\bterminals?\b/],
];

// Names that describe a part of a statue when they stand alone as the object name: "Head", "Arm", "Body".
const STATUE_PART = /^(?:left |right |upper |lower )?(?:heads?|torso|bust|face|arms?|forearm|hands?|foot|feet|legs?|body|elbow|knee|shoulder|thigh|chest|neck|wrist|ear|eye|eyebrow|nose|beard|uraeus|fist|fingers?|digit|toe|wing)(?: fragments?)?(?: (?:at|and|with|or|of|from) .*)?$/;
// Names that say nothing about the kind of thing; the next text is read.
const EMPTY_NAME = /^(?:fragments?|objects?|miscellaneous|pieces?|parts?|sets?|groups?|items?|unknown|unidentified(?: objects?)?|ancient art|decorative arts|artifacts?|artefacts?|stones?|stone fragments?|limestone fragments?|funerary equipment)?$/;

function hit(text: string): { kind: string; at: number } | undefined {
  let best: string | undefined;
  let at = Infinity;
  for (const [kind, re] of RULES) {
    const m = re.exec(text);
    if (m && m.index < at) { best = kind; at = m.index; }
  }
  return best === undefined ? undefined : { kind: best, at };
}

function firstHit(text: string): string | undefined {
  return hit(text)?.kind;
}

// A term of an object name that names a part of the body: "Akhenaten torso", "Upper left arm and elbow".
const BODY_TERM = /\b(?:torso|bust|arms?|forearm|hands?|shoulders?|breast|waist|elbow|knee|thigh|chest|legs?|feet|foot)\b/;

function norm(text: string | undefined): string {
  return (text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ').trim();
}

/** The object kind for the words of a source record; `artefact` when nothing fits. */
export function objectKind(x: KindText): string {
  const name = norm(x.name);
  const head = name.split(/[,;(/:]/)[0].trim();
  if (STATUE_PART.test(head)) return 'statue';
  // In an English compound the last word names the thing: "female sphinx amulet" is an amulet.
  if (/\bamulets?$/.test(head)) return 'amulet';
  // "Note" in a collection of coins and paper money is a banknote.
  if (/^n?notes?$/.test(head) && /numismati|paper money|currency/.test(norm(x.collection))) return 'banknote';
  if (!EMPTY_NAME.test(head)) {
    const k = firstHit(head);
    // A cartouche is the ring around a royal name. As one term beside another ("cartouches; finger rings") it
    // says what the thing bears, and the other term says what the thing is.
    const other = k === 'inscription' && /^cartouches?$/.test(head) ? firstHit(name.slice(head.length)) : undefined;
    if (other) return other;
    if (k) return k;
  }
  // The whole name. A gloss in brackets explains a term and is no term itself: in "roundels (circular panels);
  // garment" the thing is no panel. So the name is read without its brackets first.
  const bare = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const inBare = hit(bare);
  const rest = inBare ?? hit(name);
  if (rest) {
    // "Akhenaten torso, Aten cartouches": a term that names a part of the body, before the first word of a rule,
    // makes the thing a piece of a statue; the terms after it say what is on it.
    const before = (inBare ? bare : name).slice(0, rest.at).split(/[,;]/).slice(0, -1);
    if (before.some((t) => BODY_TERM.test(t))) return 'statue';
    return rest.kind;
  }
  const title = norm(x.title);
  // In an English compound the last word names the thing, in a title as in a name: "Food Model Amulets".
  if (/\bamulets?$/.test(title.split(/[,;(/:]/)[0].trim())) return 'amulet';
  // A title names the thing in its first words: "Head of a king" is a statue, "Relief of …" a relief.
  const lead = /^(?:the |an? )?(?:fragment(?:ary)? (?:of|from) (?:an? |the )?)?(?:upper |lower |left |right )?(head|torso|bust|face) (?:of|from)\b/.exec(title);
  if (lead) return firstHit(title.slice(0, lead.index + lead[0].length + 24).replace(/^.*?\b(?:head|torso|bust|face) (?:of|from) /, '')) === 'relief' ? 'relief' : 'statue';
  // What stands after "with" is on the thing or beside it: "Arch with Running Vines, Leaves, and Fruit" is no fruit.
  const t = firstHit(title.split(/ with /)[0]) ?? firstHit(title);
  if (t) return t;
  return firstHit(norm(x.classification)) ?? 'artefact';
}
