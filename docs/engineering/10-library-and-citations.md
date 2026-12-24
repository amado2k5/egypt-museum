# 10 · The library and the citations

Written 23 December 2026. It describes the tools that connect the museum to its books: the source records of the
books, the citation checker, the search helper, the check that runs in CI, and the data for the section "In the
library" of a record page. The rules come from `04-architecture.md`, section 4f. Every number and every output
in this document came from a command that was run on the day of writing.

| Part | Tool | Runs | Writes |
|---|---|---|---|
| Source records of the books | `tools/ingest/library_export.py`, then `tools/ingest/library.ts` | on the Mac | `data/source/library-*.jsonl`, `derived/library/im-sources.jsonl` |
| Citation checker | `tools/cite/verify.py` | on the Mac | `content/…/<slug>.cites.json` |
| Search helper | `tools/cite/find.py` | on the Mac | nothing |
| Check `cites` | `tools/check/cites.ts` | in CI | nothing |
| "In the library" | `tools/ingest/library-matches.py` | on the Mac | `derived/library/<class>-<nn>.jsonl` |

The Python tools use only the standard library. Run them with `uv run python <tool>`; plain `python3` works too.

## 1. The index

The full text of the books is in one SQLite file, `/Volumes/LaCie/egypt-museum-raw/index/books.sqlite` (5.9 GB),
built by `scripts/build_index.py`. Set `EGYPT_INDEX` to use another file, or `EGYPT_RAW` to move the whole
harvest folder. Every tool opens the file read-only.

- `books(book_id, category, title, author, ocr_engine)`: 1,096 books in 55 categories. Five categories are the
  library of this museum: `egyptology`, `tareekh`, `geography`, `travel`, `extra-architecture` (512 books). The
  other categories are the library of islam.museum.
- `volumes(vol_id, book_id, folder, source_pdf, pages, stamp)`: 1,989 volumes. `folder` is the stable name of a
  volume. `vol_id` is not stable: the builder gives a new one when it reads a volume again.
- `pages(rowid, vol_id, page, text)`: 1,184,330 pages. `pages_fts` is the FTS5 table over `text`
  (`unicode61 remove_diacritics 2`: lower case, no Latin diacritics).

### What `page` means

**`page` is the scan leaf, counted from 1. It is not the printed page number.** The OCR script
(`ocr_book.py`) writes `page = i + 1` for the PDF page with index `i`, and the index builder copies that number.
A page without text has no row, so the numbers of a volume can have gaps. `volumes.pages` is the number of pages
of the PDF.

A citation marker always uses this number. The printed number is different: page 120 of volume 2 of Breasted's
*Ancient Records of Egypt* in the index carries the printed number 91.

The reader of the Internet Archive counts leaves from 0. So the page `N` of the index is the address

```
https://archive.org/details/<identifier>/page/n<N-1>
```

This was verified on four books. For each one the page image `https://archive.org/download/<identifier>/page/n<k>.jpg`
was fetched, read with Apple Vision, and compared with the index pages `k-1` to `k+3` (share of common words):

| Item | Leaf fetched | Index page that matches | Common words (Jaccard) | Next best page |
|---|---|---|---|---|
| `historyofegypt00brea` (scan of the Internet Archive) | n249 | 250 | 0.99 | 0.08 |
| `ancient-records-of-egypt-vol-2_202012` (PDF from an uploader) | n120 | 121 | 0.93 | 0.14 |
| `topographythebe02wilkgoog` (Google scan) | n200 | 201 | 1.00 | 0.10 |
| `BBib-Alex-05590` (Arabic, Bibliotheca Alexandrina) | n100 | 101 | 0.92 | 0.10 |

Two limits:

- **An item with several PDF files has no leaf address.** The reader address `page/n<k>` opens the first file
  of the item. The six volumes of al-Jabarti are six files of the item `pdfarabic_106`; for such a volume the
  tools give the address of the item only.
- **A Project Gutenberg text has no pages.** The index holds 68 such texts in pieces of 3,000 characters. A
  marker for such a text has no page (section 4).

### The index is behind the OCR

The index file is from 23 December 2026, 15:30. In the evening of that day the microSD harvest held OCR output
for 1,200 Egyptology items, and the index held 319 of them. The tools here read the index as it is; when the
index grows, run section 2 and section 7 again. To build the index again (this writes to the LaCie; it was not
done for this document):

```
EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw uv run --with pyyaml python scripts/build_index.py \
  /Volumes/exmicroSD/islam-museum-harvest/books /Volumes/LaCie/egypt-museum-raw/index/harvest-register-snapshot.yaml
```

## 2. Source records for the books

One record of class `source` for each **book**, not for each volume. Two steps, like the islam.museum ingest:

```
uv run --with pyyaml python tools/ingest/library_export.py     # reads the LaCie and the microSD, writes
                                                               # $EGYPT_WORK/library/scans.jsonl (about 1 minute)
node tools/ingest/library.ts                                   # writes data/source/library-*.jsonl
```

The first step joins the index, the harvest lists (`scripts/countries/egypt-books.json` and
`egypt-r*-books.json`), the harvest manifest, the
`_meta.json` files of the Internet Archive, the Egyptology manifest of the microSD harvest and the register of
islam.museum's library. It writes one line for each scan. It copies only a fixed list of catalogue fields; an
uploader's e-mail address is never copied. The second step has no access to the harvest: it reads that file and
`data/`.

### Rules

- **Which books.** Every book of the five index categories, and every item of the harvest lists. A book with no
  usable title gets no record.
- **One book, many volumes.** A book of the islam.museum harvest (the four categories other than `egyptology`)
  is one book; its scans are the volumes 1, 2, 3 … in the order of their folders. An item of a harvest list
  takes its title and its volume from the label of the list. Any other Egyptology item takes them from the
  catalogue of the Internet Archive; items with the same title, first author and year are the volumes of one
  book. Another year is another edition and another record.
- **Two scans of one volume.** One is cited: the scan in the index, then the scan with more text. The other is
  kept in `x.alt` and cannot be cited. A later run keeps the choice and the volume labels of the run before
  it, so a citation never moves.
- **Nothing is guessed.** A year is taken from a catalogue date that is one year, or from the list label. An
  author is taken when all volumes name the same first author. A field that islam.museum's register marks as
  unverified is not copied.
- **Licence.** `lic` is the least open class of the volumes. The order of the evidence: the class in the harvest
  list; the licence in the harvest manifest; the basis that the Egyptology harvest recorded; Project Gutenberg.
  A statement of the uploader that restricts reuse always wins. No statement gives `unknown`. `x.basis` holds
  the statement.
- **Id.** `source/<slug>` from the id registry. A book of the islam.museum harvest keeps its harvest name. Any
  other book: family name, main title (nine words at most), year. The registry keeps a minted id for ever.
- **islam.museum already has the book.** Then no second record is made. The id of islam.museum's record is used
  when the match is one to one: the same Internet Archive item, or the register names the record, or the same
  title, author and year. That record is not ours to edit, so its volumes are in
  `derived/library/im-sources.jsonl`. A match that is not one to one is listed in `x.im` only.

### The record

```json
{"id":"source/wilkinson-manners-and-customs-of-the-ancient-egyptians-1878","kind":"book",
 "label":"Manners and customs of the ancient Egyptians.","start":{"y":1878,"p":"year"},
 "facts":[{"k":"author","v":"Wilkinson, John Gardner, Sir, 1797-1875","s":0},{"k":"year","v":1878,"s":0},
          {"k":"publisher","v":"London, J. Murray","s":0},{"k":"language","v":"en","s":0},
          {"k":"volumes","v":3,"s":0},{"k":"pages","v":1696,"s":0}],
 "ext":{"ia":"mannerscustomsof01wilk_0"},"lic":"pd",
 "page":"https://archive.org/details/mannerscustomsof01wilk_0",
 "x":{"ia":["mannerscustomsof01wilk_0","mannerscustomsof02wilk","mannerscustomsof03wilk_0"],
      "vols":[{"v":"1","ia":"mannerscustomsof01wilk_0","f":"egyptology/mannerscustomsof01wilk_0/mannerscustomsof01wilk_0","n":555},
              {"v":"2","ia":"mannerscustomsof02wilk","f":"egyptology/mannerscustomsof02wilk/mannerscustomsof02wilk","n":537},
              {"v":"3","ia":"mannerscustomsof03wilk_0","f":"egyptology/mannerscustomsof03wilk_0/mannerscustomsof03wilk_0","n":554}],
      "indexed":true,"pages":1646,
      "alt":[{"ia":"mannersandcusto20wilkgoog"},{"ia":"mannerscustomso03wilk"},{"ia":"mannerscustomsof01wilk"},{"ia":"mannerscustomsof02wilk_0"}],
      "basis":"Egyptology harvest: public domain in the United States (published 1878, before 1931); author(s) died by 1885, so also public domain where the term is life plus 70 years"},
 "src":[{"id":"source/internet-archive","loc":"mannerscustomsof01wilk_0","url":"https://archive.org/details/mannerscustomsof01wilk_0"}],
 "prov":{"by":"ingest/library","v":1},"imp":3}
```

- `kind`: `book`, `journal` (a title on the list of periodicals in `tools/ingest/lib/library.ts`) or `map` (a
  list label that starts with `[map, …]`).
- `facts`: `author`, `year` (or `years`), `publisher`, `edition`, `language`, `volumes`, `pages` (pages of the
  scans), `catalogue title`. Each one is there only when the material states it.
- `x.vols`: the citable volumes in order. `v` is the label that a marker uses, `ia` the Internet Archive item,
  `pg` the Project Gutenberg number, `f` the folder of the volume in the index, `n` the pages with text.
- `x.indexed`: true when the text of one volume or more is in the index; `x.pages` is the number of pages with
  text. For a Project Gutenberg text `x.pages` counts the pieces of text.
- `src`: `source/internet-archive` or `source/project-gutenberg` (both new in `schema/sources.json`), and
  `source/islam-museum` when the title comes from its register. A record never names itself.
- A label in Arabic script only carries the flag `needs-english-name`.

### Numbers of the run of 23 December 2026

| | |
|---|---|
| Scans read | 1,207 (764 volumes in the index; 423 list items outside the index) |
| Books | 721 |
| Records written | 700 |
| Books that use a record of islam.museum | 9 |
| Books with no usable title (no record) | 12 |
| Volumes that can be cited | 1,138, and 53 other scans of the same volumes |
| Books with text in the index | 393 of 709 |

| Category | Books | pd | egypt-pd | official | read-only | nc | unknown |
|---|---|---|---|---|---|---|---|
| egyptology (index) | 296 | 292 | 1 | | | 3 | |
| harvest lists (items outside the five categories) | 306 | 176 | 98 | 1 | 24 | 7 | |
| tareekh | 46 | | | | | | 46 |
| extra-architecture | 37 | | | | | | 37 |
| geography | 20 | | | | | | 20 |
| travel | 4 | | | | | | 4 |
| **all** | **709** | **468** | **99** | **1** | **24** | **10** | **107** |

By kind: 591 books, 66 journals, 52 maps (all 709; nine of them use the record of islam.museum). The 107 books of the islam.museum harvest
have no licence statement in the harvested material, so their class is `unknown`: they can be cited, and they
are not shown in "In the library". The 12 books without a usable title are four of `geography`
(`hadir-arslan-stoddard`, `hamdani-sifat-1884`, `masalik-al-absar-umari-1924`,
`mujam-al-buldan-sader-shamela23735`) and eight of `tareekh` (seven `…-openiti` texts and `wafi-wafayat`): the
index holds only their book id as a title, and the register has no entry for them.

## 3. Citation markers

Prose is in `content/en/<class>/<slug>.md` and `content/en/pages/*.md`. A marker stands at the end of the
sentence that it supports, before or after the full stop:

| Marker | Meaning |
|---|---|
| `{cite:<source-slug> p.<page>}` | a page of a book of one volume |
| `{cite:<source-slug> v.<volume> p.<page>}` | a page of one volume; `<volume>` is a label from `x.vols` |
| `{cite:<source-slug> v.<volume>}` | one volume as a whole |
| `{cite:<source-slug>}` | the source as a whole |
| `{cite:<source-slug> <locator>}` | a source that is not a book: `{cite:met-open-access 546454}`, `{cite:wikidata Q129234}` |
| `{cite:… "word\|word"}` | a hint at the end of any form: words that the page must show |

The source is the record `source/<source-slug>`. `<page>` is the page number of the index (section 1). A
marker that starts its locator with `p.` or `v.` and has another form is malformed: `p.12-14` is not accepted;
cite the page where the statement starts. Several markers can follow one sentence.

**The sentence of a marker.** The reader of the markers (`tools/cite/markers.ts`, and the same rules in
`tools/cite/citelib.py`) takes the text of the paragraph before the marker, removes the other markers, and cuts
at the last sentence end. A sentence ends at `.`, `!`, `?` or `…` when a space follows and the next letter is
not a small letter. A full stop after one letter (`W. M. F. Petrie`, `c. 1479`) or after a listed abbreviation
(`St.`, `vol.`, `approx.` …) does not end a sentence. A list item, a heading, a quotation line and a table row
start a new sentence. The front matter, fenced code, inline code and HTML comments are not prose: a marker
there is an example and is not read.

**The hash.** The checker stores the first 16 hexadecimal digits of the SHA-256 of the sentence (in NFC, with
single spaces). When the sentence changes, the stored result no longer belongs to it.

The TypeScript reader and the Python reader must give the same sentences and hashes. Both are tested against
the cases in `tests/cite/vectors.json`.

## 4. The citation checker

```
uv run python tools/cite/verify.py                       every prose file under content/
uv run python tools/cite/verify.py content/en/person/hatshepsut.md
uv run python tools/cite/verify.py --verbose <file>      also show the markers that pass
uv run python tools/cite/verify.py --check               write nothing; fail when a stored result is out of date
```

For each marker:

1. No record `source/<slug>` in `data/source/`: **`source-missing`**.
2. The text of the source, or of the named volume, is not in the index: **`unverifiable-by-index`**. This is
   the status of every source that is not a book.
3. The book has more than one volume and the marker names a page without a volume, or names a volume that the
   record does not have, or the page number is larger than the number of pages of the scan, or the marker names
   a page of a text without pages: **`page-missing`**.
4. The checker takes the **terms** of the sentence: every word that starts with a capital letter and is not a
   stop word, and every number of two digits or more. The parts of a name with hyphens count one by one
   (`al-Maqrizi` gives `Maqrizi`). The words of the author of the cited book do not count. The stop list
   (`STOP` in `citelib.py`) holds grammar words and the words that are on most pages of this library (Egypt,
   King, Dynasty, Temple, the names of the months, Roman numerals).
5. It reads the page, then the page after it, then the page before it. A page **shows** a term when it has
   - the same word, without regard to case, diacritics and the marks for ayn and hamza; a word that the printer
     cut at the end of a line is joined again; `1,200` and `1200` are the same number; or
   - a usual other spelling of a name in Latin letters (`Maqrizi` and `Makrizi`, `Muhammad` and `Mohammed`,
     `Qaytbay` and `Kaitbey`: the function `loose`); or
   - another form from `tools/cite/variants.json` (`Thutmose`, `Thothmes`, `Tahutmes`; `Khufu`, `Cheops`). The
     list has 56 names. Every older form in it was on 5 pages or more of the index on the day it was made.
   In Arabic the particles that are written as one word with the next word (wa-, fa-, bi-, li-, ka-, al-) do not
   count, the forms of alif, ya and ta marbuta are one letter, and Eastern digits are read as Western digits.
6. **Enough terms**: half of the terms, rounded up, and at least two when the sentence has two or more. The
   first page that shows enough gives **`verified`** and the `offset` 0, 1 or -1. If no page does:
   **`terms-missing`**, and the tool looks through the volume and says where the terms are.
7. **A hint decides.** With a hint, the page must show every word of the hint, and the terms of the sentence
   are only reported. Use a hint when the sentence has no name and no number, and for a book in another
   language: give the words in the language of the book.
8. **A marker without a page** on a book in the index: the tool reads every page of the volume or of the book.
   The best page must pass the same test. The result names the page (`found`); put it in the marker.

The checker cannot understand a page. It shows that the names and numbers of the sentence stand together on the
cited page, which catches a wrong page, a wrong volume and a wrong book. The writer must still read the page.

### The result file

`<slug>.cites.json` beside the prose file, one result per line, sorted by source, locator and hash. The same
results always give the same bytes. A prose file without markers has no result file.

```json
{"v":1,"cites":[
{"s":"source/ancient-records-of-egypt-1906","loc":"v.2 p.121","hash":"bf002354d8c5fa3f","status":"verified","terms":["Deir","Bahari","Hathor","Atum","Thoth"],"offset":0,"leaf":"https://archive.org/details/ancient-records-of-egypt-vol-2_202012/page/n120"}
]}
```

`s` source id; `loc` the locator of the marker; `hash` the hash of the sentence; `status`; `terms` and `missing`
the terms of the sentence that the page shows and does not show; `hint` and `hint_missing` the same for the
hint; `offset` which page matched; `found` the page that a marker without a page should name; `leaf` the address
of the page that matched in the reader of the Internet Archive (section 1).

Exit code 0: every marker is `verified` or `unverifiable-by-index`. 1: a marker has another status, or
`--check` found a result file out of date. 2: a marker is malformed, or the index is not there.

### The check in CI

`tools/check/cites.ts` exports the check `cites`. It needs no index. For every prose file under `content/` it
reads the markers and the result file and reports:

- a malformed marker;
- a source slug with no record in `data/source/`;
- a marker with no result for its source, locator and sentence hash (the sentence or the marker changed after
  the check, or the checker was not run);
- a result with the status `page-missing`, `terms-missing` or `source-missing`;
- a result that belongs to no marker, and a result file with no prose file.

`tools/check/run.ts` is a shared file. The check runs after these two changes to it:

```ts
import { cites } from './cites.ts';
export const CHECKS: Check[] = [hygiene, encoding, safetyCheck, idsCheck, schemaCheck, sourcesCheck, cites, doclinks];
```

### A citation of the Qur'an

`{cite:quran 12:21}` cites verse 21 of sura 12, and `{cite:quran 28:7-13}` a run of verses. The museum prints no
text of the Qur'an, so the checker has no text to compare. It tests the numbers against the table of the suras
(`schema/quran-suras.json`): a sura or a verse that does not exist is `page-missing`. A verse that exists is
`unverifiable-by-index`, and the message gives the address of the verse in the reader of islam.museum. **Read
the verse there before you cite it.** The page prints "sura 12 (Yusuf), verse 21" with that link (decision D85).
The build makes the same test, so a wrong number cannot reach a page.

## 5. Finding the page to cite

```
uv run python tools/cite/find.py "<words>" [--book <slug>] [--category egyptology] [--limit 20] [--phrase] [--all]
```

All words must be on the page; `--phrase` wants them side by side. The tool searches the five categories of
this museum, or one category, or one book, and shows only volumes that a source record names (`--all` shows the
others too). It prints the title, the slug, the volume and page, a piece of the text, the marker to paste and
the leaf address.

The index keeps two spellings of an Arabic word as two words. So the tool also looks for an Arabic word with
and without the hamza on each alif, and with a last ya with and without its dots: `الاهرام` finds `الأهرام`
and `الإهرام`.

```
$ uv run python tools/cite/find.py "Hatshepsut obelisk Karnak" --limit 3
1. The architecture of ancient Egypt; a historical outline
   bell-the-architecture-of-ancient-egypt-1915  p.21
   …[HATSHEPSUT]'S SHIPS FAÇADE OF THE SHRINE OF ANUBIS ALTAR AT DER-EL-BAHRI OF RAMESES III, [KARNAK] THOTHMES I, [KARNAK] • [KARNAK] . [KARNAK] . TAHARKA…
   {cite:bell-the-architecture-of-ancient-egypt-1915 p.21}  https://archive.org/details/rsarchitectureof00belluoft/page/n20
2. Ancient Records of Egypt
   ancient-records-of-egypt-1906  v.2 p.64
   …THUTMOSE I 3б [KARNAK] OBELISKSa 86. This pair stood before the pylon (IV) of Thutmose I in the great [Karnak] temple; the northern [obelisk]…
   {cite:ancient-records-of-egypt-1906 v.2 p.64}  https://archive.org/details/ancient-records-of-egypt-vol-2_202012/page/n63
3. Ancient Records of Egypt
   ancient-records-of-egypt-1906  v.2 p.169
   …[Hatshepsut]'s standing [obelisk] at [Karnak]; it is there- fore improbable that these [obelisk] reliefs refer to the said [Karnak] pair. eThe [obelisk]-pedestals…
   {cite:ancient-records-of-egypt-1906 v.2 p.169}  https://archive.org/details/ancient-records-of-egypt-vol-2_202012/page/n168
3 pages shown for "Hatshepsut" "obelisk" "Karnak" in 0.6 s
```

**Speed.** The search uses `MATCH` on the FTS5 table, the rank of the index (BM25) and a limit, and it limits
the rows to the volumes in scope, because the rows of one volume follow one another. The first run on a cold
disk took 23 s: it read the first and the last row of 764 volumes, and it keeps them in a file
`$EGYPT_WORK/library/index-spans-<key>.json` (one for each index file). After that, five searches were timed
(three words in the five categories, a phrase in one book, an Arabic phrase, two Arabic words, one word in one
category): 1.2 to 3.6 s each when the Mac had not read those pages for some time, and 0.0 s each when they
were run again. The Mac ran other heavy jobs at that time (load average 25 to 70).

The search finds words, not meanings. The best rank often goes to a table of contents or an index page; look
further down the list, or search inside one book.

## 6. Five worked examples

The sentences are in a scratch file outside git (`$EGYPT_WORK/library/examples/worked.md`); they are examples
and not prose of the museum. Each sentence was written from the text of the cited page. The output below is the
real output of `uv run python tools/cite/verify.py --verbose` on that file.

### 6.1 Breasted, *Ancient Records of Egypt*: a volume and a page

> At Deir el-Bahari the coronation scenes show the queen led by Hathor into the presence of Atum, with Thoth
> standing before them. `{cite:ancient-records-of-egypt-1906 v.2 p.121}`

```
worked.md:3  verified  {cite:ancient-records-of-egypt-1906 v.2 p.121}  5 of 5 terms on page 121
    terms: Deir, Bahari, Hathor, Atum, Thoth
    leaf: https://archive.org/details/ancient-records-of-egypt-vol-2_202012/page/n120
```

The page writes "Der el-Bahri" in the text and "Deir-el-Bahari" in a note. The record has the licence class
`nc`: the book is of 1906, but the uploader of these scans states the licence CC BY-NC-ND, and a statement that
restricts reuse wins. The book can be cited; it is not shown in "In the library".

### 6.2 Petrie, *A History of Egypt*: other spellings, and the page beside

> Petrie writes that the greater obelisk of Hatshepsut at Karnak was set up at the Sed festival of her
> sixteenth year. `{cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.110}` On its sides
> Hatshepsut and Thutmose III make offerings to Amun.
> `{cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.109}`

```
worked.md:5  verified  {cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.110}  3 of 3 terms on page 110
    terms: Hatshepsut, Karnak, Sed
    leaf: https://archive.org/details/in.gov.ignca.34577/page/n109
worked.md:5  verified  {cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.109}  3 of 3 terms on page 110
    terms: Hatshepsut, Thutmose, Amun
    leaf: https://archive.org/details/in.gov.ignca.34577/page/n109
```

"Petrie" is the author and does not count. Petrie writes "Tahutmes" and "Amen"; the list of forms joins them
with "Thutmose" and "Amun". The second marker names page 109, one page too early: the checker finds the terms
on the next page and stores `"offset":1`. A wrong page far away fails, and the tool says where the terms are:

```
failures.md:1  terms-missing  {cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.300}  page 300 shows 0 of 3 terms; 2 are needed. The terms are on p.110: is that the page?
failures.md:3  page-missing  {cite:petrie-history-of-egypt-during-the-17th-and-18th-dynasties-1899 p.2100}  the book has 438 pages in the index; there is no page 2100
```

### 6.3 *Manners and Customs*: Wilkinson with a hint, Lane not in the index

Lane's *Manners and Customs of the Modern Egyptians* is in the harvest list (items `b29287145_0001` and
`b29287145_0002`), but it has no OCR, so it is not in the index. Wilkinson's *Manners and Customs of the Ancient
Egyptians* (1878, three volumes) is.

> Wilkinson divides the boat-builders into two classes: one a part of the carpenters, the other of the
> basket-makers. `{cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227 "boat-builders|carpenters|basket-makers"}`
>
> Lane's book on the modern Egyptians is in the harvest list, but its text is not in the index yet.
> `{cite:lane-manners-and-customs-of-the-modern-egyptians-1836 v.1 p.75}`

```
worked.md:7  verified  {cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227 "boat-builders|carpenters|basket-makers"}  the hint is on page 227
    hint: boat-builders, carpenters, basket-makers
    leaf: https://archive.org/details/mannerscustomsof02wilk/page/n226
worked.md:9  unverifiable-by-index  {cite:lane-manners-and-customs-of-the-modern-egyptians-1836 v.1 p.75}  the full text of this source is not in the index
    leaf: https://archive.org/details/b29287145_0001/page/n74
```

The sentence about Wilkinson has no name and no number other than the author. Without the hint, and without
the volume, the checker says:

```
failures.md:5  terms-missing  {cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227}  the sentence has no name and no number to look for: add a hint, for example {cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227 "word|word"}
failures.md:7  page-missing  {cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 p.227 "boat-builders"}  the book has 3 volumes (1, 2, 3): name the volume, v.<volume>
```

### 6.4 Al-Maqrizi, *al-Khitat*: an Arabic book and a hint in Arabic

> Al-Maqrizi passes on a report that more than forty study circles met in the mosque of Amr ibn al-As before
> the plague of the year 749. `{cite:khitat-maqrizi v.1 p.1961 "جامع عمرو بن العاص|حلقة|الوباء"}`

```
worked.md:11  verified  {cite:khitat-maqrizi v.1 p.1961 "جامع عمرو بن العاص|حلقة|الوباء"}  the hint is on page 1961; 0 of 3 terms of the sentence
    missing: Maqrizi, Amr, 749
    hint: جامع عمرو بن العاص, حلقة, الوباء
    leaf: https://archive.org/details/20221202_20221202_0332/page/n1960
```

The English names are not on an Arabic page, and the page writes the year in words, so the hint carries the
check. `source/khitat-maqrizi` is a record of islam.museum that this museum uses again; its volumes are in
`derived/library/im-sources.jsonl`. The page was found with
`find.py "جامع عمرو" --phrase`.

### 6.5 Champollion in French, a text without pages; the *Description de l'Égypte*

The volumes of the *Description de l'Égypte* (Panckoucke edition) are in the harvest list and not in the index.
The French example is therefore Champollion's *Lettres écrites d'Égypte et de Nubie*, a Project Gutenberg text.

> At Luxor Champollion saw two obelisks of nearly 80 feet, each of one block of pink granite.
> `{cite:champollion-lettres-ecrites-degypte-et-de-nubie-en-1828-et}`
>
> This volume of the *Description de l'Égypte* is in the harvest list; its text is not in the index.
> `{cite:description-de-legypte-panckoucke-1821 p.40}`

```
worked.md:13  verified  {cite:champollion-lettres-ecrites-degypte-et-de-nubie-en-1828-et}  2 of 2 terms on the text
    terms: Luxor, 80
    leaf: https://www.gutenberg.org/ebooks/10764
worked.md:15  unverifiable-by-index  {cite:description-de-legypte-panckoucke-1821 p.40}  the full text of this source is not in the index
    leaf: https://archive.org/details/bub_gb_DI_iYdgS0fIC/page/n39
```

Champollion writes "Louqsor"; the list of forms joins it with "Luxor". The two remaining statuses:

```
failures.md:9  source-missing  {cite:a-book-that-is-not-there p.5}  there is no record source/a-book-that-is-not-there in data/source/
```

and `{cite:wikidata Q129234}` gives `unverifiable-by-index` without a message. The whole run:

```
worked.md:    8 markers: 6 verified, 2 unverifiable-by-index                                              (exit code 0)
failures.md:  6 markers: 0 verified, 1 unverifiable-by-index, 2 page-missing, 2 terms-missing, 1 source-missing   (exit code 1)
```

## 7. "In the library"

`tools/ingest/library-matches.py` finds, for a record, the pages of the open books that name it, and writes
`derived/library/<class>-<nn>.jsonl` (sorted by id, 6 MB a file at most), one line per record with a match:

```json
{"id":"person/hatshepsut","hits":[{"s":"source/edwards-pharaohs-fellahs-and-explorers-1892","v":1,"p":17,"n":55},{"s":"source/newberry-scarabs","n":11}]}
```

`s` is the source record of the book; `v` the volume label (a number when the label is a number, else the text
of the label); `p` the page of the index; `n` the number of pages of that book that name the record. A text
without pages has no `v` and no `p`. The file holds no text of a book. The generator builds the link from the
source record: the item of volume `v` in `x.vols`, then `/page/n<p-1>`.

### Rules

- **Scope.** Every record with `imp` 1 or 2, and every record of the classes `monument`, `state`, `deity`,
  `event` (the option `--classes`). Class `source` is left out. When place records come, a place with `imp` 1
  or 2 is in scope without any change; `--classes monument,state,deity,event,place` takes all places.
- **Names.** The English label, every name of type `variant`, and the Arabic name. Only names in Latin or
  Arabic letters. Two spellings that the index reads as the same words count once.
- **Exact phrase.** The name is one FTS5 phrase: the words of the name side by side, without regard to case and
  Latin diacritics. An Arabic name can only match Arabic text.
- **Too short.** A name of one word with fewer than 5 letters is not used.
- **Too common.** A name on more than 3,000 pages of the open books is not used.
- **Which books.** Only books with the licence class `pd` or `egypt-pd` and with text in the index: 288 books
  (346 volumes, 98,575 pages) on the day of the run.
- **Which hits.** One hit per book: the best page of the book. The books with the best pages come first, 8 at
  most. Of two scans or editions of one work (the same first author and the same first four words of the
  title) only the better one is kept. "Best" is the rank of the index (BM25) without its weight for rare words,
  so that two spellings of one name can be compared: it says how often the name is on the page for the length
  of the page.

### The thresholds were tested

- **5 letters.** The records in scope have 459 names of one word with 3 or 4 Latin letters. 101 of the 352
  names with 4 letters match a page, and the ones with the most pages are mostly common words or codes: `land`
  12,563 pages (a variant of a work), `bull` 2,414 (a king), `hear` 1,639 and `heat` 1,176 (airport codes),
  `mark` 1,835, `hero` 1,438, `salt` 1,105, `user` 688. The rule also removes good names: `isis` (5,032 pages),
  `amen`, `amon`, `amun`, `seti`, `apis`, `maat`, `unas`, `teti`. A record with such a label is found only by a
  longer variant ("Amon Ra", "Ammon").
- **3,000 pages** is 3 % of the pages of the open books. In a sample of 1,500 names, 3 were above it
  (`rameses` 4,156, `cairo` 3,854, `capital` 3,581) and 6 above 1,000. Known names above the limit: `thebes`
  12,856, `nile` 11,676, `osiris` 8,345, `horus` 6,516, `memphis` 6,336, `herodotus` 5,727, `karnak` 4,099,
  `thothmes` 3,098, `alexandria` 3,026. Just below it: `british museum` 2,963, `ptolemy` 2,457, `menes` 2,205,
  `hathor` 2,008. The limit removes junk such as `capital` (a variant of an airport) and `cairo` for the
  airport of Cairo; it also removes the main name of Thebes, Osiris, Horus and Karnak. Those records need a
  rule of their own (section 9).

### Coverage and speed (run of 23 December 2026)

| Class | Records in scope | With a match | No usable name |
|---|---|---|---|
| deity | 85 | 48 | 17 |
| event | 534 | 34 | 0 |
| group | 86 | 12 | 0 |
| holder | 29 | 8 | 0 |
| monument | 1,987 | 262 | 258 |
| object | 33 | 19 | 0 |
| period | 30 | 13 | 0 |
| person | 3,272 | 539 | 24 |
| reach | 11 | 2 | 1 |
| state | 82 | 35 | 0 |
| topic | 130 | 51 | 0 |
| work | 66 | 33 | 0 |
| **all** | **6,345** | **1,056** | **300** |

413 records have the full 8 hits; 245 have one. The hits name 270 of the 288 open books. "No usable name"
means that every name of the record is too short or too common (most are tombs such as `KV17` and `TT98`).
Coverage is low for a plain reason: the open books in the index are 288, nearly all in English and printed
before 1931, and most records in scope are people and buildings of later times.

The first run made 17,260 searches in 714 s: **8.9 records a second** (24 searches a second) on a cold disk
with other heavy jobs on the Mac. Every search is kept in `$EGYPT_WORK/library/search-cache.jsonl`, so the run
can stop and start again, and a second run needs no search: 6,345 records in 0.7 s. The file is thrown away
only when the index or the set of open books changes. A change of the rules needs no new search. Two runs
give the same bytes. `derived/library/matches-report.json` holds the rules, the size of the index and the
coverage of the last run.

```
uv run python tools/ingest/library-matches.py                      # all records in scope
uv run python tools/ingest/library-matches.py --explain deity/amun # the names and the hits of one record
```

## 8. OCR of the books on the LaCie

This is an investigation of 23 December 2026. No long OCR run was started, and nothing was written to the
LaCie or to the index.

### What is there

`/Volumes/LaCie/egypt-museum-raw/books-public-domain/archive-org/` holds one folder for each Internet Archive
item of the harvest lists. At 22:50 it had 382 folders (the lists name 424 items; 42 were not downloaded yet),
734 PDF files, 63.3 GB, 301,799 pages (counted with `pymupdf` in 601 s). The download was still running: one
folder (`McGillLibrary-isl_al-manar_islam-AP-M266_v27-23699`) had no PDF yet.

Three pages of each PDF were read to see if it has a text layer (40 characters or more on a page, the rule of
the OCR script):

| Language (from the list) | PDFs with a text layer | Pages | PDFs without | Pages |
|---|---|---|---|---|
| Arabic | 108 | 12,662 | 287 | 173,546 |
| English | 78 | 23,659 | 60 | 12,937 |
| French | 170 | 73,026 | 10 | 4,183 |
| German | 20 | 1,702 | 1 | 84 |
| **all** | **376** | **111,049** | **358** | **190,750** |

16 of the PDFs with a text layer are files that the Internet Archive made itself (`…_text.pdf`, 7,171 pages);
they stand beside the scan of the same book.

**Already in the index.** One folder: `McGillLibrary-hssl_egypt25000_G8304A631930T3-reproduction-19922` (a map
sheet). 22 more folders have OCR output on the microSD (`books/egyptology/<identifier>/`) that the index does
not hold yet: `ASAE-26-1-1926`, `MIE_8`, `descriptiondeleg00mail`, `platesarchaeolog02egypuoft` and 18 volumes
of the *Annales du Service* (`annalesduservice02egypuoft` … `annalesduservice22egypuoft`). No other folder is in
the index under another identifier: no source record holds a LaCie scan and an indexed scan of the same book,
and a comparison of the list labels with the 1,096 titles of the index found no second copy. The nearest case
is another edition of a work: the four volumes of de Slane's English translation of Ibn Khallikan
(`india.history.resource.41157`, `…41158`, `…53344`, `…53346`); the index has the Arabic text
(`tareekh/wafayat-ayan`).

### The books for the history of towns and villages

| Book | Folder | State | PDFs | Pages | Size | Text layer |
|---|---|---|---|---|---|---|
| Ramzi, *al-Qamus al-Jughrafi* (5 parts, 1994 reprint) | `RMZ1994AR-5` | in the list, **not downloaded** | | | | |
| Ali Mubarak, *al-Khitat al-Tawfiqiyya*, vol. 4 (Bulaq 1305 AH) | `AAlexandrina-133789` | on the LaCie | 1 and its `_text.pdf` | 140 | 35 MB | scan: no; `_text.pdf`: not usable |
| Ali Mubarak, *al-Khitat al-Tawfiqiyya al-jadida* | `AAlexandrina-418878` | on the LaCie | 1 and its `_text.pdf` | 568 | 49 MB | scan: no; `_text.pdf`: not usable |
| Ali Mubarak, *al-Khitat al-Tawfiqiyya al-jadida* | `AAskZad-1239702` | on the LaCie | 1 | 570 | 85 MB | no |
| Ali Mubarak, seven more items (`20221109_20221109_2123`, `AAlexandrina-058690`, `-091933`, `-164344`, `-187872`, `-187873`, `-187967`) | | in the list, **not downloaded** | | | | |
| Ibn al-Ji'an, *al-Tuhfa al-Saniyya* (1898) | `KitabAlTohfaAlSaneyyaBeAsmaaAlBeladAlMesreya` | in the list, **not downloaded** | | | | |
| Census of 1882 | `158627-1882` | in the list, **not downloaded** | | | | |
| Census of 1897 | `AAlexandrina-199761` | in the list, **not downloaded** | | | | |
| Census of 1907 | `teadad-sokan-al-qotr-al-misri` | in the list, **not downloaded** | | | | |
| Census of 1917, vol. 2 (Cairo 1920-21) | `census-of-egypt-1917-vol2` | on the LaCie | 4 (the volume and 3 inserts) and a `_text.pdf` | 459 | 540 MB | scans: no; `vol2-merged_text.pdf` (454 pages): yes |
| Amélineau, *La géographie de l'Égypte à l'époque copte* | | **not in the harvest lists** | | | | |
| Maspero and Wiet, *Matériaux pour servir à la géographie de l'Égypte* | | **not in the harvest lists** | | | | |
| Wiet, *Matériaux pour un Corpus inscriptionum arabicarum*, Égypte, t. 2 (MIFAO 52, 1930) | `MIFAO52_201706` | on the LaCie | 1 | 155 | 59 MB | yes |
| Baedeker, *Egypt and the Sudan* (1914) | `egyptsdnhand00karl` | on the LaCie | 1 | 754 | 41 MB | yes |
| Murray, *A Handbook for Travellers in Lower and Upper Egypt* (1880) | `ahandbookfortra00murrgoog` | on the LaCie | 1 | 338 | 17 MB | no |
| Lyons, *The Cadastral Survey of Egypt 1892-1907* (1908) | `ldpd_10923847_000` | on the LaCie | 1 | 533 | 23 MB | yes |
| Ibn Duqmaq, *al-Intisar* | `20250720_20250720_0029` | on the LaCie (`read-only`) | 1 and its `_text.pdf` | 280 | 64 MB | scan: no |
| Ibn Duqmaq, *al-Intisar*, part 4 (Bulaq 1893) | `AlIntisarLeWasitatAkdAlAmsar04` | in the list, **not downloaded** | | | | |
| al-Suyuti, *Husn al-muhadara* | `BBib-Alex-04871`; `hosn_mohadara` | on the LaCie (`read-only`) | 1 and its `_text.pdf`; 3 and their `_text.pdf` | 632; 1,280 | 38 MB; 61 MB | scans: no |
| Amin Sami, *Taqwim al-Nil* and its supplement | `AAlexandrina-139609`, `-139610`, `-139611`, `-149842`, `-149887`, `-153209`, `-155585`, `20260726_20260726_1412`, `20241005_20241005_1030` | on the LaCie | 9 | 4,610 | 385 MB | no |
| *Description de l'Égypte*, Panckoucke edition | 29 folders (`bub_gb_…`, `descriptiondelg02pancgoog`) | on the LaCie | 29 | 16,345 | 0.66 GB | 28 of 29 |
| Le Mascrier, *Description de l'Égypte* (1735) | `descriptiondeleg00mail` | on the LaCie; OCR on the microSD | 1 | 632 | 37 MB | yes |
| Survey of Egypt map sheets | 52 folders (`McGillLibrary-hssl_egypt25000_…`, `WCWdb_…`) | on the LaCie | 52 | 80 | 0.35 GB | 25 of 52 |
| *Bulletin de la Société khédiviale de géographie* | 10 items (`BSKG-…`, `BSKGC-1.5`) | in the list, **not downloaded** | | | | |

So the three books that matter most for villages (Ramzi, the *Tuhfa*, and most of Ali Mubarak) and three of
the four censuses are not on the disk yet, and two titles are not in the lists. What can be read today, in the
order of its value for towns and villages:

1. Ali Mubarak: `AAlexandrina-418878` (568 pages), `AAskZad-1239702` (570), `AAlexandrina-133789` (140). All
   need Vision.
2. The census of 1917, vol. 2: `vol2-merged_text.pdf` (454 pages) has a text layer that can be read (two pages
   were looked at: a French index and an English table); no OCR is needed.
3. Baedeker 1914 (754 pages, text layer) and Murray 1880 (338 pages, Vision with English).
4. Lyons, *Cadastral Survey* (533 pages, text layer).
5. The *Description de l'Égypte* (16,345 pages; 28 of 29 volumes have a text layer).
6. Amin Sami, *Taqwim al-Nil* (4,610 pages, Vision), Ibn Duqmaq and al-Suyuti (licence class `read-only`).

### What the OCR script does

`/Users/ahmedabdelaal/islam-museum/scripts/harvest/library/ocr_book.py` (not changed) reads **one PDF**, not a
folder: `ocr_book.py <pdf> [--out DIR] [--force-ocr] [--no-png]`. A page with 40 characters or more of text in
the PDF is copied; any other page is drawn at 200 dpi and read by Apple Vision. It writes `pages.json`,
`book.txt`, `meta.json` and the page images in `pages-png/`. It keeps its state every 25 pages, so a stopped
run goes on. Four findings:

- **The language is fixed to Arabic** (`language_preference=["ar-SA"]`). Vision still reads Latin letters, but
  it loses accents. Three pages of a French scan (`descriptiondelg02pancgoog`) gave 31, 23 and 52 letters with
  an accent, against 45, 29 and 64 with `fr-FR,en-US` ("caracteres generiques different" against "caractères
  génériques diffèrent"). The copy of the script that the running OCR workers use,
  `/Users/ahmedabdelaal/islam-museum-egyptology/scripts/harvest/library/ocr_book.py`, differs only in one
  option: `--lang fr-FR,en-US`. Use that copy for a French, English or German scan.
- **The `_text.pdf` of an Arabic book is not usable.** On two pages of Ali Mubarak (`AAlexandrina-133789`) the
  text layer of the `_text.pdf` and the Vision text of the scan had 4 and 5 words in common of about 450: the
  layer is not Arabic that can be read. Give the script the scan and leave the `_text.pdf` out.
- **An old Arabic print with a text layer needs `--force-ocr`.** On a page of Shuqayr's *Tarikh Sina* (1916,
  `32882019394215-tarikhsinaalqad`) the layer shared 95 of 203 words with Vision and had broken words. A
  modern typeset PDF (`20210605_20210605_1353`) was good: 172 of 192.
- **The page images are large.** 32 pages gave 61 MB. Use `--no-png` when the images are not wanted.

### Timing of one small book, end to end

*al-Musawwar* no. 176 of 1928 (`24-1928-176.compressed`: 32 pages, 4.6 MB, no text layer), with the output in
`/Volumes/egypt-build/out/library/ocr-test/`. The Mac ran other OCR workers (load average 71).

| Step | Time |
|---|---|
| `ocr_book.py`, 32 pages by Vision (68,798 characters) | 35.0 s, 1.1 s a page |
| `ocr_book.py` on a PDF with a text layer (`ASAE-25-3-1925`, 52 pages) | 1.5 s |
| `build_index.py` into a test index (2 volumes, 84 pages) | 2.4 s |
| `library_export.py` with the test index: the three test books are joined to their list items | 20 s |
| `find.py` on the test index | 0.0 s |

At 1.1 s a page the 190,750 pages without a text layer are about 58 hours for one worker, or about 15 hours
for four. This is a calculation from one small book, not a measurement.

### The commands

One folder (every PDF of it, without the `_text.pdf` files). The output must have the layout
`<books dir>/egyptology/<identifier>/<name of the PDF without .pdf>/`: the index builder reads the category and
the book from the path, and `library_export.py` joins a book to its list item when the book id is the
identifier. Then no code changes when the books come.

```
ID=AAlexandrina-418878
SRC=/Volumes/LaCie/egypt-museum-raw/books-public-domain/archive-org/$ID
BOOKS=/Volumes/egypt-build/out/library/ocr/books          # or the books folder of the harvest
for pdf in "$SRC"/*.pdf; do
  case "$pdf" in *_text.pdf) continue;; esac
  uv run --quiet --with pymupdf --with ocrmac python \
    /Users/ahmedabdelaal/islam-museum/scripts/harvest/library/ocr_book.py "$pdf" \
    --out "$BOOKS/egyptology/$ID/$(basename "$pdf" .pdf)" --force-ocr --no-png
done
```

Leave `--force-ocr` out for a book in Latin letters that has a text layer. For a scan in Latin letters use the
other copy of the script and add `--lang fr-FR,en-US` (or `en-US`, or `de-DE,en-US`). This loop was run on
`Al-Ahram-1876-Egypt-Arabic` (4 pages, 20 s with the start of `uv`).

**The runner.** `tools/library/ocr-queue.py` does the loop for many books, and it can be stopped and started
again. It takes source slugs (it reads the identifiers from `x.ia` of the record), identifiers, or `@file` with
one of them on a line. It always uses the copy of the OCR script that takes `--lang`, with `--no-png`.

```
export EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw EGYPT_WORK=/Volumes/egypt-build/out
Q="uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py"
$Q --lang en-US --workers 2 butler-the-arab-conquest-of-egypt-1902 cromer-modern-egypt-1908
$Q --lang fr-FR,en-US --workers 2 @french.txt          # a list of slugs or identifiers
$Q --lang ar-SA --force-ocr AAlexandrina-418878       # an Arabic scan: never its text layer
$Q --status @english.txt                              # runs nothing: one line for each PDF, and the totals
$Q --sample cu31924028717324                          # runs nothing: three pages from the middle of each PDF
```

- It leaves out every `…_text.pdf`, and `<name>_bw.pdf` when `<name>.pdf` is in the same folder: that is the
  black-and-white copy of the same scan (the same number of pages in the nine folders of English books that
  had one on 24 December 2026), and a second copy in the index would give every hit twice. `--with-bw` reads
  it too.
- A PDF whose output is complete is skipped: `meta.json` is there, no `pages.partial.json` is there, and the
  page count of `pages.json` equals the page count of the PDF. With `--force-ocr` an output is complete only
  when every page was read by Vision, so a text-layer reading is read again.
- A stopped PDF goes on from the state that the OCR script keeps every 25 pages. When the options of the
  stopped run were different (`queue.json` in the output folder), it starts from the first page.
- `--workers` is 1 or 2. A lock file in the output folder keeps two runners from reading the same PDF.
- The log is `$EGYPT_WORK/library/ocr/ocr-queue.log`: one JSON line for each PDF (time, identifier, PDF,
  state `done`, `complete`, `failed`, `busy` or `left-out`, pages, pages from the layer, pages by Vision,
  characters, seconds, the options). The output of the OCR script is in `ocr.log` in the output folder.
- Do not run the index builder while the runner works: the OCR script writes `pages.json` in one step at the
  end of a PDF, and the builder would read half a file.

`--sample` also prints the share of the words that the word list of macOS (`/usr/share/dict/words`) knows. It
is a help for English only, and it does not see a broken name: read the pages.

Add the result to the index. The builder adds or replaces the volumes that it finds in the books folder and
leaves all other volumes as they are. Without a third argument it writes to `$EGYPT_RAW/index/books.sqlite`,
the index on the LaCie; the test used a third argument.

```
EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw uv run --with pyyaml python scripts/build_index.py \
  /Volumes/egypt-build/out/library/ocr/books /Volumes/LaCie/egypt-museum-raw/index/harvest-register-snapshot.yaml
```

Then make the source records and the matches again:

```
uv run --with pyyaml python tools/ingest/library_export.py
node tools/ingest/library.ts
uv run python tools/ingest/library-matches.py
```

## 9. Limits, and what comes next

- **The printed page number is not known.** A marker and a hit carry the scan leaf. A note on the site should
  say "page 121 of the scan" or show only the link.
- **Short and common names** (section 7). The next step is a field on the record that names the forms to
  search, or a second pass that reads the page and wants the capital letter.
- **The checker compares words.** It does not know that "her sixteenth year" and "year 16" are the same. A
  number written in words is not found; give a hint.
- **Items with several files** have no leaf address, and a harvest-list item with several PDF files gives one
  citable volume today. When such items get OCR, `groupScans` needs the folder as the key of a scan for them
  too, as it already does for the islam.museum harvest.
- **Licence of the islam.museum harvest.** 107 books have the class `unknown`. A licence statement in the
  manifest of that harvest would open the Arabic chronicles for "In the library".
- **`tools/ingest/lib/licence.ts`** maps "Not in copyright" to `read-only`, because the words "in copyright"
  are in it. The library ingest guards against this itself; the shared function should be corrected.
