# 05 · Hieroglyphs and the other scripts as text

Written 24 December 2026, before the build. Revised on the same day (UTC), when the engine was built and the test
of section 6 had run. Sections 2, 3 and 7 are measured facts. Section 4 says how the engine works. Section 9 lists
the decisions.

## 1. The rule

Hieroglyphs are text. A visitor can select them, copy them, search for them and hear a screen reader announce
them. Each hieroglyphic string on the site is shown with three companions: its transliteration in Manuel de Codage
(the plain-letter code that Egyptologists type, "MdC"), its scholarly transliteration, and an English reading.
Coptic, Greek, Demotic transliteration and Arabic follow the same rule: real characters with the right `lang`,
never a picture of text.

## 2. What Unicode gives

The source for this section and for the grammar of the parser is the Unicode Standard 17.0, chapter 11, section
11.4 (<https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-11/>).

- **Signs:** Egyptian Hieroglyphs U+13000 to U+1342F (1,072 signs, the Gardiner list and its supplements) and
  Extended-A U+13460 to U+143FF (3,995 signs, added in Unicode 16).
- **Format controls** U+13430 to U+13455 (38 code points). Hieroglyphs are written in square groups ("quadrats"),
  not in a row. The controls say how neighbouring signs share a square:

  | Code points | What they do |
  |---|---|
  | U+13430, U+13431 | Vertical joiner (one above the other) and horizontal joiner (side by side inside a group) |
  | U+13432 to U+13435 | Insertion at a corner: top start, bottom start, top end, bottom end |
  | U+13439, U+1343A, U+1343B | Insertion in the middle, at the top, at the bottom |
  | U+13436 | Overlay |
  | U+13437, U+13438 | Begin and end of a segment (brackets for a nested group) |
  | U+1343C, U+1343D | Begin and end of an enclosure |
  | U+1343E, U+1343F | Begin and end of a walled enclosure |
  | U+13440 | Mirror the sign before it |
  | U+13441, U+13442 | A full and a half blank |
  | U+13443 to U+13446 | A lost sign: full, half, tall, wide |
  | U+13447 to U+13455 | Damage marks: which quarters of the sign before are damaged |

  The order of precedence is insertion, then overlay, then the horizontal joiner, then the vertical joiner.
- **Rotation.** A variation selector after a sign turns it: U+FE00 by 90 degrees, U+FE01 by 180, U+FE02 by 270,
  and U+FE03 and U+FE06 by 45 and 315.
- **The rings are signs.** The cartouche has U+13379 (begin), U+1337A (end with the bar), U+1337B (round end) and
  U+1342F (begin with the bar). The Hwt enclosure has U+13258 to U+1325D. The palace front U+13282 ends a serekh.
  The walled enclosure has U+13286 to U+13289. A ring in text is: opening sign, U+1343C, the name, U+1343D,
  closing sign.
- **Direction.** In a line from right to left the standard asks that the glyphs are mirrored. The mirror control
  U+13440 is for one sign that faces against its line. The standard says not to use it where the mirror image
  would change the meaning of the sign, as with the walking legs D54 and D55. Unikemet marks four such signs
  (`kEH_NoMirror`: D11, D14, D54, D55), and the converter warns when the MdC mirrors one of them.

## 3. What the fonts and browsers do (measured)

Measured with fontTools on the files named, on 24 December 2026. `tools/fonts/fetch-hiero.py` downloads the files
at pinned commits and checks their SHA-256.

| Font | Licence | File | Signs with a glyph | Controls with a glyph | Layout rules | Can it stack signs? |
|---|---|---|---|---|---|---|
| Noto Sans Egyptian Hieroglyphs 2.002 (on the drive) | OFL | 1,004,836 bytes, 1,406 glyphs | 1,072 basic, 0 Extended-A | 6 of 38 | `aalt`, `ccmp`, `locl`, `ordn` | **No.** A string with joiners shows as a flat row |
| NewGardiner 3.10 (Mark-Jan Nederhof) | OFL 1.1, Reserved Font Name "NewGardiner" | 2,871,288 bytes, 4,706 glyphs | 1,072 basic, 3,427 of the 3,995 of Extended-A | 38 of 38 | one `liga` lookup, no positioning table | **No.** The controls have glyphs, and no rule moves a sign |
| NewGardiner Omni 3.09, four variants | OFL 1.1 | 5,205,216 to 6,158,208 bytes, 38,196 to 47,277 glyphs | not counted | not counted | `liga` and `vert`, 1,854 to 2,140 substitution lookups, 30 to 40 positioning lookups | Yes, through OpenType rules, to a nesting depth of 3 or 4. The author's own advice for the web is a JavaScript renderer (HieroJax, GPL) |
| Egyptian Text 3.001 (`eot.ttf`, Microsoft font-tools) | OFL | 4,168,480 bytes, 15,612 glyphs | 1,072 basic, 21 of Extended-A | 38 of 38 | `abvs`, `blws`, `haln`, `pres`, `psts`, `rlig`, `rtlm`, `ss01`, `vrt2` for the script `egyp`: 1,998 substitution lookups, 112 positioning lookups | Yes, through the Universal Shaping Engine. Its result depends on the shaping engine of each browser and system |

So no small open font stacks signs by itself in every browser, and the fonts that do are 4 to 6 MB. Section 7
says what the browsers did with them.

Two facts that the plan did not have:

- NewGardiner 3.10 has no glyph for **568 signs of Extended-A**. Noto has none of Extended-A and Egyptian Text has
  21, so no font on the drive fills the gap. `tools/check/hiero.ts` fails a text that uses such a sign.
- Noto Sans Egyptian Hieroglyphs has no sign that NewGardiner lacks. The site ships no Noto subset.

## 4. How the engine works: lay out at build time, ship text

The generator does the work that a shaping engine would do, once, at build time. The code is in `site/lib/hiero/`.

1. **Source form.** A hieroglyphic string is stored in a record as MdC (`mdc`) and, derived from it by
   `mdcToUnicode` in `site/lib/hiero/mdc.ts`, as Unicode with format controls. MdC `:` becomes the vertical
   joiner, `*` the horizontal joiner, parentheses the segment marks, `<` and `>` the cartouche (`<S` the serekh,
   `<H` the Hwt enclosure, `<F` the walled enclosure), `\` the mirror control, `##` the overlay. `&` becomes an
   insertion where the base sign takes one, and the horizontal joiner where it does not. The dialect is the one
   of Wikipedia's `<hiero>` tags with the common parts of the standard that JSesh writes. A code that the tables
   do not know is an error; the converter guesses nothing. What the converter cannot keep (shading, a rotation,
   the small form of a sign) it drops with a warning. `unicodeToMdc` is the inverse. The MdC stays in the record
   because Egyptologists search by it.
2. **Parsing.** `parseHiero` in `parse.ts` reads the Unicode string into a tree of groups by the grammar of
   section 11.4.3 of the standard. It never drops a character. A control with no sign beside it and a ring that
   is not closed are reported as faults of the text.
3. **Layout.** `layoutQuadrat` in `layout.ts` gives every sign a box inside its quadrat, from the ink box of each
   glyph (`metrics.json`, made by `tools/hiero/metrics.py` from the font outlines). A sign keeps its natural
   size: a small sign stays small beside a tall one, as in an inscription. A group is scaled down only when it
   does not fit:
   - a horizontal group puts its parts side by side;
   - a vertical group stacks its rows and scales a row that is wider than one em;
   - an insertion puts the inserted group into an empty rectangle of the base sign (a "zone"), scaled to fit.
     The zones are measured from the outlines of the font itself: 3,475 of the 4,499 glyphs have one. Where the
     base sign has no zone at the place asked for, the two signs go side by side and the layout notes it;
   - an overlay centres its parts on each other;
   - a quadrat is one em high and as wide as its group, at most two ems. A group that is higher than one em is
     scaled to one em.
4. **Output.** `renderHiero(text, { label, rtl?, sizeClass? })` in `render.ts` returns HTML. The whole string is
   `<span class="hiero" lang="egy" role="img" aria-label="…">`, where the label is the transliteration and the
   English reading, because screen readers cannot pronounce the signs. Each quadrat is an inline block. Each sign
   is a `<span>` that holds the real character and three classes: `x` and `y` for its place and `z` for its
   scale, in steps of 0.02 em (section 7.4 says why). No element has a `style` attribute, because the
   Content-Security-Policy of the site forbids inline styles. The format controls stay in the text inside spans
   of font size zero, so a copy of the text carries the full Unicode sequence, controls included.
5. **Rings.** A cartouche, a serekh, a Hwt enclosure and a walled enclosure are drawn with CSS borders around the
   quadrats of the name, so a ring stretches to any length. The signs of the ring stay in the text and take no
   space. The palace front of a serekh is the real glyph U+13282. The signs inside a ring are set at 0.8 of the
   size of the signs outside it.
6. **Direction.** Signs are drawn facing right and read left to right, the convention of printed grammars. A
   record may set right-to-left for a text whose original runs that way (`rtl: true`). The text stays in reading
   order; the stylesheet reverses the order of the quadrats, the layout mirrors each position, and each sign is
   drawn with its mirror glyph. The mirror glyph is a glyph of the font subsets, selected by the OpenType feature
   `ss01`. It is not a CSS `scaleX(-1)`: section 7.2 says why.
7. **Font.** NewGardiner 3.10, subset by `tools/fonts/subset-hiero.py` into 40 WOFF2 files with `unicode-range`:
   one file with the 200 signs that the royal names use most, and 39 files for the other signs in code point
   order. A page downloads only the files whose signs it shows. The files are in `site/fonts/hiero/` with
   content-hashed names, and `site/styles/hiero.css` has the `@font-face` rules and the layout classes. The
   family is named "Museum Hieroglyphs" because "NewGardiner" is a Reserved Font Name, which a changed font must
   not carry. The subsets set the ascent to one em and the descent to zero, so every browser puts the baseline
   at the same place. The `@font-face` rules have `font-display: block`, because the places of the signs are
   right for this font only.
8. **Fallback.** A group that positioned text cannot show is drawn once as an inline SVG from the font outlines,
   with the same `aria-label`, and its characters stay in the text beside it. Three kinds of group need this: a
   lost sign (hatching), a sign with a damage mark (hatching over the sign), and a rotated sign.
   `tools/check/hiero.ts` counts the fallbacks and fails on any other kind.
9. **Without the stylesheet** (a reader view, a feed reader) the page shows the signs in a row, with the two ends
   of a ring among them as plain characters and each SVG at the size of the text. The format controls carry the
   `hidden` attribute, so they do not show as boxes. Measured in the three browsers; see section 7.6.

The public functions:

| Function | Module | What it gives |
|---|---|---|
| `mdcToUnicode(mdc)` | `mdc.ts` | `{ text, warnings }`; throws `MdcError` (with `column`) for code that it does not know |
| `unicodeToMdc(text)` | `mdc.ts` | The canonical MdC of a Unicode string |
| `renderHiero(text, options)` | `render.ts` | The HTML |
| `renderHieroReport(text, options)` | `render.ts` | The HTML with the faults of the text, the notes of the layout, and the groups drawn as SVG |
| `hieroPlain(text)` | `render.ts` | The signs with no controls, for a search index or a title |
| `signsIn(text)` | `render.ts` | The code points of the signs, for the font files that a page needs |
| `fallbackSigns(text)` | `render.ts` | The signs that need an outline in `outlines.json` (made by `tools/hiero/outlines.py`) |

## 5. Where the hieroglyphic text comes from

| Text | Source | Note |
|---|---|---|
| The names of kings (the five-name titulary) | The MdC in Wikipedia infoboxes (`<hiero>` markup), read through the API, CC BY-SA, cited to the article and its revision | Checked against the royal-name lists in the book index (Gauthier, *Le livre des rois d'Égypte*; Budge, *The Book of the Kings of Egypt*) where the OCR allows |
| The names of gods and places | The same | `hieroglyphs/mdc-samples/namemdc.csv` in the harvest is under the LGPL, which is not on the list of licences that this museum copies. It is not used |
| The sign list | Unikemet (Unicode licence) and the JSesh sign descriptions (CC BY 4.0) | One `sign` record for each basic sign: its code, Gardiner number, description, phonetic values, and the records whose names use it |
| The wordmark, *Kemet* | Signs I6, G17, X1, O49 (𓆎𓅓𓏏𓊖) | The spelling must be cited to a dictionary page in the book index before it is published |

No hieroglyphic text is typed from memory. A string with no citable source is not shown.

The tables of the engine have these sources. `tools/hiero/tables.py` makes them and records each source in the
file that it writes.

| Table | Source | Licence |
|---|---|---|
| Gardiner and catalogue codes of the signs (`signs.json`) | UnicodeData.txt and Unikemet.txt | Unicode License V3 |
| Phonetic codes (`phonemes.json`) | mediawiki.org, Extension:WikiHiero/phonemes, revision 8796692 | CC BY-SA 4.0 |
| The codes that WikiHiero reads in its own way | mediawiki.org, Extension:WikiHiero/Syntax, revision 8796665, and the renderer of en.wikipedia.org | CC BY-SA 4.0 |
| The signs that take an insertion | microsoft/font-tools, `EgyptianOpenType/insertions.py` | MIT |
| The royal names (`tests/fixtures/hiero/wikipedia-royal-names.jsonl`) | 1,347 `<hiero>` strings from the infoboxes of 373 English Wikipedia articles, each with its article and revision; `tools/hiero/fetch-royal-names.py` | CC BY-SA 4.0 |

Not used, because of their licences: `namemdc.csv` (LGPL), HieroJax (GPL), and the code and the font of the
WikiHiero extension (GPL). The test fetches Wikipedia's own rendering to a folder outside the repository, to
compare by eye; nothing of it is committed.

## 6. The test

`tools/check/hiero-render.ts` opens a test page in Chromium, WebKit and Firefox (Playwright), in the dark theme
(gold on `#0c0a07`) and the light theme (`#1c1710` on `#f6efe0`). The page has the 62 strings of
`tests/fixtures/hiero/test-set.json`:

- 42 strings from Wikipedia infoboxes of 20 articles, each tied to a row of the royal names and so to a revision:
  names in cartouches and serekhs, vertical and horizontal groups, nested groups, a mirrored sign, lost signs,
  two lines set from right to left;
- 14 character sequences from the figures of section 11.4 of the Unicode Standard: each kind of insertion, the
  overlay, nested clusters, a rotated sign;
- 5 frame tests (the signs of one Wikipedia name inside each other kind of ring, and with a damage mark), which
  test the engine and are not spellings of a name;
- the wordmark.

For each string the page draws three renderings side by side:

- A. the build-time layout of section 4;
- B. the plain Unicode string in a NewGardiner Omni font;
- C. the plain Unicode string in Egyptian Text.

The page is served with a Content-Security-Policy that forbids inline styles. The test:

- compares the box of every element of A across the three browsers, and the ink of every quadrat as a screenshot
  shows it. Both must agree within 2% of an em. The ink is read from a second page that shows A alone at twice
  the size, where a device pixel is 0.005 em;
- selects each string of A, copies it with the keyboard, pastes it into a text box, and requires the full
  Unicode sequence;
- fails if the policy refuses any part of the page, if the font is not loaded, or if a quadrat with a sign shows
  no ink;
- records the size of B and C in each browser;
- saves a screenshot of each sheet in each browser and theme under `/Volumes/egypt-build/out/hiero/`. With
  `--wikipedia` it also makes a sheet with A beside Wikipedia's own rendering of the same code.

The plan stands if A agrees across browsers and reads correctly. If A fails on a class of group, that class goes
to the SVG fallback. B or C replace A only if they agree across browsers and can be subset below 300 KB for a
normal page.

The test needs browsers, so it runs on the build machine. The check that runs in continuous integration is
`tools/check/hiero.ts`, which needs none: every string of the test set and every royal name parses, every sign
has a glyph, every group lays out or is a counted fallback, every class has a rule in the stylesheet, the text of
the HTML is the text that went in, and the font files and the stylesheet agree.

## 7. Results

The run of 24 December 2026 (UTC): Chromium 161.0.8219.4, Firefox 162.0.1 and WebKit 27.2, the builds of
Playwright 1.66.1 on macOS. All checks of the test passed.

### 7.1 Rendering A, the build-time layout

| Measure | Result |
|---|---|
| Selection gives the Unicode sequence | 62 of 62 strings in each browser |
| Copy and paste gives the Unicode sequence | 62 of 62 strings in each browser |
| Element boxes compared between two browsers | 2,043 in each theme; largest difference 0.0100 em |
| Ink of quadrats compared between two browsers, at 200 device pixels to the em | 789 in each theme; largest difference 0.0141 em (dark), 0.0138 em (light) |
| Parts of the page that the Content-Security-Policy refused | None |
| Font files that the test page loaded | 7 files, 207,688 bytes |

The author of the engine read every sheet of A in the three browsers and both themes. The three browsers draw A
alike: no difference shows at the size of the sheets. Every string reads correctly: the signs, their order, their
grouping, the rings, the mirrored signs, and the two lines from right to left (the quadrats in reverse order, each
sign turned, the bar of the cartouche at the left).

A beside Wikipedia's own rendering, for the 42 strings from Wikipedia: the same signs in the same groups in every
row. The differences are in what Wikipedia's renderer does not do: it draws no serekh (it prints the letters
`<S`); it has no picture for the group `D&t` of one string; it draws one group of five signs as loose pieces; it
lets a stack of four rows grow to about two lines, where A scales the stack to one em; and it does not turn a
sign for `\R90`, which A does not do either (section 7.7).

A program confirms the signs. `tools/hiero/compare-wikihiero.ts` compares the sign that this engine reads for
each code with the picture that Wikipedia's renderer uses for it. They are the same for all 1,185 different codes
of the royal names that this engine reads (8,117 signs in the names), and for all 394 phonetic and WikiHiero
codes of the tables.

Where A is weak:

- **The walled enclosure** is a ring with a broken line around it, not the bastions of the real sign. The dashes
  of the broken line fall at different places in each browser. The box and the name inside are the same.
- **An insertion at the bottom or in a narrow pocket is small.** The inserted sign is scaled to the free
  rectangle of the base sign, down to a quarter of its size. It is correct and hard to read at text size.
- **Signs inside a ring are smaller** than signs beside the ring (0.8 of their size), as in the Egyptian Text
  font. A title before a cartouche looks larger than the name.
- **A ring does not break across lines.** A long name in a cartouche needs room. Narrow screens were not tested.

### 7.2 What the test changed in A

- **Mirroring.** The plan mirrored a sign with `scaleX(-1)`. WebKit drew a sign turned by a CSS transform about
  half a pixel from its place: the ink differed between browsers by 0.0247 em at 50 pixels to the em. The font
  subsets now hold a mirror glyph for every sign, and the browsers agree.
- **Order in a right-to-left ring.** The signs are strong left-to-right characters, so `direction: rtl` alone
  does not reverse them inside a ring. The ring needs `unicode-bidi: bidi-override`.
- **The baseline.** The subsets set the ascent to one em and the descent to zero in every metrics table, so the
  place of the baseline does not depend on which table a browser reads.
- **Borders.** A browser rounds the width of a border to whole device pixels. A gap showed between the ring and
  the bar of the cartouche, and the box of the walled enclosure, which had a broken border, differed by 0.02 em
  between browsers. The bar now overlaps the ring, and the broken line of the walled enclosure is an outline,
  which takes no space.
- **The measure of the ink.** At 100 device pixels to the em the browsers round each sign to whole pixels, each
  in its own way, and the ink of one row differed by 0.0234 em while the boxes agreed within 0.0100 em. The test
  now reads the ink at 200 device pixels to the em. It prints the figure at 100 for information.

### 7.3 Renderings B and C, the fonts that lay out by themselves

| | Chromium | Firefox | WebKit |
|---|---|---|---|
| **B. NewGardinerOmni2d4** | Gives 56 of the 62 strings a width of zero and draws their signs on one spot. Only six strings, which need no vertical stacking, have the width that the other browsers give | Draws most rings and groups. Draws 9 long names on one spot (width zero) | Draws the rings and groups of every left-to-right name |
| **C. Egyptian Text** | Draws rings and groups | The same drawing | The same drawing |

- **B.** The browsers disagree on the width of 56 of the 62 strings. With the Omni4 variant they disagree on 60.
  Firefox and WebKit agree on 51. In both, a lost sign is a dense block, and the cluster that is nested three
  deep comes out as a row.
- **C.** The browsers agree on the width of 61 of the 62 strings. The other string has a sign of Extended-A,
  which the font lacks; each browser draws its own box for it. Two faults are the same in the three browsers:
  the stack of three rows in the name of Akhenaten and the stack of four rows in the name of the Aten lose their
  upper rows.
- **Right to left.** The test page forces the order of B and C with `unicode-bidi: bidi-override`. Both fonts
  then draw the ring in pieces and do not turn the signs. This is not a fair trial of what the fonts can do for
  a right-to-left line by other means.
- **Size.** Egyptian Text is 4,168,480 bytes. A subset that keeps its layout rules for the 200 most common signs,
  the controls and the rings is 401,408 bytes as WOFF2 (5,007 glyphs: the rules reach many sizes of each sign).
  The same 200 signs for A are 51,740 bytes.

By the rule of section 6, A stands. B does not agree across browsers. C agrees, and it is over 300 KB for a
normal page, it lacks Extended-A, and it loses rows in two stacks of the test set.

### 7.4 The positioning method

Three ways to say where a sign goes were measured on the royal names (1,331 names, 6,000 quadrats, 8,453 signs;
`tools/hiero/measure-cost.ts`):

| Method | HTML of all the names | gzip | brotli | Layout rules in the stylesheet | gzip | brotli |
|---|---|---|---|---|---|---|
| **a. Three classes for each sign** (`x`, `y`, `z`, in steps of 0.02 em) | 774,419 bytes | 36,810 | 24,869 | 7,545 bytes, fixed | 2,232 | 1,275 |
| b. A `style` attribute for each sign | 884,592 | 38,868 | 25,821 | 4,379, fixed | 1,392 | 1,030 |
| c. One class for each different placement | 707,588 | 33,756 | 23,788 | 31,537, and it grows with the texts | 6,433 | 5,164 |

Method **a** is the choice.

- Method b is not allowed: the Content-Security-Policy forbids inline styles. It is also the largest.
- Method c has the smallest HTML, and its stylesheet has one rule for each placement: 859 for these names, more
  for every new text, and a new stylesheet whenever a text changes. With the stylesheet counted, c is larger than
  a (brotli 28,952 against 26,144 bytes).
- Method a has a fixed block of rules, the same for one name and for every text of the site. A page pays for the
  markup of its own names only: the HTML of one name has a median of 488 bytes and is under 1,038 bytes for nine
  names in ten (largest 3,006). One sign costs 91.5 bytes before compression and 4.35 bytes in a gzip page.

The classes set CSS custom properties, and one rule turns them into a transform: `.hiero .s` is an inline block
of no width at the bottom left corner of its quadrat, moved by `translate(var(--x), var(--y))` and scaled by
`scale(var(--z))`. A step of 0.02 em is 0.6 pixels at a text size of 30 pixels.

### 7.5 The font files

| Measure | Result |
|---|---|
| Subset files | 40 files, 1,259,028 bytes in all |
| The file of the 200 most common signs | 51,740 bytes (the largest file) |
| The other 39 files | 2,936 to 40,880 bytes |
| The stylesheet `site/styles/hiero.css` | 23,621 bytes; gzip 6,932; brotli 4,119 |
| Font bytes for a page with one royal name | Median 51,740; nine names in ten under 80,520; largest 171,808 |
| Font files for one royal name | Median 1; largest 5 |
| Names that need only the file of the common signs | 1,144 of 1,331 |
| Names over 150,000 font bytes | 3 of 1,331 |

The 200 common signs cover 97.2% of the uses of a sign in the royal names (`tools/hiero/sign-frequency.ts`). The
mirror glyphs add about 27,000 bytes to the 40 files together.

### 7.6 Fallbacks, and pages without the stylesheet

| Where | Groups drawn as SVG | Why |
|---|---|---|
| The royal names | 72 of 6,000 quadrats | All 72 are lost signs (`HASH` and its kin in Wikipedia's code) |
| The test set | 4 groups in 3 strings | 2 lost signs, 1 rotated sign, 1 damage mark |

No insertion fell back to side by side, in the royal names or in the test set: the layout gave no note.

Of the 1,347 royal names, the converter refuses 16: 10 have a code that is not a known sign (`Z2s`, `Z2ss`, `iaH`,
`Ba15`, `THREE`, `v`), 5 have a character with no meaning in MdC (`?`, or wikitext that leaked into the tag), and
1 has an empty place inside a bracket. They are faults of the source and stay refused.

A probe outside the test (the three browsers, on macOS):

- **No stylesheet.** The signs stand in a row in a font of the system, the ends of a ring among them, and a lost
  sign is a hatched square. No control shows. Before the `hidden` attribute was added, each control showed as a
  box.
- **The stylesheet without the font files.** The rings are right. The signs come from a font of the system, at
  places that were computed for NewGardiner: some groups overlap, and the signs of a right-to-left line are not
  turned. This is why the subsets load with `font-display: block`.

### 7.7 What is not done and what was not verified

- **Rotation.** The converter drops `\R90` and its kin with a warning, as Wikipedia's renderer does. Unicode text
  with a rotated sign is drawn as SVG. The inverse writes `\R` and the angle, so that pair is not a round trip.
- **Shading and damage.** The converter drops the shading of MdC (`#1234`, `#b`, `#e`) with a warning, and the
  inverse drops damage marks. A damage mark reaches a text only as Unicode.
- **568 signs of Extended-A have no glyph** in NewGardiner 3.10 (section 3).
- **Columns.** Text that runs from top to bottom is not supported.
- **Real devices.** The test ran in the three Playwright browsers on one Mac. Safari on a phone, Chrome on
  Android and Windows were not tested. A screen reader was not tested; the markup is `role="img"` with a label.
  Print, forced colours and narrow screens were not tested.
- **The spelling of the names** was not checked against the book index. The engine draws what the source says.

## 8. The other scripts

- **Coptic**: Unicode Coptic (U+2C80 to U+2CFF and the letters in the Greek block), `lang="cop"`, Noto Sans
  Coptic.
- **Greek**: `lang="grc"`, set in the text face, which has polytonic Greek.
- **Demotic and hieratic**: Unicode has no block for either. They are shown in transliteration
  (`lang="egy-Latn"`), with a picture of the original where an open image exists.
- **Arabic**: `lang="ar" dir="rtl"` inside `<bdi>`, set in Amiri. Arabic appears as the form of a name or a term
  inside English text, never as a translation of the page.
- **Meroitic**: Unicode Meroitic, Noto Sans Meroitic, for the few Nubian names that need it.
- **Transliteration**: `lang="egy-Latn"` for Egyptian, `ar-Latn` for Arabic, in italics, with the letters ꜣ ꜥ ḥ ḫ
  ẖ š ṯ ḏ ḳ present in the text face.

## 9. Decisions

1. **The build-time layout (A) is the renderer.** It is the same in the three browsers, it is text, and a name
   costs one font file of 51,740 bytes. The fonts that lay out by themselves differ between browsers (B) or are
   too large and incomplete (C). Section 7.3.
2. **One font: NewGardiner 3.10.** No Noto subset, because Noto adds no sign. The subsets are named "Museum
   Hieroglyphs" because of the Reserved Font Name. The stack is `"Museum Hieroglyphs", NewGardiner, "Noto Sans
   Egyptian Hieroglyphs", "Segoe UI Historic", serif`.
3. **Three classes for each sign, no `style` attribute.** Section 7.4.
4. **A sign keeps its natural size.** A group is scaled only when it does not fit. A quadrat is one em high and
   as wide as its group.
5. **Insertion zones are measured from the font's own outlines**, not taken from the table of another font. A
   table of 184 signs from microsoft/font-tools says only which signs take an insertion when the MdC has `&`.
6. **A mirrored sign is a glyph of the font** (feature `ss01`), not a CSS transform. Section 7.2.
7. **The subsets have an ascent of one em and a descent of zero.** Section 7.2.
8. **Rings are CSS borders**, and the signs of a ring stay in the text. The palace front of a serekh is the real
   glyph.
9. **A line from right to left** keeps its text in reading order; the stylesheet and the mirror glyphs turn it.
10. **SVG only for lost signs, damage marks and rotated signs.** An insertion that has no zone goes side by side
    with a note, and the check fails on the note, so a person looks at it.
11. **Format controls carry `hidden`**, and the stylesheet shows them at font size zero. A page without the
    stylesheet shows a clean row of signs; a page with it copies the full sequence.
12. **`font-display: block` for the hieroglyph subsets**, where the design system says `swap` for the other
    faces. Section 7.6.
13. **MdC: the dialect of Wikipedia and JSesh; an unknown code is an error.** One addition of this engine:
    `&[ts]`, `&[bs]`, `&[te]`, `&[be]`, `&[t]`, `&[b]`, `&[m]` name the place of an insertion, so that an
    insertion at any place has an MdC form that converts back to it.
14. **Not used because of the licence:** `namemdc.csv` (LGPL), HieroJax (GPL), the code and font of WikiHiero
    (GPL).
15. **The common file has 200 signs**, chosen by how many royal names use each sign.
16. **The ink is compared at 200 device pixels to the em.** Section 7.2.
17. **`tools/check/hiero.ts` exports the check `hiero`.** `tools/check/run.ts` is a shared file; until it lists
    the check, `tests/hiero-check.test.ts` runs it under `npm test`.
