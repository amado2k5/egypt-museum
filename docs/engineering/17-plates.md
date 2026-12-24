# 17 · The plates of the Description de l'Égypte, and the early pictures

Built in Set 17, 24 December 2026. Decisions: D210 to D219. The picture files, the packs and the check `licences`
are described in `13-media.md`; this document says what is special to the plates and how the gallery is made.

## 1. The short version

The gallery **Early pictures of Egypt** (`/collection/pictures/`) shows engravings, paintings and early
photographs. Its largest set is the *Description de l'Égypte*: the book of the scholars who came with the French
army in 1798. The pages say plainly that the expedition was an invasion.

```
harvest: images/commons/description-de-l-egypte/ (3,336 files for about 900 plates)
schema/early-pictures/description-plates.jsonl   one line for each plate: chapter, part, volume, number, English title
schema/early-pictures/description-names.json     the French names of 1809: which record each one is, and why
schema/early-pictures/chapters.json              the chapters, in the order of the river; the stories they lead to
schema/media-review/description.json             what the look at every picture found
  tools/ingest/description-plates.ts             → data/media/description-00.jsonl
  tools/media/derive.ts, tools/media/pack.ts --family plates → the AVIF files, plates-0001.tar, the index
schema/early-pictures/sets.json                  the eight sets of the gallery, and what dates a picture
schema/early-pictures/photograph-names.json      what the titles of the other sets show
schema/early-pictures/pairs.json                 the pairs of "Then and now" that a look chose, and those that it refused
content/en/gallery/*.md                          the museum's own words, with checked citations
  site/lib/early.ts, site/lib/early-names.ts     the rules (pure functions over the store)
  site/templates/pictures.ts, site/templates/early.ts → the pages
```

## 2. From 3,336 files to 898 plates

- **The number of the library is the name of a plate.** The file names of the New York Public Library hold it
  ("NYPL b14212718-1268116"). The record is `media/description-1268116`, its pictures are
  `description/1268116-960.avif`, and its page ends in `/1268116/`.
- **Doubles.** The harvest holds most plates two times or more. `chooseCopy` takes the largest whole copy; a
  file that is named "cropped" is never taken.
- **Twelve scans of the University of Heidelberg Library** fill gaps of the first library. Their ids are `w` and
  the page number of Commons. Commons names "Denon" as the artist of some; that is the wrong person, so the
  records do not repeat it.
- **Five plates are left out** (`drop` in the review list): two files that show another plate than their title says,
  one double, and two whose subject waits for the owner (section 8).
- **The plate number stands in a record only when the plate or the library gives it.** The same is true of the volume.
  No record names an artist or an engraver.

The English title is written by a model from the French title and the picture. The record says so (`prov.model`),
and the page says so. The French title stands on every page in the words of the library; when it was read from
the plate, `x.read` is `plate` and the page says that too.

## 3. What a plate shows

`linksOf` (`tools/ingest/lib/description-plates.ts`) looks for the names of the table in the French title.

1. A name counts as whole words only. A name inside a longer name of the table does not count: "Grand Temple du sud" is
   the temple of Khonsu, and it is not the "Grand Temple" as well.
2. The chapter decides what a wide word means. "Le palais" is Medinet Habu, Luxor Temple or Karnak.
3. A plate `depicts` what its title names. In a chapter of things (stones, vases, inscriptions) a place is where the
   things come from: `related_to`. In the chapters of people and animals no place is linked: "le mormyre de
   Dendera" is a fish.
4. **A doubtful name has an entry with an empty `to`** and a reason. The plate gets no link, and
   `--report` lists the name.

Every entry says how the name is known (`why`). A test holds the table to records that exist.

There are no records for a water wheel, a lute or a doum palm. So the chapters of crafts, music, plants and other
subjects lead to a **story** (`read` in `chapters.json`), and so does the page of each plate in them.

## 4. The other sets, and what "early" means

A set is every media record with the same `x.set`. `sets.json` names eight. A picture enters the gallery only when
its own record says that it is early (`earlyDate`):

- the date of the source is not later than the last year of the set, or
- words of the source date it: "Frith, Francis (1822-1898)" gives "not later than 1898". The page then says "Date, read
  from the words of the source".

The day of a scan is not a date. A picture that fails is not lost: its record stays in the data, and the page of
the set says how many are left out. A figure of a prophet is counted on its own, with its own sentence.

The titles of photographs are in English, French, Dutch and German. `photograph-names.json` holds regular
expressions for them, read by hand against every title of the sets. Its links are made when the site is built; they are
not written into the records of `commons-media.ts`, because a shard belongs to the tool that writes it.

## 5. The pages

| Address | What it is |
|---|---|
| `/collection/pictures/` | What the pictures are, who made them and why, and each set with six pictures |
| `/collection/pictures/description-de-l-egypte/` | The chapters along the Nile from Philae to the sea, then the other subjects, then the parts of the book |
| `…/description-de-l-egypte/philae/` | One chapter |
| `…/description-de-l-egypte/part/antiquities-1/` | One part of the book, by plate number |
| `…/description-de-l-egypte/1268116/` | One plate: the picture, both titles, what it shows, the credit, the way on |
| `/collection/pictures/frith-egypt/` and `…/1768041/` | Another set, and one photograph |
| `<record>/early-pictures/` | Every early picture of a record that has more than six |

- **The way on.** "Previous" and "next" go to the next picture. "Upstream" and "downstream" go to the first
  picture of the next place, so that a visitor does not walk through 54 plates to leave Karnak.
- **The page of a place or a monument** has the section "Early pictures": at most six, views first, one of each set in
  turn, and never a picture that the page shows elsewhere.
- **"Then and now"** (`thenAndNow`) needs a plate whose title says that it is a view, and a photograph of the same record
  whose source gives a date of 1960 or later. It takes no guess: an undated photograph makes no pair. The rule cannot see whether
  the two show the same thing, so every pair is looked at: `pairs.json` names the two pictures that the page shows, or says why
  a record has no pair, and a test asks for an entry for every pair that the rule finds. The photograph that leads the page is
  taken last. When the pair has no other, a sentence points to it, and no page shows one picture twice (decision D304).
- **Human remains.** A flagged picture is named in a list and not shown there. Its own page has the
  notice, and no address on that page passes by it: the data for search engines names no picture file, and the source
  leads to the page of the holder.
- **Search.** A picture is found by its English title, its French title and the names of what it shows. It stands
  below a record of the same name.

Lists are cut at 100 pictures. A last page with ten or fewer joins the page before it.

## 6. The packs

The plates are a family of packs of their own: `plates-0001.tar`, with the index in
`derived/media/files-plates00.jsonl`. So two helpers can pack at the same time and never give two packs one number.
See `13-media.md`, section 5.

## 7. The numbers (24 December 2026)

From `node tools/ingest/description-plates.ts`: 898 plates; 485 linked to what they show; 65 linked only as
related; 348 without a link, most of them animals, plants, stones and crafts; 1,095 links; 91 different names without a
record.

From `gallery()` over the whole store:

| Set | Pictures | With a link to what they show | Not early by their record |
|---|---|---|---|
| Description de l'Égypte | 898 | 486 | 0 |
| David Roberts | 7 | 4 | 0 (and 2 figures of prophets) |
| Lepsius | 1 | 1 | 0 |
| Prisse d'Avennes | 356 | 120 | 26 |
| Francis Frith and his time | 203 | 185 | 28 |
| Maison Bonfils | 231 | 199 | 3 |
| The time of 1919 | 21 | 15 | 57 |
| The time of 1952 | 6 | 4 | 7 |

Together 1,723 pictures; 252 records have an early picture and 50 have more than six.

The files: 2,699 files of 293,354,083 bytes, in one pack of 295,416,320 bytes. The quality of the AVIF is the same as for
the other pictures (60). It was tested on six plates at 1920 pixels: 45 smears the fine lines, 70 costs more and shows
no difference to the eye.

**The sample.** 100 plates were drawn by chance and read with the title, the translation and the links beside the picture.
One title of the book was in English, because the library had typed it so (1268471); one map sheet was linked to
a city that stands on another sheet (1534503); two plates lacked a link that they should have (1267859, 1268039).
All four are put right. No translation was wrong.

**A second look by another helper.** The set was also looked at in the work on the pictures of Commons, all 3,335 files, before
the two branches met. The two looks agree on 897 of the 898 plates: no plate here lacks a flag or a refusal that the second look asked
for. The one difference is `w87154391` (map sheet 47, Tyre and Sidon): the second look left it out as a place that is not in Egypt; here it
stays, because it is a sheet of the book. Eight plates stand under `clear` in the review list, because their titles have a word of
remains or a prophet's name and they show neither (bones of birds and bats, painted wrappings, a sarcophagus, "Ras Muhammad", "Bahr Yusuf").

## 8. Not done, and known limits

- **"Then and now" shows 16 pairs.** The pictures chosen by hand added Bab al-Futuh, and four more pairs that were refused. Before
  them: 114 records have a plate that is a view. The first photographs with a date of our time gave
  43 pairs by the rule. The look kept 15, some with another plate than the rule had taken, and refused 28: tombs beside a road of today,
  a view of a town beside a picture from space, and a map whose date was the day of its scan.
- **Two plates wait for the owner**: "Chirurgie" (1268848, drawings of the bodies of sick people) and 1268851
  (dancers drawn half undressed). They are in the harvest and not in the museum.
- Antiquities, volume 1, plate 58 is not in the harvest: both files with that title show plate 59.
- The set of Prisse d'Avennes holds some plates two times, from two libraries.
- The records of the photographs keep the links that `tools/ingest/pictures.ts` gives them. Some of its links rest on a
  wide category; a wrong one is refused in `schema/picture-links.json`.

## 9. How to change it

- **A wrong link of a plate:** change `description-names.json`, run the ingest tool, and read the lines that
  changed in the shard. A new name can also touch a plate that you did not think of: "Plan topographique des ruines"
  stands on the plates of Karnak and of Medamud.
- **A new set:** add it to `sets.json` with its last year, and read its titles against `photograph-names.json`.
- **A new library copy of a plate:** a row in `description-plates.jsonl` with the id `w` and the page number.
