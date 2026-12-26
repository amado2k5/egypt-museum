# 11 · Search

How a visitor finds a record by its name: a town, a village, a person, a monument, an object. This document is the
design of the two tiers of search (`04-architecture.md`, section 8): the names index (sections 1 to 6) and the search
in the texts of the museum (section 7).

Files: `site/scripts/search-keys.js` (the keys and the lookup; the build and the browser both run it),
`site/lib/search.ts` (the build writes the index), `site/scripts/search.js` (the search page),
`tools/check/search.ts` (the check), `tests/search.test.ts`.

## 1. What the visitor can type

- A name in English, in Arabic, or in any spelling that a record has. On 24 December 2026 the index holds 256,381
  names of 116,913 records. A spelling that adds no key to a name already kept is not counted twice.
- With or without accents and vowel marks: "Al-Qāhirah" and "al qahirah"; "أَبُو سِمْبِل" and "ابو سمبل".
- With or without spaces: "Kafr El Sheikh" and "Kafrelsheikh"; "كفر أبو سعد" and "كفرأبوسعد". The administrative
  list of Egypt writes many Arabic names without spaces (`08-places.md`, 5b), and people type them both ways.
- With or without the article: "القاهرة" and "قاهرة"; "El Mansoura" and "Mansoura".
- Some words of the name, in any order, each word begun: "ibn tul", "saad kafr".
- Another way to write an Arabic name in Latin letters: "Mansoorah" finds Mansoura under the heading "Similar
  spellings".
- The number of an object, as on a label or in a book, or shorter: "9.182.7" finds "09.182.7a–c", "6043" finds
  "E6043", "A466351" finds "A466351-0".
- A year ("1798", "1250 BCE"): the page offers the page of that year, when the museum has one.

## 2. The keys of a name

`norm` makes the plain form of a text: lower case; accents and vowel marks removed (Unicode NFKD, then every
combining mark is dropped, which also turns أ إ آ into ا); one form for ة and ه, for ى and ي; signs of
transliteration (ʿ ʾ and apostrophes) removed with no gap; every other sign is a space.

Where letters meet digits a word is cut ("E6043" is "e" and "6043"), and a number loses the zeros at its start
("09.182.7" is "9", "182" and "7"). An ordinal ("18th") stays whole.

`cut` gives four things for a name or a query:

- `kept`: the words that count. Stop words are left out ("the", "of", "al", "el", "ibn", "bin", "بن", "ابن"), and an
  Arabic word loses its article.
- `sq`: the whole text as one word, without a stop word or an article at its start. When less than two letters would
  be left ("بنت ع"), the first word stays; and a number such as "04" keeps its zero.
- `tail`: for a number with up to three letters before it, the number alone as one word: "E.433.1982" gives
  "4331982". For every other text it is empty.
- `stems`: for the number of a part of an object, the number without the letters of the part, with and without the
  letters before it: "E77A" gives "e77" and "77".

A name is filed under each of its `kept` words, under its `sq` and under its `tail` (`keysOf`). A key of one letter
is not kept.

## 3. The files

The build writes `/search/idx/<prefix>.json`: every name that has a key beginning with that prefix, with the
record of each name (address, label, one line that tells it apart, importance). A prefix is the first two letters of
the key. A file with more than 1,500 entries is split by one more letter; `/search/index.json` lists the split
prefixes, so the script knows which file holds a key without asking. A file name is plain ASCII: a letter that is
not a to z or a digit is written as `u` and its code point.

Two limits keep every file small:

- **A split file** keeps the names whose key ends there, and the 60 best-known names below it. A visitor who has
  typed "ka" sees the best-known names and the line "type more letters".
- **A common word.** More than 500 names can have one whole word as a key ("izbat", "kafr", "محمد"). Such a file
  keeps the 500 best-known, the names that are this word and nothing more first, then the museum numbers that are
  this word after their letters ("X12" under "12"), then the parts of an object ("E77A" under "77"). `/search/index.json` lists the
  common words. The script then looks the query up by another word and by `sq`. A hamlet "Izbat X" is found by
  "izbat x" or by "x"; "izbat" alone shows the best-known.

Three rules are for the objects of the collection (decisions D75 and D229):

- **A shared name.** An object has the name of its kind more often than a name of its own: 4,138 objects are named
  "Amulet", 2,348 "Scarab", 1,797 "Jar". When more than 50 objects have one whole name, the index holds one entry
  for the name: "Amulet · 4,138 objects have this name: see the list". It leads to `/collection/named/amulet/`, a
  list of all of them, 100 on a page, objects with a picture first. The objects are not filed one by one under
  that name; they stay filed under their other names. On 24 December 2026 there are 162 such names.
- **A long title.** A name of more than 120 letters is the description of a print or a photograph. The index holds
  its first words, as many whole words as fit, so the object is found by them (`indexName`).
- **The museum number.** The number that a museum gave to an object ("26.7.1394", "E.Misc.56.20") is a name of the
  object for the search: its accession number, inventory number, USNM number or ID number. The number of the lot
  in which the Smithsonian received it ("accession lot") is no name of it, because many objects share one ("003289"
  is on 93). A visitor who has the number from a label or from a book finds the object with it. The line under each
  object in a result names the museum and the number, because the name alone does not tell two jars apart.

On 24 December 2026, with the objects: 256,381 names of 116,913 records in 7,419 files, 78.0 MB together before
compression; the largest file has 195 KB. Before the objects came in there were 103,259 names of 40,622 records in
5,624 files (31.5 MB).

## 4. The lookup

`lookup(query, index, load)` loads two files at most: the file of the query's `sq`, and the file of the query word
that fewest names have. It rates only the names with a word that begins with the key (a binary search in the words of
the file), with `score`:

| Points | When |
|---|---|
| 100 | the same name (`sq` or the kept words are equal) |
| 95 | the same number without the letters before it: "12" for "X12" |
| 94 | the same number without the letters of its part: "E77" and "77" for "E77A" |
| 90 | every word of the query is a whole word of the name, in order: "ibn tulun" in "Ahmad ibn Tulun" |
| 80 | the name begins with the query |
| 70 | whole words in another order |
| 60, 50 | each word of the query begins a word of the name, in order or not |

Of equal answers the better-known record comes first (importance), then a label before another name, then the
shorter label. Each record is shown once, with the name that answered when it is not the label.

**Similar spellings.** When fewer than 8 records answer and the query is in Latin letters, the script loads one more
file, from `/search/sk/`. It holds the names by the skeleton of each word: consonants only, one letter for g, j and
q, for s and z, for kh, for sh; no h at the end. "Mansoura" and "Mansurah" both give `mnsr`. A skeleton of fewer than
three letters is not looked up, but it is compared: one longer word carries the query, so "Meet Ghamr" finds Mit Ghamr. A name of
short words only ("Menia El Qamh", "Meet Abo El Kom") is looked up and compared as one word. These records are shown under their own heading, with a sentence that says why.

**A title before the name.** Farouk has no name with "الملك", so "الملك فاروق" found nothing. When no record answers and the
query begins with a title or with the kind of a building ("King", "President", "الملكة", "سيدنا", "Mosque of", "جامع"), the
script asks again without that word (`untitled`), and the page says so: 'These are the results for “فاروق”, without the
first word.' A name that has its title in the museum is found with it, and nothing is dropped. There is one more case: "Queen
Hatshepsut" stands in the title of nine works, so there are results, but the queen was not among them. When the query begins with
the title of a person and no person answers, the best-known person of the bare name comes first.

**A governorate after the name.** Many villages have one name, and people say which one they mean: "Tala, Monufia", "تلا
المنوفية". When no place or monument answers, the script reads the last one to three words as a governorate (`inProvince`), looks up
the rest, and keeps the records whose line names that governorate. The page says so. The names come from the records of the
governorates through `provinces` in the index, so another country needs no change in the code.

## 5. The page

`/search/` is a complete page without the script: the form, and the lists from A to Z of every class. The script
adds the results into a live region. The words it shows are in the page (`data-strings`), so the script holds no
text of the interface. The results can be narrowed to one class. The address keeps the query behind the sign `#` (`/search/#q=`), which a browser sends to no server (D364); an older address with `?q=` is still read. So a result
list can be shared; the canonical address stays `/search/`. Nothing is sent to a server but the requests for index
files, and nothing is stored.

## 6. The check

`node tools/check/run.ts search` (in `npm run check:built`) looks up every name of every record with the code of the
page and reports a record that is not among the first 200 results for its own name. For a shared name of objects it
asks for more: the entry of the list must be among the first 10 results for that name, and the pages of the list in
the built site must hold the object. A museum number is a name like any other, so every object must be found by its
number, and by the short ways to write it (`typedForms`: without zeros at the start, without the letters before it,
without the letters of its parts after it). The check also reports a name of two letters or more that is too short
to look up, and an index that was built from other data than the repository holds. It asks for the names of the records without
the help of the titles (section 4), so that this help cannot hide a gap in the index. Last, it asks a list of queries as visitors
type them (`TYPED`) and every famous name (section 9), and wants the right page first. On 24 December 2026 it passes for
all 256,381 names and for 38,068 short forms of numbers.

The first run of the check with the objects failed with 21,547 problems: an object was "result 201 for its own name
Jar". The check was right. The cause was the index, which filed thousands of objects under one name, and the fix is
the first two rules of section 3. When the short numbers came into the check, it failed again with 144 problems:
"12" did not find X12, and "77" did not find E77A. The fix was the rows of 95 and 94 points, not a softer check.

## 7. The search in the texts

A visitor who looks for "clover", "ransom" or "strike" looks for no record. The words stand in a chapter, a story,
the account of a record or a page about the museum. The search page shows these passages under the names, with the
heading "In the texts of the museum".

**A passage** is the text under one heading. Every heading of an account and of a page about the museum has an anchor
made from its words (`a-the-canal`), and a part of a story has its number (`s-3`). A result leads to that place on the
page, and not only to the page. The headings of a text can therefore be linked from outside too.

**Where the text comes from.** Each template hands in the HTML of the text that it has just made (`store.texts`), so the
index holds what the page shows: the numbers of the notes are taken out, and the honorifics are in. The formula of
honour is shown in a result and is not looked up.

**The words.** `site/scripts/search-text.js` cuts a text and a query in the same way (`norm` of section 2, then `stem`):
an English plural is filed under its singular, an Arabic word loses its article, and about a hundred very common
English words are left out. Nothing else is cut. A query word of four letters or more also finds the words that begin
with it: "farm" finds "farmer", for fewer points.

**The files** (`site/lib/texts.ts`):

| File | What it holds |
|---|---|
| `/search/text/index.json` | the number of passages, the length of each, and the page that each belongs to |
| `/search/text/w/<xx>.json` | the words that begin with two letters; for each word its passages and how often each holds it |
| `/search/text/p/<n>.json` | sixteen passages: address, title, kind of page, heading, text |

A word of the title counts twice more for its passages, and a word of the heading three times more.

**The order.** Only the passages that hold every word of the query are shown. When there is none, the page says so and
shows the ones that hold the most of them, and at least half. The points are BM25: a word that few passages have counts
more, and a long passage does not win by its length. Not more than two passages of one page stand before the passages of
other pages.

**The result** shows the page, the heading, the kind of page, and a piece of 34 words round the words of the query,
which are marked by weight and by an underline, and not by a colour alone.

**Why not Pagefind.** The first design named Pagefind for this tier. Decision D176 replaced it: the prose is small, the
letter rules of the names index serve Arabic names inside an English text, the check can ask the index with the code of
the page, and the site needs no WebAssembly and no further package.

**The check** `node tools/check/run.ts texts` (in `npm run check:built`) asks the built index, for every passage, for three
of its own rarest words. The passage must be among the first 20 results, its page must exist, and the page must hold its anchor.

## 8. Search by the number of another list

A scholar often has a number and not a name. Two kinds of number work.

- **The number that a museum gave to its object** ("61.263", "E 10776") is a name of the object in the names index (section 2).
- **The number of a record in a list of the world**: Wikidata, Pleiades, GeoNames and VIAF. `emitIds` in `site/lib/search.ts` writes
  `/search/id/<nn>.json`, one file for each pair of last digits. The search reads "Q1523", "pleiades 736963", the web
  address of an entry, and a bare number of five digits or more, which is looked up in all of the lists (`idKeys` in
  `search-keys.js`). The record stands before the names that the query finds.

The check `search` looks up every such number of every record.

## 9. Where to begin

A visitor who types "mummies" or "Suez Canal" meets hundreds of names. A guide at the desk of a museum would name five pages. The
file `schema/search-guides.json` holds that answer for the words that visitors search most: 112 guides, 650 English and 600 Arabic
words (24 December 2026).

- **A guide** has its words, the same words in Arabic (`ar`), a heading, and two to seven pages: a record (`deity/anubis`), a story or one part of it
  (`story/the-dead-and-their-tombs#3`), or an address with its name.
- **The key.** `guideKey` in `search-keys.js` takes the plain words of the query and leaves out those that name no
  subject ("the", "ancient", "Egypt", "history", "who was"). A query of such words only keeps them: "history of Egypt"
  is a question of its own. One word belongs to one guide. An Arabic word loses its article, so "المرأة" and "مرأة" are one key.
  A query that begins with a title and has no guide is asked again without the title.
- **`lead`** names, for some of the words, the page that stands first. "Sadat", "Mubarak" and "Nasser" share the guide of the
  presidents; each word puts its own president at the head.
- **Every exhibit and every hall** is a page of at least one guide with Arabic words; a test holds this.
- **`first`: the famous names.** The rules of section 4 put a namesake first where a well-known name is only a part of the
  name of its record: "صلاح الدين" gave al-Ashraf Khalil, "الحسين" gave Umar Makram, "mary" gave the Hanging Church. A short
  table by hand (15 rows) names the records that stand before all other results. The query must be exactly the word, in the
  plain form of section 2 with its article: "الحسين" is the mosque and its quarter, "حسين" is a name of many men. All other
  results stay below. `answer` in `search-keys.js` puts the names, the famous names and the guide together.
- **The file** is `/search/guides.json`. The search page loads it with the first query and shows the guide above the
  names. The names stay: a guide adds and never hides.
- **Without a script** the page `/search/subjects/`, "Where to begin", shows every guide.
- **The build stops** when a guide names a page that is not in the museum, or when two guides claim one word. The test
  `tests/guides.test.ts` says the same without a build.
- **"start"** in the same file names the people whom the hall of the people shows first. The hall took the first 48
  by date before, so that it ended long before Cleopatra. Each person stands with a year in which that person lived, and
  the build stops when the record is of another age: the list once led to a bishop of our time in place of Saint Pachomius.

The words were chosen by the builders of the museum. No record of real searches stands behind them: the museum keeps none.

## 10. Not built yet

- Suggestions while typing in the header of other pages: the header field sends the visitor to `/search/`.
