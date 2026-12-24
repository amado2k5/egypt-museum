# 11 · Search

How a visitor finds a record by its name: a town, a village, a person, a monument, an object. This document is the
design of the first tier of search (`04-architecture.md`, section 8): the names index. The second tier, full text of
the prose, comes with the prose.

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

Three rules are for the objects of the collection (decisions D75 and D-objfacts-10):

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
three letters is not used. These records are shown under their own heading, with a sentence that says why.

## 5. The page

`/search/` is a complete page without the script: the form, and the lists from A to Z of every class. The script
adds the results into a live region. The words it shows are in the page (`data-strings`), so the script holds no
text of the interface. The results can be narrowed to one class. The address keeps the query (`?q=`), so a result
list can be shared; the canonical address stays `/search/`. Nothing is sent to a server but the requests for index
files, and nothing is stored.

## 6. The check

`node tools/check/run.ts search` (in `npm run check:built`) looks up every name of every record with the code of the
page and reports a record that is not among the first 200 results for its own name. For a shared name of objects it
asks for more: the entry of the list must be among the first 10 results for that name, and the pages of the list in
the built site must hold the object. A museum number is a name like any other, so every object must be found by its
number, and by the short ways to write it (`typedForms`: without zeros at the start, without the letters before it,
without the letters of its parts after it). The check also reports a name of two letters or more that is too short
to look up, and an index that was built from other data than the repository holds. On 24 December 2026 it passes for
all 256,381 names and for 38,068 short forms of numbers.

The first run of the check with the objects failed with 21,547 problems: an object was "result 201 for its own name
Jar". The check was right. The cause was the index, which filed thousands of objects under one name, and the fix is
the first two rules of section 3. When the short numbers came into the check, it failed again with 144 problems:
"12" did not find X12, and "77" did not find E77A. The fix was the rows of 95 and 94 points, not a softer check.

## 7. Not built yet

- Full text of the prose (Pagefind), loaded only when the visitor asks for it.
- Suggestions while typing in the header of other pages: the header field sends the visitor to `/search/`.
