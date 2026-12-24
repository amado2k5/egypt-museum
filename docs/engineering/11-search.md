# 11 · Search

How a visitor finds a record by its name: a town, a village, a person, a monument, an object. This document is the
design of the first tier of search (`04-architecture.md`, section 8): the names index. The second tier, full text of
the prose, comes with the prose.

Files: `site/scripts/search-keys.js` (the keys and the lookup; the build and the browser both run it),
`site/lib/search.ts` (the build writes the index), `site/scripts/search.js` (the search page),
`tools/check/search.ts` (the check), `tests/search.test.ts`.

## 1. What the visitor can type

- A name in English, in Arabic, or in any spelling that a record has. On 24 December 2026 the index holds 103,259
  names of 40,622 records. A spelling that adds no key to a name already kept is not counted twice.
- With or without accents and vowel marks: "Al-Qāhirah" and "al qahirah"; "أَبُو سِمْبِل" and "ابو سمبل".
- With or without spaces: "Kafr El Sheikh" and "Kafrelsheikh"; "كفر أبو سعد" and "كفرأبوسعد". The administrative
  list of Egypt writes many Arabic names without spaces (`08-places.md`, 5b), and people type them both ways.
- With or without the article: "القاهرة" and "قاهرة"; "El Mansoura" and "Mansoura".
- Some words of the name, in any order, each word begun: "ibn tul", "saad kafr".
- Another way to write an Arabic name in Latin letters: "Mansoorah" finds Mansoura under the heading "Similar
  spellings".
- A year ("1798", "1250 BCE"): the page offers the page of that year, when the museum has one.

## 2. The keys of a name

`norm` makes the plain form of a text: lower case; accents and vowel marks removed (Unicode NFKD, then every
combining mark is dropped, which also turns أ إ آ into ا); one form for ة and ه, for ى and ي; signs of
transliteration (ʿ ʾ and apostrophes) removed with no gap; every other sign is a space.

`cut` gives two things for a name or a query:

- `kept`: the words that count. Stop words are left out ("the", "of", "al", "el", "ibn", "bin", "بن", "ابن"), and an
  Arabic word loses its article.
- `sq`: the whole text as one word, without a stop word or an article at its start.

A name is filed under each of its `kept` words and under its `sq` (`keysOf`). A key of one letter is not kept.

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
  keeps the 500 best-known, the names that are this word and nothing more first. `/search/index.json` lists the
  common words. The script then looks the query up by another word and by `sq`. A hamlet "Izbat X" is found by
  "izbat x" or by "x"; "izbat" alone shows the best-known.

On 24 December 2026: 3,039 files of names and 2,584 files of skeletons, 31.5 MB together before compression; the
largest file has 167 KB.

## 4. The lookup

`lookup(query, index, load)` loads two files at most: the file of the query's `sq`, and the file of the query word
that fewest names have. It rates only the names with a word that begins with the key (a binary search in the words of
the file), with `score`:

| Points | When |
|---|---|
| 100 | the same name (`sq` or the kept words are equal) |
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
page and reports a record that is not among the first 200 results for its own name. It also reports an index that
was built from other data than the repository holds. On 24 December 2026 it passes for all 103,259 names in 13
seconds.

## 7. Not built yet

- Full text of the prose (Pagefind), loaded only when the visitor asks for it.
- Museum numbers of objects as keys.
- Suggestions while typing in the header of other pages: the header field sends the visitor to `/search/`.
