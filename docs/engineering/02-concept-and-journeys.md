# 02 · Concept, visitor journeys and information architecture

Written 24 December 2026, before the build. The build follows this document, and this document changes when the build
teaches something. Decisions and the options set aside are also listed, one by one, in `decisions.md`.

## 1. The idea in one paragraph

Everything in Egypt's history has two addresses: **a place on the river** and **a moment in time**. The museum gives
every visitor the same two instruments on every screen: **the River**, which answers "where", and **the Ribbon**,
which answers "when". A visitor can hold one still and move along the other: stay in Aswan and travel five thousand
years, or stay in the year 1250 and travel from Nubia to the sea. Every page of the museum, from a pharaoh to a
village to a film, shows where it sits on both. The capital of Egypt moved more than a dozen times; the river stayed.
That is the story the interface itself tells.

The site's title is **Egypt: the whole story**. Its mark is the country's own ancient name, *Kemet*, "the Black
Land", written as real hieroglyphic text. The two themes come from the same pair the Egyptians used for their world:
the dark theme is the **Black Land** (gold on Nile-silt black, the founder's first idea), and the light theme is
**Papyrus** (black ink with red-ochre headings, as Egyptian scribes wrote their rubrics).

## 2. What is new here

The survey of 35 digital Egypt projects (`docs/kickoff/digital-egypt-museums-survey.md`) found eleven gaps. The
concept answers them with seven ideas. None of the surveyed sites has all of them, and the first two are this
museum's own.

1. **Two axes, always visible.** A small instrument, the *locator*, sits in the same place on every page. It has a
   strip map of the Nile with one lit point, and a ribbon of time with one lit span. It is also the main navigation:
   selecting a point on either moves the visitor along that axis.
2. **Four directions that always mean the same thing.** Earlier and later move in time. Upstream and downstream
   move along the river. On a keyboard, a TV remote or a classroom clicker, the four arrow keys are these four
   directions on every page. A ruler's "later" is the successor. A village's "downstream" is the next place north.
3. **Every period at full weight.** By default the Ribbon gives each chapter of Egypt's history the same width, with
   its true dates written on it, so the Mamluks, the Ottomans and the republic are as easy to reach as the New
   Kingdom. One control switches it to true scale, where the visitor sees how long the pharaonic age really was.
4. **Objects come home.** An object page shows two pins: where the object was made or found, and where it is kept
   now. A place page gathers everything that left it, with the museum that holds each piece. Where a findspot was
   never recorded, the page says so.
5. **Every village.** Every governorate, district, city, town and village has a page with its name in English and in
   Arabic, its position on the river, what is near it, and the pages of old books that mention its name.
6. **Sources.** Every fact carries a source marker. Every page ends with its sources, with a page number and
   a link to the scanned page where the source is a public-domain book. Contested matters are shown as labelled
   perspectives, side by side, with no verdict.
7. **Names are the art.** Each page opens with a name plate: the English name, then the name in hieroglyphs, Coptic,
   Greek or Arabic where the record has one, each as real text. Where no open image exists, the name plate is the
   picture. No image is ever invented to fill a gap.

What was taken from the six ChatGPT concepts (`docs/kickoff/concepts-chatgpt/concepts.md`): *River Lock* gave the
idea of holding a place still; *Meanwhile* gave the rule that date precision is always shown and that two things in
the same year are not thereby connected; *Under the Glaze* and *Missing Lines* gave the separation of observation
from inference, which here is the source marker and the perspectives card. The visual language, the two-axis
locator, the equal-weight ribbon and the four directions are this museum's own. *Ear to the City* (composed sound) is
not used: a composed sound can be remembered as a recording.

## 3. The visitors and their journeys

The founder named them: a child, a student, a teacher, a scholar, a visitor planning a journey, and Egyptians who
want to find their own city or village. Each has a door on the home page under "Ways in", and each journey works
without JavaScript.

| Visitor | First action | The path | Where it ends |
|---|---|---|---|
| **An Egyptian looking for home** | Types a village name in English or Arabic into "Find a place" | The names index answers as they type. Without JavaScript, the A–Z index of places by governorate does the same job | The village page: name in both scripts, governorate and district, position on the river, nearby ancient sites and monuments, objects found nearby, mentions in old gazetteers with page links |
| **A child** | Chooses "Walk the river" | Thirty stops from Abu Simbel to Alexandria, one picture and three sentences each, large type, next and back | A "what you saw" page with the stops as a map |
| **A student** | Chooses a chapter on the Ribbon | The period page: what happened, who ruled, where the capital was, what was made, what to read; then earlier or later | A century page or a ruler page, each with sources to cite and a "How to cite this page" line |
| **A teacher** | Chooses "Teach a class" | A story opened in Gallery mode on a projector: full-screen slides, arrow keys or a clicker, bright-room contrast | The story's last slide lists its sources and a short address for pupils' own screens |
| **A scholar** | Searches an accession number, a Wikidata id or a king's name | The object or person page, its identifiers, its sources; then the graph explorer for connections | The open data: bulk downloads, the graph API, the library with page-level citations |
| **A traveller** | Chooses a governorate on the River | What to see there by period, with each monument's page and its place on the map | A printable list for the governorate (`/place/<governorate>/to-see/`, D171), with a link to official visitor information |

Three more doors serve everyone: **Search**, **Today in Egypt's history** (events by calendar day, built ahead of
time for all 366 days), and **Surprise me** (a fixed list of well-illustrated pages; the browser picks one).

## 4. Information architecture

### 4a. Top level

Seven halls and a search, named in plain words. The first two are the axes.

| Hall | Address | What it holds |
|---|---|---|
| **Time** | `/time/` | The Ribbon; 30 chapters (periods); states and dynasties; rulers in order from the first kings to the presidents; centuries; years; events; "today in history" |
| **Places** | `/places/` | The River; the atlas; 11 reaches (regions); 27 governorates; districts; cities, towns and villages; ancient sites; monuments |
| **Collection** | `/collection/` | Objects from every open collection, with "Where is it now?"; holders (the museums); plates of the *Description de l'Égypte*; 3D models |
| **People** | `/people/` | Everyone with a record: rulers, officials, scholars, saints and patriarchs, writers, artists, musicians, film-makers, scientists, athletes |
| **Writing** | `/writing/` | Scripts and languages; the hieroglyphic sign list; royal names; texts and papyri; the library of sources |
| **Life** | `/life/` | Long views: one subject through all ages, each a page and a slide show (decision D175). Subjects: religions, the Nile and the land, daily life, work, science, law, literature, art, music, cinema, food, living culture |
| **Stories** | `/stories/` | Feature exhibits on single topics, and tours; each can be played in Gallery mode |
| Search | `/search/` | Names of every record; full text of every page with prose |

The footer carries the legal and method pages (section 5e of the kickoff prompt) and the open-data pages.

### 4b. Record pages and their permanent addresses

Every record has one permanent address, `/<class>/<slug>/`. A slug never changes; a renamed record keeps its old slug
as an alias that redirects.

| Class | Address | Examples |
|---|---|---|
| period | `/period/<slug>/` | New Kingdom; Fatimid Egypt; the Republic |
| state | `/state/<slug>/` | Eighteenth Dynasty; Ptolemaic Kingdom; Mamluk Sultanate; Khedivate |
| person | `/person/<slug>/` | Hatshepsut; Shajar al-Durr; Taha Hussein |
| place | `/place/<slug>/` | Aswan Governorate; Kom Ombo district; a village; Memphis |
| monument | `/monument/<slug>/` | Temple of Philae; Mosque of Ibn Tulun; the High Dam |
| object | `/object/<slug>/` | An object in the Met, Cleveland, the Walters and others |
| event | `/event/<slug>/` | The battle of Kadesh; the opening of the Suez Canal; 1919 |
| work | `/work/<slug>/` | A text, book, film, song or journal |
| topic | `/topic/<slug>/` | The inundation; cotton; the Coptic calendar |
| deity | `/deity/<slug>/` | Gods of ancient Egyptian religion, in that religion's own frame |
| group | `/group/<slug>/` | Religious communities, institutions, peoples, organisations |
| sign | `/sign/<code>/` | One hieroglyph, by its Gardiner code |
| holder | `/holder/<slug>/` | A museum or library that holds objects |
| source | `/source/<slug>/` | A book, journal volume, dataset or collection that the museum cites |
| story | `/story/<slug>/` | A feature exhibit or a tour |

Crossing pages are built from the two axes: `/at/<reach>/<period>/` ("Aswan and Nubia in the New Kingdom").
Calendar pages: `/century/<n>/`, `/year/<n>/`, `/day/<mm-dd>/`.

The pages that are no record (the halls, the lists, the days, the years, the pages about the museum) have permanent addresses too.
They stand in `site/addresses.lock`, one on a line; the check `lock` compares the file with the build. After a build with new
pages, `node tools/check/addresses.ts --write` writes them in. A page that leaves needs a line under `pages` in `schema/former.json`
with the page that took its place (D363).

### 4c. The anatomy of a record page

In reading order, which is also the order without styles or scripts:

1. **Locator**: the River and the Ribbon, with this record's point and span, and the four direction links.
2. **Name plate**: the name in English; other scripts; one line that says what this is and when.
3. **Picture**, when an open one exists, with its credit and licence beside it. Human remains are behind a notice.
4. **In one line**: a sentence a child can read.
5. **At a glance**: the facts as a list, each with a source marker.
6. **The account**: prose where the museum has written some, with citations.
7. **Perspectives**, where a matter is contested.
8. **Connections**: related records in groups (people, places, objects, events), built from the graph.
9. **On the river** and **in time**: a small map and the neighbours on each axis.
10. **In the library**: pages of public-domain books that mention this name, with links to the scans.
11. **Sources** and **how to cite this page**; identifiers (Wikidata, Pleiades, GeoNames, accession number).
12. **Kept by**: for records owned by islam.museum, a notice and a link to the record there.

### 4d. Gallery mode: TV, projector and kiosk

Every story and every tour has a presentation address, `/story/<slug>/show/`. It is a plain page of full-screen
slides that snap as the visitor scrolls, so the up and down keys of a keyboard or a remote already work without
JavaScript. Scripts add left and right, a progress line, timed advance for a kiosk, and a bright-room switch. Type is
sized for reading at a distance, the layout keeps a 5% safe area, and thin gold lines are replaced by solid shapes.
Any other page can also be read in Gallery mode: a switch in the header enlarges the type scale, hides the side
columns and turns the four arrow keys into the four directions.

## 5. Scope decisions that shape the content

- **Recorded history, with prehistory as the opening chapter.** The first chapter is "Before writing". The weight is
  on what follows.
- **Thirty chapters.** The list is in `04-architecture.md` (the period table). It does not stop at Cleopatra: 20 of
  the 30 chapters come after her.
- **The mosques of Wikidata's bulk import** (about 65,000 items) are not given a page each. They are listed on the page of
  the place they stand in, by their Arabic names (`08-places.md`, section 12). The reason: a page with only a name and a point adds weight and nothing a visitor can read. This can be
  reversed class by class.
- **Islamic-era records owned by islam.museum** appear here with a "Kept by islam.museum" notice and a link to the
  full record. They are copied in by a sync script and never edited here.
- **English only.** Arabic, Coptic, Greek and Egyptian appear as the forms of names and terms, always as tagged text.
- **No Qur'an text is printed** in version 1. Verses are cited by number and linked to islam.museum's reader.
- **No picture of a prophet or a Companion**, historical art included: the object is described and linked.
- **No AI illustration in version 1.** The rule allows labelled AI illustrations, but this session has no image
  model, and a museum of sources is stronger without them. Maps and diagrams are drawn by code from open data and
  are credited as such.
