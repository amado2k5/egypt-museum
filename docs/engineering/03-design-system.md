# 03 · Design system

Written 24 December 2026, before the build. The values here are the starting values. The tokens in
`site/styles/tokens.css` are the truth once they exist, and `check:contrast` tests every pair named below. When the
build changes a value, this document changes with it.

## 1. The idea behind the look

Egypt gives the design its two themes, so neither is a filter over the other.

- **Black Land** (the dark theme, and the default when the visitor's system asks for dark). The ancient name of the
  country is *Kemet*, "the Black Land": the dark silt that the flood left on the fields. On that black the museum
  sets gold, as a gilded mask sets gold on shadow. This is the founder's first idea, gold on black, kept and given a
  reason.
- **Papyrus** (the light theme, and the default when the system asks for light). An Egyptian scribe wrote in two
  inks: black carbon ink for the text and red ochre for headings, dates and the first words of a section. The
  English word "rubric" comes from that red. The light theme is the scribe's page: warm papyrus, black ink, red
  headings.

The accent colours of both themes come from the jeweller's bench of the pharaohs: gold, lapis lazuli (deep blue),
turquoise and faience (blue-green), and carnelian (red-orange).

The decoration of the museum is its own content. There are no borrowed lotus borders and no imitation-Egyptian
lettering. What decorates a page is the **name plate** (the record's name in each script it was written in), the
**River** and the **Ribbon** (where and when this record is), and the objects themselves.

## 2. Colour tokens

Components use only the semantic tokens. No component names a colour value.

| Token | Black Land | Papyrus | Used for |
|---|---|---|---|
| `--bg` | `#0c0a07` | `#f6efe0` | page background |
| `--bg-raised` | `#16120b` | `#fffaf0` | cards, panels, the header |
| `--bg-sunken` | `#070604` | `#ece2cd` | wells, code, the map frame |
| `--text` | `#efe6cf` | `#1c1710` | body text |
| `--text-muted` | `#b9ad90` | `#574c39` | captions, metadata |
| `--heading` | `#d4af37` (gold) | `#8f2a10` (red ochre) | headings, the wordmark |
| `--link` | `#e7c65f` | `#7a3a00` | links in text (always underlined) |
| `--link-hover` | `#f6de8f` | `#4d2400` | hovered and active links |
| `--line` | `#3b311f` | `#d6c9a8` | decorative hairlines only |
| `--line-strong` | `#8a7440` | `#7d6b45` | borders of inputs, buttons and other controls |
| `--focus` | `#5fd4c0` (faience) | `#0b6b5f` | the focus ring, 3 px, with a 2 px gap |
| `--accent-lapis` | `#8aa6f0` | `#24449c` | secondary accents, map water |
| `--accent-carnelian` | `#f08a5d` | `#b3401a` | notices, the human-remains veil |
| `--ok` / `--warn` | `#7fd39a` / `#f0c36a` | `#1f6b3a` / `#7a5200` | status marks, always with a word |

Rules:

- Text against its background is at least **4.5:1**; headings, `--text` and `--heading` are designed above **7:1**
  in both themes. Borders of controls and the focus ring are at least **3:1** against every background they sit on.
- Colour never carries meaning alone. A link is underlined; a status has a word; a period has its name beside its
  colour.
- **Chapter colours.** Each of the thirty chapters has one accent (`--chapter`), set on the page by
  `data-chapter`. It colours the chapter's segment of the Ribbon and a thin band at the top of the page. Text is
  never set in a chapter colour. Each has a dark-theme and a light-theme value with at least 3:1 against the
  background. The values are in `schema/periods.json`.
- **Images sit on `--bg-sunken`** with a hairline, so a photograph with a white background does not glare in the
  dark theme.
- **Theme choice.** The page follows `prefers-color-scheme`. A switch in the header stores the visitor's choice in
  `localStorage` and sets `data-theme` on the root. A small script in the `<head>` (an external file, cached) applies
  the stored choice before first paint. Without JavaScript the page follows the system setting. `forced-colors`
  (Windows high contrast) is supported: borders and focus rings use system colours.

## 3. Type

Four open families (all SIL Open Font License), each chosen for the scripts it must carry.

| Role | Family | Why |
|---|---|---|
| Reading text and headings | **Gentium Book Plus** | Made by SIL for scholarship in many languages. It has every letter of Egyptological and Arabic transliteration (ḥ ḫ ẖ š ṯ ḏ ꜣ ꜥ ḳ ṣ ṭ ā ī ū), polytonic Greek, true italics and small capitals, and it stays clear in light text on a dark page |
| Interface, labels and data | **Noto Sans** | Quiet and wide: the same transliteration letters as the serif, good figures for tables |
| Arabic names | **Amiri** | A revival of the typeface of the Bulaq Press in Cairo, where Arabic printing in Egypt began. The Arabic of this museum is set in Egypt's own type |
| Hieroglyphs | **NewGardiner** | The basic sign list and the core of Extended-A (see `05-hieroglyphs.md`) |
| Coptic | **Noto Sans Coptic** | Complete Coptic block, including the letters taken from Demotic |

The coverage claims in this table are checked by `tools/fonts/coverage.py` against the font files before the fonts
are subset; the check lists any letter of the test string that a family lacks.

- **Loading.** Fonts are subset into `unicode-range` files, so a page downloads only the scripts it shows
  (`tools/fonts/subset-text.py`; the files and their sizes are in `site/fonts/text/fonts.json`). Each `@font-face`
  has `font-display: swap`, and the two main families have a fallback face (Georgia, Arial) with adjusted metrics,
  so the swap does not move the layout. The hieroglyph subsets are the one exception: they load with
  `font-display: block` from their own stylesheet (decision D58). Font files have content-hashed names and are cached for a year. No font is
  preloaded from the page: a preload line would put a hashed name into every page, and one font change would then
  rewrite every page (`01`, A7).
- **Features.** The Latin, Greek and Coptic files keep the features that text needs (marks, kerning, ligatures,
  small capitals). Gentium's stylistic sets and character variants are left out; they were most of its size. The
  Arabic file keeps every feature, because Arabic needs them to join its letters.
- **Arrows.** Noto Sans has no arrow characters, so the arrows of the compass are set in Gentium, which has them.
- **Scale.** A modular scale of ratio 1.2 on phones and 1.25 from 60 em, set with `clamp()`:

  | Step | Use | Size (phone → wide) |
  |---|---|---|
  | `--t-0` | body | 1.0625rem → 1.1875rem |
  | `--t--1` | captions, metadata | 0.875rem → 0.9375rem |
  | `--t-1` | lead paragraph, h4 | 1.2rem → 1.4rem |
  | `--t-2` | h3 | 1.45rem → 1.8rem |
  | `--t-3` | h2 | 1.75rem → 2.4rem |
  | `--t-4` | h1 | 2.1rem → 3.4rem |
  | `--t-5` | the hall and home titles | 2.6rem → 5rem |

- **Measure.** Reading text is 34 to 38 em wide (about 60 to 72 characters). Line height is 1.6 for text and 1.15
  for headings.
- **Mixed scripts.** Every string that is not English carries `lang` and, for Arabic, `dir="rtl"` inside a `<bdi>`
  element, so brackets and numbers beside it stay in place (`01`, D2). Arabic is set 1.15 times the size of the
  Latin beside it, and Coptic and Greek at the same size. Transliteration is in italics.
- **Numbers.** Tables use tabular figures. Years before the common era are written "2686 BCE"; a range is written
  with an en dash and both eras when it crosses year 1.

## 4. Space and shape

- **Spacing scale** (`--s-1` to `--s-10`): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128 px, in rem.
- **Page gutter**: `clamp(1rem, 4vw, 4rem)`, plus `env(safe-area-inset-*)` on phones with a notch.
- **Corners** are square or 2 px. Egyptian architecture is post and lintel; the interface keeps straight edges.
  The one curve in the museum is the cartouche, the rounded ring around a royal name.
- **Rules.** A double hairline in `--line` separates the parts of a page, as registers separate rows on a temple
  wall.
- **Targets.** Every control is at least 44 by 44 CSS px (WCAG 2.2 asks for 24).

## 5. Layouts by screen

Breakpoints are in em, so they follow the visitor's text size.

| Name | Width | Layout |
|---|---|---|
| Phone, portrait | below 45 em | One column. The header is the wordmark with a link "Search" and the theme switch beside it, and one row of halls that scrolls sideways (the search box is on the home page and the search page). The Ribbon and the River are two strips that scroll sideways, each under one line that names where the page is ("When: The New Kingdom", "Where: Thebes"). The four directions are a bar at the end of the page content |
| Low screen (a phone held sideways) | any width, up to 30 em high | The header is two low rows: the wordmark, the halls and a link "Search" in one, the Ribbon and the River side by side in the other. The search box is left out, because there is no room for a field that a person can read. The heading of the page begins in the upper half of the screen; the browser check measures it at 740 × 360 and 844 × 390. A picture and its text sit side by side |
| Tablet | 45 to 60 em | Two columns on record pages: the story on the left, the facts on the right. The Ribbon is a full strip |
| Laptop | 60 to 100 em | Three zones: the River rail on the left edge, the content, the facts. The header has two rows (the wordmark, search and the switches; then the halls). The Ribbon runs under the header as thirty segments; the chapter of the page and its two neighbours are wider and say their names |
| Desktop | 100 to 120 em | The same with the header in one row from 130 em on, a wider picture area, and the map beside the list on hall pages |
| Wide | above 120 em | Content keeps its measure; the extra width goes to pictures, maps and margins. Text grows slowly with the width |
| Room (TV, projector, kiosk) | by choice, see below | One thing at a time, read from across a room |

**The River is drawn with the south at the top.** The First Cataract is the first reach and the sea is the last,
so the water flows down the page, "upstream" is up, and the order of the list is the order of the river. In Room
mode the up arrow goes upstream. A map of the atlas keeps north at the top, as every map does.

**Nothing sticks to the top of the window.** The header and the Ribbon scroll away with the page, so they never
cover the element that has the focus (WCAG 2.2, 2.4.11) and a phone keeps its whole screen for the content. Only
the River rail stays in view, at the side, on screens that are tall enough for all of it.

Each row is a designed layout with its own grid template, not a stretched copy of another. `check:screens` opens
each page template at 13 sizes, from 320 × 568 to 3840 × 2160, and fails on horizontal overflow, clipped controls
or text below the minimum size.

### Room mode: TV, projector and kiosk

A television reports the same size as a desktop monitor (1920 × 1080 CSS px), so the page cannot know that the
reader is three metres away. Room mode is therefore a choice, offered in three ways: the "Room" switch in the header
(stored like the theme), the address parameter `?room=1`, and the `/show/` pages of every story, which are built
for a room from the start and need no JavaScript.

In Room mode:

- text is 1.6 times larger, with a shorter measure and more line space, and from 1920 × 1080 up it grows with the
  screen (`max(160%, min(1.3334vw, 2.3704vh))`), so a television of 3840 × 2160 shows the same picture twice as
  fine and not the same letters half as large (decision D297);
- the layout shows one thing at a time: a picture with its caption, or one paragraph, or one map;
- the header is one line with the wordmark and the two switches, then one line that says when and where the page
  is ("When: The Fatimids 969–1171 · Where: All of Egypt"). The search box and the long rows of the Ribbon and the
  River are left out, and the row of halls stands on the home page only: from a sofa nobody aims at thirty small
  segments. The arrow keys do the work of the rows (decision D242);
- content stays inside a **safe area** of 5% on every side, because many televisions cut the edges of the picture;
- contrast is raised (`--text-muted` is replaced by `--text`), for a lit classroom;
- a quiet line at the foot of the screen names the keys and where each one leads (`site/scripts/room.js`, decision
  D296). Four arrows and Enter are enough for the whole museum:
  - on the home page, right starts the walk along the river, and down goes to the doors on the picture of the night;
  - on a record, left and right follow its compass: earlier and later, or the one before and the one after in its
    list (decision D295). Up and down go upstream and downstream where the record stands on the River;
    everywhere else they read on, by 70% of a screen;
  - Enter begins to choose a link: the arrows then go to the nearest link in that direction, and Enter opens it.
    Escape or Back leaves the links, and after that goes up one level;
- the focus ring is 6 px wide;
- a story can advance by itself (a slide every 20 seconds), with a visible pause control, and it stops when
  `prefers-reduced-motion` is set.

## 6. Motion

| Token | Value | Use |
|---|---|---|
| `--d-1` | 120 ms | hover and press |
| `--d-2` | 200 ms | menus, the theme change |
| `--d-3` | 360 ms | page transitions |
| `--ease` | `cubic-bezier(.2,.7,.2,1)` | everything |

- **Page transitions** use CSS cross-document view transitions, which need no JavaScript. The River and the Ribbon
  have transition names, so on a move to a later period the Ribbon slides and on a move downstream the River
  marker travels. Browsers without the feature show a normal page change.
- Motion explains a change of place or time; nothing moves for decoration. There is no scroll-driven movement of
  the page itself.
- With `prefers-reduced-motion: reduce`, transitions are instant and nothing advances by itself.

## 7. Components

| Component | What it is |
|---|---|
| Header | The wordmark (Kemet in hieroglyphs, with "Egypt" in Latin letters), the seven halls, search, the theme switch, the Room switch |
| The Ribbon | Thirty chapters as equal segments, the current one marked; each segment is a link. A switch shows true scale |
| The River | A drawing of the Nile from the First Cataract to the sea with the eleven reaches; the current reach is marked; each reach is a link |
| The compass | Four links on every record: earlier, later, upstream, downstream. A record with no year and no place on the River gets the one before and the one after in its list, and the list (`site/lib/ways.ts`, decision D295) |
| The opening | The head of a chapter: its name, its years, one large picture and a list of what is on the page, under a line in the colour of the chapter (`site/styles/time.css`, decision D299). The head of a hall is a smaller form of it. The pictures are in `site/config/openings.json` |
| Name plate | The names of the record in each script, each with its language named. A king shows his throne name and his birth name in their cartouches; the five names with their readings follow the account. A city with many ancient names shows the names in use, and the older ones open under them |
| The account | The story of the record. It stands before the table of facts in the page, so a phone and a screen reader meet it first (decision D244) |
| Record header | Kind, title, dates, place, the lead picture |
| Facts table | Key and value rows, each with a source mark |
| Figure | A picture with its caption, credit and licence on the page, and a link to the holder's own record. No caption and no alternative text is the raw name of a file (`site/lib/pictext.ts`, decision D292) |
| Veil | A notice over human remains: a `<details>` element with a blurred preview made at build time; the visitor opens it. It works without JavaScript |
| "Sources" | The sources of the page, numbered, with page links where a scan is open |
| Cards and lists | At most 100 rows a page, with numbered pages and A–Z jumps |
| Map and locator | The atlas and the small map of a record: `07-maps.md`, sections 8 and 9 |
| Notice | Labelled perspectives ("Egyptology says…", "The Qur'anic account says…"), a note on contested dating, a "Kept by islam.museum" mark |
| Footer | The legal family of links, the sources, the licences, how to cite |

## 8. Key screens

1. **Home.** The name of the museum with Kemet in hieroglyphs, "Find your town" (a search box that answers in
   English and Arabic), and beside them **Egypt at night**: every place of the museum with a position is one light
   on a dark map, so the valley, the Delta and the oases draw themselves, and the reaches of the River stand on it
   as doors (`site/lib/night.ts`, decision D240). Under them: this day in Egypt's history, by the visitor's own
   clock; "Start here", well-known records in the order of time, from every age and from more than one keeper; a
   row for children; the halls; the Ribbon and the River as lists. A hall opens with one large picture, or with
   the night map in the hall of the places. Together the halls show the ages of Egypt: one picture of the pharaohs,
   and Mamluk, Coptic and modern Egypt in the others (`site/config/openings.json`, held by a test).
2. **A chapter** (period). One large picture with its caption, the name and the years; then the story, with the facts
   and the reaches of the River beside it (after it on a phone); then the states, the people, the events and the
   objects, and the sources.
3. **A place.** Name plate in English and Arabic (and ancient names), the locator, what it belonged to in each
   period, monuments, people, objects found here and where they are now, sources. A village with little recorded
   history still has its name, its district, its neighbours along the river and the layers of its governorate.
4. **An object.** The picture first, large; what it is; where it was found and where it is kept ("came home");
   its inscriptions as text; its holder's record.
5. **A person.** Name plate (a king's five names when they are known), dates, the reign on the Ribbon, family,
   monuments, objects.
6. **A story** (exhibit) and its `/show/` form for a room.
7. **The atlas**, **the timeline**, **the collection**, **search**.
8. **A legal page**: plain, one column, no decoration.

## 9. Accessibility rules that shape the design

- One `h1` a page, headings in order, landmarks named, a "Skip to content" link first.
- Every picture has alt text that says what it shows; a decorative drawing has an empty alt.
- Every page is complete without JavaScript and without the stylesheet. Scripts only add: search-as-you-type, the
  theme and Room switches, the map, the true-scale Ribbon.
- Focus is always visible and is never trapped. The order of focus is the order of reading.
- Text can be enlarged to 200% and the page reflows at 320 CSS px with no loss.
- No information is in colour alone, in position alone or in a hover alone.
