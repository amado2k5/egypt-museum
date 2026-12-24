# 05 · Hieroglyphs and the other scripts as text

Written 24 December 2026, before the build. Sections 1 to 3 are measured facts. Section 4 is the plan. Section 6
is the test that decides between the plan and its alternatives; its results are written into section 7 when the
test has run.

## 1. The rule

Hieroglyphs are text. A visitor can select them, copy them, search for them and hear a screen reader announce
them. Each hieroglyphic string on the site is shown with three companions: its transliteration in Manuel de Codage
(the plain-letter code that Egyptologists type, "MdC"), its scholarly transliteration, and an English reading.
Coptic, Greek, Demotic transliteration and Arabic follow the same rule: real characters with the right `lang`,
never a picture of text.

## 2. What Unicode gives

- **Signs:** Egyptian Hieroglyphs U+13000 to U+1342F (1,072 signs, the Gardiner list and its supplements) and
  Extended-A U+13460 to U+143FF (3,995 signs, added in Unicode 16).
- **Format controls** U+13430 to U+13455. Hieroglyphs are written in square groups ("quadrats"), not in a row.
  The controls say how neighbouring signs share a square: U+13430 vertical joiner (one above the other), U+13431
  horizontal joiner (side by side inside a group), U+13432 to U+13435 and U+13439 to U+1343B insertion at a corner
  or in the middle, U+13436 overlay, U+13437 and U+13438 begin and end of a segment (brackets for nested groups),
  U+1343C to U+1343F enclosures (the walled and plain rings), U+13440 mirror, and U+13441 to U+13455 damage marks.
  The cartouche has its own signs (U+13379 begin, U+1337A and U+1337B end).

## 3. What the fonts and browsers do (measured)

Measured with fontTools on the files named, on 24 December 2026.

| Font | Licence | Signs | Controls | Can it stack signs? |
|---|---|---|---|---|
| Noto Sans Egyptian Hieroglyphs 2.002 (on the drive) | OFL | 1,072 basic, 0 Extended-A | 6 of the control code points have a glyph | **No.** Its layout features are only `aalt`, `ccmp`, `locl`, `ordn`. A string with joiners shows as a flat row |
| NewGardiner (Mark-Jan Nederhof) | OFL 1.1 | basic list and the core of Extended-A | plain variant: none | The plain font: no. Its "Omni" variants (5.2 to 6.2 MB each) interpret the controls through OpenType rules, to a nesting depth of 3 or 4, with coarse positions. The author's own advice for the web is a JavaScript renderer (HieroJax) |
| Egyptian Text (`eot.ttf`, Microsoft font-tools) | OFL | basic list | full | Yes, through the Universal Shaping Engine. 4.2 MB. Its result depends on the shaping engine of each browser and system |

So no small open font stacks signs by itself in every browser, and the fonts that do are 4 to 6 MB: far above this
museum's page-weight budget, and different from browser to browser.

## 4. The plan: lay out at build time, ship text

The generator does the work that a shaping engine would do, once, at build time.

1. **Source form.** A hieroglyphic string is stored in a record as MdC (`mdc`) and, derived from it by the tool
   `tools/hiero/mdc.ts`, as Unicode with format controls. MdC `:` becomes the vertical joiner, `*` the horizontal
   joiner, parentheses the segment marks, `<` and `>` the cartouche, `&` the insertions where the sign pair has a
   known corner. The MdC stays in the record because Egyptologists search by it.
2. **Layout.** `site/lib/hiero/layout.ts` parses the Unicode string into a tree of groups and gives every sign a
   box inside its quadrat, using the advance width and the ink box of each glyph read from the font
   (`site/lib/hiero/metrics.json`, made by `tools/hiero/metrics.py`). The rules are the simple ones of the
   standard: a vertical group scales its rows to the quadrat width and shares the height; a horizontal group shares
   the width; an insertion uses the corner table for the base sign where one exists and a default box where not.
3. **Output.** Each quadrat is an inline block one em square. Each sign is a `<span>` holding the real character,
   placed with a CSS transform (`translate` and `scale`). The format controls stay in the text as characters inside
   spans that take no space, so a copy of the text carries the full Unicode sequence, controls included. The whole
   string is wrapped in `<span lang="egy" class="hiero" role="img" aria-label="…">`, where the label is the
   transliteration and the English reading, because screen readers cannot pronounce the signs.
4. **Direction.** Signs are drawn facing right and read left to right, the convention of printed grammars. A
   record may set right-to-left for a text whose original runs that way; the layout then mirrors each glyph with
   `scaleX(-1)` and reverses the order of quadrats.
5. **Font.** NewGardiner, subset into `unicode-range` files by sign block (about 20 files), so a page downloads
   only the blocks its signs come from. The Noto font is the second family in the stack.
6. **Fallback.** Where a group cannot be laid out (a sign with no glyph, an insertion with no corner rule that the
   test judges unreadable, damage marks), the build draws that group once as an SVG from the font outlines, with
   the same text as its `aria-label`, and the page shows the SVG. `check:hiero` counts fallbacks and lists them.
7. **Without the stylesheet** the page shows the signs in a row with the transliteration beside them, which is
   still readable.

## 5. Where the hieroglyphic text comes from

| Text | Source | Note |
|---|---|---|
| The names of kings (the five-name titulary) | The MdC in Wikipedia infoboxes (`<hiero>` markup), read through the API, CC BY-SA, cited to the article and its revision | Checked against the royal-name lists in the book index (Gauthier, *Le livre des rois d'Égypte*; Budge, *The Book of the Kings of Egypt*) where the OCR allows |
| The names of gods and places | The same, plus `hieroglyphs/mdc-samples/namemdc.csv` | |
| The sign list | Unikemet (Unicode licence) and the JSesh sign descriptions (CC BY 4.0) | One `sign` record for each basic sign: its code, Gardiner number, description, phonetic values, and the records whose names use it |
| The wordmark, *Kemet* | Signs I6, G17, X1, O49 (𓆎𓅓𓏏𓊖) | The spelling must be cited to a dictionary page in the book index before it is published |

No hieroglyphic text is typed from memory. A string with no citable source is not shown.

## 6. The test

`tools/check/hiero-render.ts` opens a test page in Chromium, WebKit and Firefox (Playwright) with about forty
strings: the names of well-known kings in cartouches, vertical and horizontal groups, nested groups, each kind of
insertion, a mirrored line. For each string it draws three renderings side by side:

- A. the build-time layout of section 4;
- B. the plain Unicode string in the NewGardiner Omni font;
- C. the plain Unicode string in Egyptian Text.

It saves a screenshot per browser and compares the bounding boxes of A across the three browsers (they must agree
within 2% of an em). B and C are compared by eye and by whether the browsers agree with each other.

The plan stands if A agrees across browsers and reads correctly. If A fails on a class of group, that class goes
to the SVG fallback. B or C replace A only if they agree across browsers and can be subset below 300 KB for a
normal page.

## 7. Results

To be written when the test has run. Until then, the statements in section 4 are the plan, not a result.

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
