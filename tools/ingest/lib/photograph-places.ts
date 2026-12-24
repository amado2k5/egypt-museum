// What the photographs of the Metropolitan Museum show: the places and monuments that their titles name.
//
// The Met gives a photograph a title and no place. "Louksor (Thèbes), Vue Générale des Ruines" names the place well
// enough, and the page of Luxor Temple wants the picture. The titles are read in English (`schema/english-titles.json`
// gives the English of the French ones), so this table needs one spelling and the old English ones.
// A name in quotation marks in an English title is one that nobody has placed; no pattern reads those.
//
// `rest` marks a wide name that counts only when no other line gave a record. People are never linked from a title.
type Line = { find: RegExp; not?: RegExp; to: string[]; rest?: true };

const LINES: Line[] = [
  { find: /ab(?:u|ou) simbel/, to: ['monument/abu-simbel'] },
  { find: /simbel.*(?:great temple|temple of (?:"phre"|re\b)|middle colossus|colossus of the temple of re)|(?:great temple|temple of (?:"phre"|re\b)).*simbel/, to: ['monument/great-temple-of-abu-simbel'] },
  { find: /simbel.*(?:small temple|temple of hathor)|(?:small temple|temple of hathor|"phre" and of hathor).*simbel/, to: ['monument/temple-to-nefertari-at-abu-simbel'] },
  { find: /phil(?:ae|oe)\b/, not: /near philae|(?:north|east|south|south-east|north-east|west) of philae|between aswan and philae/, to: ['place/philae-island'] },
  { find: /temple of isis on philae|philae island, the (?:first|second) pylon|second pylon, from the first pylon/, to: ['monument/temple-of-isis-in-philae'] },
  { find: /pharaoh's bed|hypaethral temple|kiosk.*philae|uncovered temple/, to: ['monument/trajans-kiosk'] },
  { find: /village of bigeh/, to: ['place/bigeh'] },
  // The old village lies under Lake Nasser; `place/kalabsha` is the new one near Kom Ombo, which no old photograph shows.
  { find: /kalabshah?\b/, not: /village of kalabsha/, to: ['monument/temple-of-kalabsha'] },
  { find: /\bdakk(?:a|eh)\b/, to: ['monument/temple-of-dakka'] },
  { find: /\bdendur\b/, to: ['place/temple-of-dendur', 'monument/temple-of-dendur'] },
  { find: /\bdebod\b/, to: ['monument/temple-of-debod'] },
  { find: /es-sebua|wady saboua/, to: ['place/temples-of-wadi-es-sebua'] },
  { find: /gerf hussein/, to: ['monument/temple-of-gerf-hussein'] },
  { find: /\bmaharraqa\b/, to: ['monument/temple-of-maharraqa'] },
  { find: /\bqertassi\b|wady kardassy/, to: ['monument/kiosk-of-qertassi'] },
  { find: /temple of tafa\b/, to: ['monument/temple-of-taffeh'] },
  { find: /\bamada\b/, to: ['monument/temple-of-amada'] },
  { find: /\bibrim\b/, to: ['monument/qasr-ibrim'] },
  { find: /\bkorosko\b/, to: ['place/korosko'] },
  { find: /\babu hor\b/, to: ['place/abu-hawr'] },
  { find: /\baswan\b/, not: /road to aswan|between aswan/, to: ['place/aswan'] },
  { find: /elephantine island/, not: /from (?:the south end of )?elephantine/, to: ['place/elephantine'] },
  { find: /\bkom ombo\b/, to: ['monument/temple-of-kom-ombo'] },
  { find: /gebel el-silsila/, to: ['monument/gebel-el-silsila'] },
  { find: /\bedfu\b/, not: /village of edfu|view of the town/, to: ['monument/temple-of-edfu'] },
  { find: /village of edfu|edfu: general view of the town/, to: ['place/edfu'] },
  { find: /\bel kab\b/, to: ['monument/el-kab'] },
  { find: /\besna\b/, not: /building under the sand|columns of the temple/, to: ['place/esna'] },
  { find: /esna.*(?:building under the sand|columns of the temple)/, to: ['monument/temple-of-khnum'] },
  { find: /\barmant\b|\bhermonthis\b/, to: ['place/armant'] },
  { find: /\bkarna[kc]\b/, not: /from the temple of karnak/, to: ['monument/karnak-temple-complex'] },
  { find: /hypostyle hall/, to: ['monument/great-hypostyle-hall'] },
  { find: /temple of khonsu/, to: ['monument/temple-of-khonsu'] },
  { find: /\bluxor\b/, not: /barge|expedition|luxor, the small arm|a part of the village|^sakkara/, to: ['monument/luxor-temple'] },
  { find: /obelisk of luxor/, to: ['monument/luxor-obelisk-obelisk'] },
  { find: /medinet[- ]habu/, to: ['monument/medinet-habu'] },
  { find: /great temple of medinet habu|(?:court|peristyle|palace|temple|pavilion).* of ramesses iii.*medinet|medinet habu: the peristyle of the palace of ramesses iii/, to: ['monument/mortuary-temple-of-ramesses-iii'] },
  { find: /ramesseum|rameseum|rameseiom|memnonium/, not: /qurna/, to: ['monument/ramesseum'] },
  { find: /statues? of memnon|colossus of memnon|two colossi|two great colossi|qurna(?: \(thebes\))?: the colossi|left colossus|colossus of amenhotep iii/, not: /from the statues/, to: ['monument/colossi-of-memnon'] },
  { find: /palace of qurna|qurna: the palace of "menephta"/, to: ['monument/mortuary-temple-of-seti-i'] },
  { find: /valley of the (?:tombs of the )?kings|biban el-muluk/, to: ['place/valley-of-the-kings'] },
  { find: /d(?:ei|ie)r el bahari/, to: ['monument/deir-el-bahari'] },
  { find: /necropolis of thebes/, to: ['monument/theban-necropolis'] },
  { find: /\bdenderah?\b|\btentyris\b/, not: /near dendera/, to: ['monument/dendera-temple-complex'] },
  { find: /temple of abydos/, to: ['monument/abydos'] },
  { find: /mosque of hu\b/, to: ['place/hu'] },
  { find: /\bgirga\b|\bgirgeh\b/, to: ['place/girga'] },
  { find: /\bsohag\b/, to: ['place/sohag'] },
  { find: /\basyut\b/, to: ['place/asyut'] },
  { find: /necropolis of lycopolis/, to: ['monument/necropolis-of-asyut'] },
  { find: /\bbeni hasan\b/, to: ['place/beni-hasan'] },
  { find: /gebel el-teir/, to: ['place/gabal-el-teir'] },
  { find: /\bbeni suef\b/, to: ['place/beni-suef'] },
  { find: /\bsphy?i?nx\b/, not: /wady saboua|wadi es-sebua|broken sphinx/, to: ['monument/the-great-sphinx'] },
  { find: /pyramid of khufu|great pyramid|pyramid of cheops/, to: ['monument/great-pyramid-of-giza'] },
  { find: /pyramid of khafre|pyramid of chephren/, to: ['monument/pyramid-of-khafre'] },
  { find: /pyramid of menkaure/, to: ['monument/pyramid-of-menkaure'] },
  { find: /pyramids.*\bgiza\b|\bgiza\b.*pyramids|sphinx and (?:the )?pyramids|pyramids and the sphinx|pyramids from the southwest/, to: ['monument/giza-pyramid-complex'] },
  { find: /step pyramid/, to: ['monument/pyramid-of-djoser'] },
  { find: /\bsaqqara\b|\bsakkara\b/, to: ['place/saqqara'] },
  { find: /\bdahshur\b/, to: ['place/dahshur'] },
  { find: /obelisk of heliopolis/, to: ['monument/obelisk-of-senusret-i'] },
  { find: /(?:mosques? of|sultan) (?:.*and of )?sultan hasan|mosque of sultan hasan/, to: ['monument/masjid-sultan-hasan'] },
  { find: /mosque of ibn tulun/, not: /from the top/, to: ['monument/masjid-ibn-tulun'] },
  { find: /mosque of amr\b/, to: ['monument/masjid-amr-fustat'] },
  { find: /al-azhar mosque/, to: ['monument/al-azhar'] },
  { find: /mosque of (?:sultan |the caliph )?al-hakim/, to: ['monument/mosque-of-al-hakim'] },
  { find: /mosque of (?:muhammad|mohammed) ali/, to: ['monument/mosque-of-muhammad-ali-cairo'] },
  { find: /(?:tomb of sultan|mosque of) qaytbay/, to: ['monument/qaytbay-complex-cairo'] },
  { find: /tomb of (?:sultan )?al-ghuri/, to: ['monument/mausoleum-sabil-kuttab-al-ghouri'] },
  { find: /mosque and tomb of al-ghuri/, to: ['monument/madrasa-of-sultan-al-ghuri'] },
  { find: /citadel/, not: /from the citadel/, to: ['monument/citadel-of-cairo'] },
  { find: /"tombs of the caliphs"/, to: ['place/eastern-cemetery-cairo'] },
  { find: /tombs? of (?:the )?mamluk sultans|cemetery of the mamluks/, to: ['place/al-qarafa'] },
  { find: /^bulaq\b/, to: ['place/boulaq'] },
  { find: /shubra avenue/, to: ['place/shubra'] },
  { find: /gezira palace/, to: ['place/gezira'] },
  { find: /mokattam/, to: ['place/al-muqattam'] },
  { find: /pompey['’]s (?:pillar|column)/, not: /from pompey/, to: ['monument/amud-al-sawari'] },
  { find: /alexandria/, to: ['place/alexandria'] },
  { find: /\brosetta\b/, to: ['place/rosetta'] },
  { find: /\bfuwa\b/, to: ['place/fouh'] },
  { find: /\bport-said\b/, to: ['place/port-said'] },
  { find: /written valley, sinai/, to: ['place/wadi-mukattab'] },
  { find: /\bcairo\b/, to: ['place/cairo'], rest: true },
  { find: /\bthebes\b|\btheban hills\b/, to: ['place/thebes'], rest: true },
  { find: /\bnile\b/, not: /hotel of the nile/, to: ['place/nile'], rest: true },
];

/** The records that an English title names, in the order of the table. */
export function photographShows(title: string | undefined): string[] {
  const t = (title ?? '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/’/g, "'").toLowerCase();
  if (!t) return [];
  const out: string[] = [];
  for (const rest of [false, true]) {
    if (rest && out.length) break;
    for (const l of LINES) {
      if (Boolean(l.rest) !== rest || !l.find.test(t) || l.not?.test(t)) continue;
      for (const id of l.to) if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}
