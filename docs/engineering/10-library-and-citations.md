# 10 · The library and the citations

Written 23 December 2026. It describes the tools that connect the museum to its books: the source records of the
books, the citation checker, the search helper, the check that runs in CI, and the data for the section "In the
library" of a record page. The rules come from `04-architecture.md`, section 4f. Every number and every output
in this document came from a command. The counts of the index, of the source records and of the readings are those of
24 December 2026, after the last build; where an older number stands, its day is named. Section 10 describes the
documents on modern Egypt: reports, diplomatic papers, resolutions, laws and debates.

| Part | Tool | Runs | Writes |
|---|---|---|---|
| Source records of the books | `tools/ingest/library_export.py`, then `tools/ingest/library.ts` | on the Mac | `data/source/library-*.jsonl`, `derived/library/im-sources.jsonl` |
| Citation checker | `tools/cite/verify.py` | on the Mac | `content/…/<slug>.cites.json` |
| Search helper | `tools/cite/find.py` | on the Mac | nothing |
| Finder of facts left out: killing, slavery, plunder, persecution (D335) | `tools/cite/hard-facts.py` | on the Mac | nothing |
| Check `cites` | `tools/check/cites.ts` | in CI | nothing |
| "In the library" | `tools/ingest/library-matches.py` | on the Mac | `derived/library/<class>-<nn>.jsonl` |

The Python tools use only the standard library. Run them with `uv run python <tool>`; plain `python3` works too.

## 1. The index

The full text of the books is in one SQLite file, `/Volumes/LaCie/egypt-museum-raw/index/books.sqlite` (6.1 GB),
built by `scripts/build_index.py`. Set `EGYPT_INDEX` to use another file, or `EGYPT_RAW` to move the whole
harvest folder. Every tool opens the file read-only.

- `books(book_id, category, title, author, ocr_engine)`: 1,294 books in 61 categories. Six categories are the
  library of this museum: `egyptology`, `tareekh`, `geography`, `travel`, `extra-architecture` and `egypt-modern`
  (section 10), together 710 books. The other categories are the library of islam.museum.
- `volumes(vol_id, book_id, folder, source_pdf, pages, stamp)`: 2,176 volumes. `folder` is the stable name of a
  volume. `vol_id` is not stable: the builder gives a new one when it reads a volume again.
- `pages(rowid, vol_id, page, text)`: 1,211,508 pages. `pages_fts` is the FTS5 table over `text`
  (`unicode61 remove_diacritics 2`: lower case, no Latin diacritics).

These counts are from 24 December 2026, 18:46 UTC. Before the readings of 24 December the index had 1,096 books, 1,989 volumes and
1,184,330 pages.

### What `page` means

**`page` is the scan leaf, counted from 1. It is not the printed page number.** (A document of the category
`egypt-modern` can follow another rule: section 10.) The OCR script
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

- **An item with several PDF files needs the name of the file in the address.** The address `page/n<k>` alone
  opens the first file of the item. The address `https://archive.org/details/<identifier>/<file>/page/n<k>` opens
  the file that it names: `<file>` is the name of the PDF without `.pdf`, percent-encoded. This was checked in a
  browser on part 2 of Ramzi's dictionary (`RMZ1994AR-5`, five files): `n99` opens page 100 of the scan. The
  volume of the source record keeps the name in `x.vols[].file`, and `leaf_address` (`tools/cite/citelib.py`) and
  `scanAddress` (`site/lib/scan.ts`) make the address. Where a record does not know the name of the file, the
  tools give the address of the item only: the six volumes of al-Jabarti are six files of the item
  `pdfarabic_106`, and their files have other names in the harvest.
- **A Project Gutenberg text has no pages.** The index holds 68 such texts in pieces of 3,000 characters. A
  marker for such a text has no page (section 4).

### The index is behind the OCR

Two groups of readings are not in the index:

- **The other harvest disk.** `/Volumes/exmicroSD/islam-museum-harvest/books/egyptology/` held readings of 2,107
  Egyptology items on 24 December 2026, and 1,782 of them were not in the index. Other workers were still adding to
  them, so they were left for a build of their own.
- **The books of the harvest lists on the LaCie.** 381 of the 428 folders with a PDF have no text in the index
  (section 8 says which books came first).

When the index grows, run section 2 and section 7 again. Section 8 has the commands of a build. A build never reads a
folder in which an OCR worker writes.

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
  usable title gets no record. The documents on modern Egypt have rules of their own (section 10).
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
- **islam.museum already has the book.** Then a new book gets no second record. The id of islam.museum's record is used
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

### Numbers of the run of 24 December 2026

| | |
|---|---|
| Scans read | 1,216, and 152 documents on modern Egypt |
| Books | 725 |
| Records written | 854: 702 books and 152 documents |
| Books that use a record of islam.museum | 11 |
| Books with no usable title (no record) | 12 |
| Volumes that can be cited | 1,298, and 53 other scans of the same volumes |
| Books and documents with text in the index | 586 of 864 |

| Category | All | pd | egypt-pd | official | read-only | nc | cc0, cc-by, ogl | unknown |
|---|---|---|---|---|---|---|---|---|
| egyptology (index) | 338 | 331 | 2 | | | 5 | | |
| harvest lists (items outside the index) | 268 | 138 | 97 | 1 | 24 | 8 | | |
| egypt-modern (section 10) | 152 | 84 | | 15 | 3 | | 32 | 18 |
| tareekh | 46 | | | | | | | 46 |
| extra-architecture | 36 | | | | | | | 36 |
| geography | 20 | | | | | | | 20 |
| travel | 4 | | | | | | | 4 |
| **all** | **864** | **553** | **99** | **16** | **27** | **13** | **32** | **124** |

By kind: 596 books, 143 documents, 66 journals, 52 maps, 6 theses and an article. The 106 books of the islam.museum harvest
have no licence statement in the harvested material, so their class is `unknown`: they can be cited, and they
are not shown in "In the library". The 12 books without a usable title are four of `geography`
(`hadir-arslan-stoddard`, `hamdani-sifat-1884`, `masalik-al-absar-umari-1924`,
`mujam-al-buldan-sader-shamela23735`) and eight of `tareekh` (seven `…-openiti` texts and `wafi-wafayat`): the
index holds only their book id as a title, and the register has no entry for them.

**When islam.museum gets a book that this museum has already.** A new book takes the record of islam.museum. A book that has a
record here keeps it, because texts cite it: the other record is then named in `x.im`. On 24 December 2026 twelve books have
both, among them al-Sakhawi, *al-Daw al-lami*; al-Suyuti, *Tarikh al-khulafa*; al-Maqqari, *Nafh al-tib*; and al-Bakri. To
join such a pair, change the markers of the texts first.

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
   the status of every source that is neither a book nor a document of section 10.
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

All words must be on the page; `--phrase` wants them side by side. The tool searches the six categories of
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

### 6.3 *Manners and Customs*: Wilkinson with a hint, and Lane

Two books have nearly the same title: Lane's *Manners and Customs of the Modern Egyptians* (1836, two volumes) and
Wilkinson's *Manners and Customs of the Ancient Egyptians* (1878, three volumes). Both are in the index.

> Wilkinson divides the boat-builders into two classes: one a part of the carpenters, the other of the
> basket-makers. `{cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227 "boat-builders|carpenters|basket-makers"}`
>
> Lane says that Cairo had above a thousand coffee-shops.
> `{cite:lane-manners-and-customs-of-the-modern-egyptians-1836 v.2 p.50 "above a thousand|beverage sold"}`

```
worked.md:2  verified  {cite:wilkinson-manners-and-customs-of-the-ancient-egyptians-1878 v.2 p.227 "boat-builders|carpenters|basket-makers"}  the hint is on page 227
    hint: boat-builders, carpenters, basket-makers
    leaf: https://archive.org/details/mannerscustomsof02wilk/page/n226
worked.md:5  verified  {cite:lane-manners-and-customs-of-the-modern-egyptians-1836 v.2 p.50 "above a thousand|beverage sold"}  the hint is on page 50; 1 of 1 terms of the sentence
    terms: Cairo
    hint: above a thousand, beverage sold
    leaf: https://archive.org/details/b29287145_0002/page/n49
```

A hint must stand on the page as the index writes it. Take words from the middle of a line: a word that is cut at the end
of a line (`coffee-` / `shop`) or that stands beside a note mark can be written in another way when a better reading comes.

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
- **An object needs a name of its own.** "Funerary Cone" and "String of beads" are on many pages and say nothing about
  one object. An object is searched only when Wikipedia has an article on it (`ext.enwiki` or `ext.arwiki`).
- **Films, series and songs are not searched.** Their titles are common words ("Destiny", "The Land"), and the library
  has no books on them. 18 more records are named with the reason in `schema/library-books.json`, `not_searched`.
- **Exact phrase.** The name is one FTS5 phrase: the words of the name side by side, without regard to case and
  Latin diacritics. An Arabic name can only match Arabic text.
- **A name must point to one record.** Fourteen places are called al-Rawda, and a page that says "al-Rawda" means none of
  them for certain. A name that several records of one class carry is not used (class `Carriers`). There are three cases
  in which it is:
  - **One place with two records.** A town and the district (markaz) around it, or two records less than 4 km apart. The name
    is the town's; the district has no list by it.
  - **One of them is by far the best known.** When only one of the carriers has `imp` 1, a book means that one. The others
    get no list by the name.
  - **The page says which place it means.** The name counts for a village when its district or its governorate stands within
    40 words of it on the page, and no other place of the name lies in that district or governorate.
- **No common word.** `schema/library-books.json`, `common_words`, lists the words that say something else on a page: kinds of
  places (`qasr`, `kom`, `deir`, `ezba`), words of other languages, names of people. A place gets no list by such a word, nor by
  the name of a person or god that has a record, by a first name, or by a date. A building gets none by a second name such as "Grab 1",
  or by the name of the town it stands in ("Hurghada" for the airport).
- **A village with a short name needs its district.** "Tatay", "Shabas", "Abu Talib" and "Salah el-Din" are also words, people and
  tribes. The name of one word of a village, quarter or district without `imp` 1 counts only near its district or governorate.
- **An Arabic name of one word** is used only for a record with `imp` 1, and only without the article: nearly each of them is a word
  of the language too (function `a_word`). A person's Arabic name of two words counts for a son ("Ibn Battuta"), a ruler
  ("al-Mustansir bi-llah") or a person with `imp` 1 and no title. "Mosque of the River" in Arabic is no name of one mosque.
- **An event is not its place.** "Kafr el-Dawwar" does not count for the battle there. An airport is looked for only by a name with
  the word "airport".
- **Too short.** A name of one word with fewer than 5 letters is not used.
- **Too common.** A name on more than 3,000 pages of the open books is not used.
- **Which books.** Only books with the licence class `pd` or `egypt-pd` and with text in the index: 395 books
  on the day of the run, the `pd` documents of section 10 among them. A document has no Internet Archive item, so its
  link is the `page` address of the record, without `/page/n<p-1>`.
- **A book cannot name what is younger than itself.** A record that begins after the text was written gets no hit from
  it; a person counts from the age of 15. The age of a text is the year of its print, or the year in which the last of
  its authors died when that is earlier (`written_by`). Where the record of a book gives only the year of a later
  print, `schema/library-books.json`, `written`, says when the author died. A text of unknown age gives its hits.
  Before this rule, a book of 1852 stood on the page of Abbas II, who was born in 1874.
- **Books that are left out.** `schema/library-books.json`, `leave_out`, names the books that are not offered as reading
  on a subject, each with its reason: books on secret measures in the pyramids, on Sumerian or British origins, on
  myths as old astronomy, or on race. They stay in the library, and a text that is about them can cite them.
- **Which hits.** One hit per book: the best page of the book. The books with the best pages come first, 8 at
  most. Of two scans or editions of one work (the same first author and the same first four words of the
  title) only the better one is kept. "Best" is the rank of the index (BM25) without its weight for rare words,
  so that two spellings of one name can be compared: it says how often the name is on the page for the length
  of the page.

### On the page

`site/templates/library.ts` writes the section "In the library" on the page of the record and of the chapter: the title of
the book with a link to its source record, the author and the year, the page that opens, and the number of pages of the
book that print the name. A scan of the Internet Archive opens at its page; any other book opens at the `page` address of
its record. The section says that a machine made the list, and that most of the books are old.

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

### Coverage and speed

The run of 24 December 2026 after the index build, with 395 open books in the index. It was made with `--add` (see below):

| Class | Records in scope | Lists before the build | Lists now |
|---|---|---|---|
| deity | 125 | 70 | 69 |
| event | 613 | 81 | 81 |
| group | 126 | 55 | 55 |
| holder | 64 | 20 | 20 |
| monument | 2,255 | 298 | 297 |
| object | 32 | 15 | 15 |
| period | 30 | 19 | 19 |
| person | 3,511 | 768 | 798 |
| place | 5,598 | 477 | 656 |
| reach | 11 | 2 | 2 |
| state | 119 | 78 | 78 |
| topic | 191 | 105 | 101 |
| work | 38 | 19 | 19 |
| **all** | **12,713** | **2,007** | **2,210** |

**Why `--add`.** The build brought the first large Arabic books that are open: Ali Mubarak and Ramzi. A run by the general rules
made some 500 new lists, and too many were wrong. In a random sample of 60 new entries 8 were about something else; after a
tightening of the rules 4 of 60 (one of them doubtful); with names of two words or more 5 of 60. Tusun Pasha, a son of Muhammad Ali, stood
on a page about a son of Said, the village al-Shaykh Abd Allah on a street of Cairo, and the village Salah El-Din on a page about the sultan.
A wrong list is worse than no list. So `--add` keeps
every list that was there and gives a new one only to a place or a person that had none, and only from a sure name (function `sure`):

- The name has two words or more, without the article.
- An Arabic name of a village or a town has its district or its governorate within 40 words. "Al-Buhayra" does not count, because it is
  "the lake". A name that begins like a man's name (Abu, Bani, al-Shaykh) or ends in "al-Din" is not used.
- An Arabic name of a person has three words, or begins with "ibn".

That gave 219 lists (179 places, 40 people). In a fresh random sample of 60 of their 235 entries none was wrong. The entries were read on the
machine text around the name, not on the picture of the page. A place gets no entry from a book that its history cites already.

**How many of the older lists are wrong.** Before the build, random lists were read in the same way: in the last sample 5 of 60 places and
5 of 50 monuments had a page about something else. The causes found there were repaired, and no new sample was drawn after that. On
24 December 2026 the 22 older lists that rested only on an Arabic name of one word were read, up to four pages of each. 16 were wrong and are gone:
"duqqa" is also "exactness", and the Arabic name of the emperor Zeno was a kind of olive on the page. They stand with the reason in
`schema/library-books.json`, `not_searched`. A list of a machine keeps some errors, and the section says who made it.

A run on a cold disk makes about 22 searches a second. Every search is kept in `$EGYPT_WORK/library/search-cache.jsonl`, so the run
can stop and start again, and a second run takes a few seconds. The file is thrown away only when the index or the set of open books
changes. `derived/library/matches-report.json` holds the rules, the size of the index and the coverage of the last run.

```
uv run python tools/ingest/library-matches.py --add                # keep the lists; add the sure ones
uv run python tools/ingest/library-matches.py --explain deity/amun # the names and the hits of one record; writes nothing
```

Without `--add` the tool makes every list again by the general rules. Read a sample before such a run is committed.

**How many are still wrong.** Random lists were read on the words of the page around the name. After the first form of the rule,
20 of 60 place lists had a page about something else (a person, a word, a place in another country). The words that caused it
went into the rule and the table. In the last sample, 5 of 60 places and 5 of 50 monuments had such a page; the causes found there were
repaired too, and no new sample was drawn after that. A list of a machine keeps some errors, and the section says who made it.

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

### What is there

`/Volumes/LaCie/egypt-museum-raw/books-public-domain/archive-org/` holds one folder for each Internet Archive item of the
harvest lists: 429 folders on 24 December 2026, 428 of them with a PDF. The text layers were counted on 23 December, when
734 PDF files were there. Three pages of each PDF were read to see if it has a text layer (40 characters or more on a
page, the rule of the OCR script):

| Language (from the list) | PDFs with a text layer | Pages | PDFs without | Pages |
|---|---|---|---|---|
| Arabic | 108 | 12,662 | 287 | 173,546 |
| English | 78 | 23,659 | 60 | 12,937 |
| French | 170 | 73,026 | 10 | 4,183 |
| German | 20 | 1,702 | 1 | 84 |
| **all** | **376** | **111,049** | **358** | **190,750** |

16 of the PDFs with a text layer are files that the Internet Archive made itself (`…_text.pdf`, 7,171 pages);
they stand beside the scan of the same book.

### The books for the history of towns and villages

| Book | Folder | Pages of the scan | Text in the index | What the place pages take from it |
|---|---|---|---|---|
| Ramzi, *al-Qamus al-Jughrafi* (5 parts, 1994 reprint) | `RMZ1994AR-5` | 1,874 | yes | older names, provinces, districts, mother villages, the event behind a name, lost villages |
| Ibn al-Ji'an, *al-Tuhfa al-Saniyya* (1898) | `KitabAlTohfaAlSaneyyaBeAsmaaAlBeladAlMesreya` | 305 | yes | land and tax of 883 AH |
| Ali Mubarak, *al-Khitat al-Tawfiqiyya* (Bulaq 1305–1306 AH), parts 1–5 | `AAlexandrina-187967` | 730 | yes | |
| the same, parts 5–8 | `AAlexandrina-164344` | 462 | yes | the page on the village, its province and district |
| the same, parts 9–12 | `AAlexandrina-058690` | 474 | yes | the same |
| the same, parts 13–15 | `AAlexandrina-187873` | 616 | yes | the same |
| the same, parts 16–20 | `AAlexandrina-187872` | 630 | yes | the same |
| the same, other copies | `AAlexandrina-418878`, `-091933`, `-133789`, `AAskZad-1239702`, `20221109_20221109_2123` | | no: they would give each hit twice | |
| Census of 1897 | `AAlexandrina-199761` | 580 | yes | inhabitants |
| Census of 1907 | `teadad-sokan-al-qotr-al-misri` | 767 | yes | inhabitants |
| Census of 1882 | `158627-1882` | two pictures, no book | no | |
| Census of 1917, vol. 2 | `census-of-egypt-1917-vol2` | 459 | no | nothing: the volume has no table of villages |
| Baedeker, *Egypt and the Sudan* (1914) | `egyptsdnhand00karl` | 754 | yes | |
| Murray, *A Handbook for Travellers in Lower and Upper Egypt* (1880) | `ahandbookfortra00murrgoog` | 338 | yes | |
| Lyons, *The Cadastral Survey of Egypt 1892–1907* (1908) | `ldpd_10923847_000` | 533 | no | |
| Wiet, *Corpus inscriptionum arabicarum*, Égypte, t. 2 (1930) | `MIFAO52_201706` | 155 | no | |
| Ibn Duqmaq, *al-Intisar* | `20250720_20250720_0029`, `AlIntisarLeWasitatAkdAlAmsar04` | | no | |
| al-Suyuti, *Husn al-muhadara* | `BBib-Alex-04871`, `hosn_mohadara` | | no | |
| Amin Sami, *Taqwim al-Nil* | nine folders | 4,610 | no | |
| *Description de l'Égypte*, Panckoucke edition | 29 folders | 16,345 | no | |

How the facts come from these books to the pages of the villages is in `08-places.md`, section 15. The tools there read
the scans several times at different sizes and compare the readings. The index holds one reading of each book, for the
search.

**What to know when you search them.** The five scans of Ali Mubarak are parts of one work and have a record each. The last
pages of part 8 are missing in the scan. Letters with dots are the weak point of the machine: search a village by two
spellings (`البتانون`, `البتابون`). In the two censuses a row of the table is one line, with ` | ` between the cells; the
index has one reading of the numbers, and the museum prints a number only when the printed sums prove it. Take a number from
the picture of the page.

### Two readings of an English book: which one the index holds

Many of the English scans have a text layer from the Internet Archive or from Google. For 20 volumes that layer was compared
with a reading of every page by Apple Vision. Vision breaks fewer names ("Eameses" for "Rameses"), but it can lose a
whole line, and in small print it writes wrong numbers that look right. Four questions decide:

1. Has Vision 97 % of the words of the layer or more?
2. Is the share of words that an English word list knows not more than one point lower?
3. Do fewer names stand in it only once? (A broken name is a name that comes once.)
4. Where the two readings have different numbers, is Vision right about as often as the layer? A random sample of 16 to 30
   such numbers was looked at on the picture of the page.

Question 4 came after the first three, when a test showed that 129 of 1,125 citations of Baedeker would fail: Vision read
"38,630" for 38,635 Jews of Cairo and "1804" for 1854.

`tools/library/two_readings.py` then joins the two: the page of Vision, with each lost line put back in its place from the
layer. Where the place cannot be found (mostly a plate with its caption), the whole page comes from the layer.

```
python3 -I tools/library/two_readings.py <layer pages.json> <vision pages.json> --show 5    # compares, writes nothing
python3 -I tools/library/two_readings.py <layer pages.json> <vision pages.json> --out DIR   # writes the joined reading
```

| Reading in the index | Volumes |
|---|---|
| Vision, joined with the lost lines of the layer (pages on which Vision lost a line) | Edwards (78 of 530); Bevan (74 of 452); Lane-Poole, *History of Egypt* (70 of 414), *Art of the Saracens* (15 of 352) and *Saladin* (4 of 532); De Leon (8 of 474); Butler, *Arab Conquest* (6 of 612) and *Coptic Churches* 1 (2 of 445); Lane 1 (5 of 468) and 2 (3 of 460); Burckhardt (3 of 656) |
| Vision; no line was lost | Butcher; Lane-Poole, *Mohammedan Dynasties* |
| the text layer, because of the numbers (question 4) | Baedeker; Blackman; Butler, *Babylon of Egypt* and *Coptic Churches* 2 |
| the text layer, because of question 1 or 3 | Carter and Mace; Evelyn-White; Willcocks |
| the text layer; Vision was not run on the whole book | Abu Salih; Mahaffy; O'Leary; Lane-Poole, *Story of Cairo* |
| Vision; the scan has no text layer | Blunt; Cromer 1 and 2; Ibn Battuta; Lane-Poole, *Cairo: Sketches*; Milner; Muir; Murray |

For the last row nobody knows how many lines are lost: there is no second reading to compare with. When a sentence seems to
jump, look at the picture of the page.

When a book gets a new reading, its citations are checked against the old and the new index before the build. In the build of
24 December 2026 sixteen hints had to change, most of them words that were cut at the end of a line. After the merge of all texts
every citation was checked against the new index: 15,218 markers, 12,768 verified, 2,450 whose source is not in the index
(`unverifiable-by-index`).

**The Encyclopaedia of Islam** (15 volumes) was in the index twice: a reading by Vision with good letters that had lost
columns on many pages, and the text layer, complete but with poorer letters. The builder now makes one volume of two
such readings, under the folder name that the citations use. A page of the first reading with less than 70 % of the text of the
second gives way to it. One other book has two such folders (`farghani-elements-astronomy`, of islam.museum); it follows
when it is built again.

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

**Add the result to the index.** The builder adds or replaces the volumes that it finds in a books folder and leaves all
other volumes as they are. Without a third argument it writes to `$EGYPT_RAW/index/books.sqlite`, the index on the
LaCie, which other workers read all the time. So a build has five steps:

1. Copy the finished volumes to a stage folder. A volume that is half written stops the builder.
2. Look with `lsof` for a process that writes to the index, and for a file `books.sqlite-journal`. Stop when there is one.
3. Build into a test index, count, and run `pragma quick_check` on it.
4. Build into the index of the LaCie. Count books, volumes and pages before and after.
5. Run `pragma quick_check` on the index of the LaCie (about 18 minutes).

```
STAGE=/Volumes/egypt-build/out/library/ocr/stage/<name>
REG=/Volumes/LaCie/egypt-museum-raw/index/harvest-register-snapshot.yaml
$Q --stage $STAGE <slug or identifier> …
B="uv run --with pyyaml python scripts/build_index.py"
$B $STAGE $REG /Volumes/egypt-build/out/library/ocr/test-index.sqlite
EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw $B $STAGE $REG
```

Then make the source records and the matches again:

```
uv run --with pyyaml python tools/ingest/library_export.py
node tools/ingest/library.ts
uv run python tools/ingest/library-matches.py --add
```

### Four books for two exhibits (24 December 2026)

The harvest list `scripts/countries/egypt-r7-books.json` holds four books for the exhibits on the fossil whales of
the Faiyum and on the Cairo Geniza. All are open items of the Internet Archive. The title page of each volume was
read in the picture of the scan.

| Slug | Scan | Pages with text | How it was read |
|---|---|---|---|
| `beadnell-the-topography-and-geology-of-the-fayum-province-1905` | `topographygeolo00egyp` | 131 of 158 | Vision, every page |
| `andrews-a-descriptive-catalogue-of-the-tertiary-vertebrata-of-1906` | `descriptivecatal00andr` | 426 of 476 | Vision, every page |
| `schechter-studies-in-judaism-second-series-1908` | `studiesinjud00scheuoft` | 370 of 384 | the text layer; Vision for the 19 pages without one |
| `mann-the-jews-in-egypt-and-in-palestine-under`, v.1 (1920) | `jewsinegyptinpal01mannuoft` | 284 of 292 | the text layer; Vision for 9 pages |
| the same, v.2 (1922) | `cu31924082467980` | 432 of 440 | Vision, every page |

What a reader of the text must know:

- **Hebrew words** are letters without sense in Mann and in Schechter. A quotation in Hebrew letters must be read
  in the picture of the page. In volume 2 of Mann about a third of the pages (137 of 440) are Hebrew or mixed: less
  than 70 % of their Latin words are English.
- **Names with æ, œ or a sign on a letter** have many spellings in Andrews and in volume 2 of Mann. Search for
  `Moritherium`, `Mæritherium` and `Meritherium`, for `Palæomastodon` and `Palœomastodon`; Vision writes the `ṭ` of
  "Fusṭāṭ" in ten ways. Compare a scientific name with the picture before a text prints it.
- **Tables**: the text of the tables of measurements in Andrews is one column after the other, and the decimal point
  is often a hyphen ("68-5"). Take a measurement from the picture of the page.
- The catalogue of the Internet Archive names the Survey Department as the author of Beadnell's book, and gives
  1920 for volume 2 of Mann. The title pages say Beadnell, and 1922; the labels follow the title pages.

They are in a small index of their own with the same tables, `/Volumes/egypt-build/out/library/four/books-four.sqlite`
(5 volumes, 1,643 pages with text). `find.py`, `page.py` and `verify.py` read it through `EGYPT_INDEX`.

## 9. Limits, and what comes next

- **The printed page number is not known.** A marker and a hit carry the scan leaf. A note on the site should
  say "page 121 of the scan" or show only the link.
- **Short and common names** (section 7). The next step is a field on the record that names the forms to
  search, or a second pass that reads the page and wants the capital letter.
- **The checker compares words.** It does not know that "her sixteenth year" and "year 16" are the same. A
  number written in words is not found; give a hint.
- **Items with several files** need the name of the file for a leaf address (section 1). A harvest-list item with
  several PDF files in the index is one book with a citable volume for each file.
- **Licence of the islam.museum harvest.** 107 books have the class `unknown`. A licence statement in the
  manifest of that harvest would open the Arabic chronicles for "In the library".
- **`tools/ingest/lib/licence.ts`** maps "Not in copyright" to `read-only`, because the words "in copyright"
  are in it. The library ingest guards against this itself; the shared function should be corrected.

## 10. The documents on modern Egypt

Added 24 December 2026. The books of the library mostly end before 1931. For the years after that, the harvest
folder `$EGYPT_RAW/modern/` holds reports, diplomatic papers, resolutions, laws and debates. 152 of them are in
the index, in the category `egypt-modern` (18,913 pages with text), and each is a record `source/<slug>` that a
marker can cite like a book of one volume: `{cite:frus-1955-57v16 p.1}`.

| Group | Records | Slugs | What they cover | Licence class | Pages with text |
|---|---|---|---|---|---|
| Library of Congress country study | 1 | `egypt-a-country-study-1991` | history, society, economy, government and army up to 1990 | `pd` | 454 |
| *Foreign Relations of the United States* (FRUS) | 19 | `frus-…` | diplomacy of 1882, 1914, 1919, 1922, 1936, 1943, 1945, 1952 to 1954, 1956 to 1962, 1967, and 1969 to 1980 | `cc0` | 12,268 |
| Congressional Research Service | 22 | `crs-rl33003-egypt-<date>`, `crs-ib93087-…`, `crs-r43053-…`, `crs-r43183-…` | politics, economy and foreign relations at the date of each report, 2005 to 2026 | `pd` | 601 |
| Central Intelligence Agency papers | 13 | `cia-…` | 1947, 1952, 1954, 1974 to 1976: single papers of 1 to 26 pages | `pd` | 76 |
| Theses, monographs and audit reports of the United States | 12 | `gao-…`, `status-report-of-united-states-economic-assistance-to-egypt-1984`, and by the name of the author | aid, the army, foreign policy, political life, 1980 to 2017 | `pd` | 1,151 |
| United Nations | 46 | `un-security-council-resolution-<n>-<year>`, `un-general-assembly-resolution-<n>-<session>`, `un-s-1264-…`, `un-a-ac-183-l-2-…` | the armistice of 1949, Suez 1951 and 1956, the wars of 1967 and 1973, the Emergency Force up to 1978 | 28 `pd`, 18 `unknown` | 329 |
| British command papers | 8 | `uk-command-paper-…` | cholera 1883; annual reports for 1894, 1901, 1905, 1909 and 1914 to 1919; Fashoda 1898; an affair of 1901 | `pd` | 656 |
| British Cabinet notebooks (transcripts) | 9 | `uk-cabinet-minutes-cab-195-…` | August 1945 to December 1946, April 1951 to November 1954, July 1955 to November 1957; all subjects of the Cabinet | `ogl` | 2,729 |
| Hansard | 5 | `hansard-…` | sittings of 1882, 1919, 1936 (two) and 1956 | 3 `read-only`, 2 `ogl` | 52 |
| Egyptian constitutions and laws (Arabic) | 13 | `egypt-constitution-<year>`, `uar-provisional-constitution-1958`, `egypt-law-…`, `egypt-suez-canal-company-nationalisation-1956`, `egypt-israel-treaty-approval-1979` | constitutions of 1923, 1930, 1956, 1958, 1971, 2012, 2014 and 2019; laws of 1952, 1956, 1979 and 2002 | `official` | 301 |
| Peace treaty of 1979 (English) | 1 | `peace-treaty-between-israel-and-egypt-1979` | the text with its annexes | `official` | 1 |
| Presidential election of 2024 (Arabic) | 1 | `egypt-presidential-election-2024-result` | registered voters, turnout, the votes of each candidate | `official` | 1 |
| A book and an article | 2 | `lutmar-rubinovitz-the-suez-canal-2023`, `radovich-fertility-trends-in-egypt-2018` | the Suez Canal; births before and after 2011 | `cc-by` | 294 |

The list of every document, with its label, its description and the periods it serves, is
`tools/library/modern-documents.json`. `reading` in that file warns of a text with many reading errors: seven
documents, all of them typescript, damaged or two-column scans.

**What stays thin.** Nearly all of this is foreign: American and British papers about Egypt. From 1922 to 1945 there
are the constitutions of 1923 and 1930, the treaty debates of 1936 and parts of four FRUS volumes. There is little on
1947 to 1950, 1955, 1963 to 1966 and 1968. From 1981 to 2004 there are the country study, theses, audit reports and
one law. Daily life, culture, towns and the arts of the 20th century have little more than the country study. The
Egyptian texts are laws and one election result.

### What the page number means

`x.locator` of the record says it in words:

| Kind | `page` is |
|---|---|
| PDF | the page of the PDF, counted from 1 |
| FRUS (TEI XML) | the printed page of the volume, from the page breaks of the XML |
| Hansard | the column of the printed volume |
| Another web page (4 documents) | always 1 |

A document has no Internet Archive leaf address. The tools show the public address of the record instead.

**A FRUS volume is not taken whole.** The index holds the documents that stand under a heading on Egypt, the United
Arab Republic, Suez, Cairo, Aswan, Sinai or the Arab-Israeli dispute. When no heading of the volume names one of
these, it holds the documents that name Egypt twice or more (1882; 1961 to 1962). The description of each record
says how many documents of the volume were taken. A printed page without a taken document has no row.

### The content-safety rule

The rule of `tools/safety/blocked.ts` is applied before the text reaches the index:

- A document of which half the pages or more match the rule gets no label, so it gets no record and no place in the
  index. This is one document, the report RL33003 of 12 September 2024 (8 of 16 pages).
- In any other document, a page that matches is replaced by the sentence `[This page is not in the index: the
  content-safety rule. Do not cite it.]`. These are 163 pages in 25 documents, most of them CRS reports from 2006 on.
  The search cannot find such a page. The checker finds no name on it, but it also reads the pages beside it, so a
  marker on such a page can still pass: do not write one. The numbers of the other pages do not move. `x.pages` counts
  these pages too.
- No label and no description may match the rule; `tests/documents.test.ts` checks this.

### Adding or changing a document

```
export EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw EGYPT_WORK=/Volumes/egypt-build/out
# 1. an entry in tools/library/modern-documents.json: every field read in the document itself
uv run --with pymupdf --with ocrmac python -I tools/library/modern-text.py --only <key>    # 2. the text, page by page
node tools/library/modern-stage.ts --stage <folder>                                        # 3. the copy for the index
uv run --with pyyaml python scripts/build_index.py <folder> \
  $EGYPT_RAW/index/harvest-register-snapshot.yaml <test index>                             # 4. a test index first,
uv run --with pyyaml python scripts/build_index.py <folder> \
  $EGYPT_RAW/index/harvest-register-snapshot.yaml                                          #    then the library index
uv run --with pyyaml python tools/ingest/library_export.py && node tools/ingest/library.ts # 5. the records
```

- `modern-text.py` copies the text layer of a PDF where a page has 40 characters or more, and reads the other pages
  with Apple Vision. `"layer": false` makes it read every page with Vision. Both readings were compared for the 38
  United Nations files that have a text layer, and 34 of them are now read with Vision, which read more of the dates
  right ("of 24 July 1975", where the layer had "of 2-1 Jui~ 1975"). In the Arabic constitution of 2012 the text layer
  had the words of each line in reverse order.
- The lines of a page that Vision read follow `reading_order` of `tools/library/ocr-vision.py`: two columns are lines
  that stand side by side at a common gutter, the right column first in Arabic and the left one first in English and
  French. The usual OCR script has a coarser rule (`columns_order`). In a book that it read, the short last lines of
  the paragraphs of a page can stand apart from their paragraphs, and the right column of an English page can come first.
  The words of the page are the same, so the checker is not affected; look at the scan before you quote.
- An Arabic word with a particle in front of it is another word for the search: the decree of 1956 has `بتأميم` and
  `لقناة`, so a search for `تأميم قناة` does not find it. Search for the form with the particle too.
- The builder never removes a volume that is no longer in the folder. Take it out of the index by hand.
- Run the builder on the stage folder, never on the output of `modern-text.py`: that text has all pages.
- The address and the licence of a record come from the harvest manifest; for the United Nations files, which have
  no manifest line, from `scripts/countries/egypt-files.json` and `egypt-r4-files.json`. The two lists describe the
  same kind of paper in different words, so 28 files are `pd` and 18 are `unknown`. An `unknown` document can be
  cited and is not copied.
- FRUS records point to the XML file of the Office of the Historian, because that is the file that was harvested.
