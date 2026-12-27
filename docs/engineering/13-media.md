# 13 · Media: pictures, derivatives and packs

Written 23 December 2026, with the first run of the pipeline. The plan this document carries out is in
`04-architecture.md`, section 7d. The other end of the packs (the upload to R2) is in `06-hosting-and-deploy.md`.
Every number here comes from a run on this Mac; section 8 gives the numbers of the state in git and of the runs
before it. Section 14 is about the files that are not pictures: 3D models, films and sounds.


## 1. The short version

A picture of the museum is a **media record** in git and up to four **files** outside git.

```
harvested originals (read-only drive)
  tools/media/probe.ts          reads the pixel size of every original        → work file probe.jsonl
  tools/ingest/objects/run.ts   writes the object records and the media records → data/object/, data/media/
  tools/ingest/commons-media.ts writes the media records of Commons pictures    → data/media/commons-NN.jsonl
  tools/media/derive.ts         makes the files of every media record           → $EGYPT_WORK/media/
  tools/media/pack.ts           puts the files into tar packs, writes the index → $EGYPT_WORK/media-packs/,
                                                                                  derived/media/ (in git)
  tools/check/media.ts          the check `licences`
  tools/check/media-review.ts   the check `reviewed`
schema/media-review/<source>.json  what a person or a model saw in the pictures; read by the ingest tools
```

`$EGYPT_WORK` is `/Volumes/egypt-build/out` unless the environment says otherwise. Nothing in this chain uploads
anything. The packs become assets of the GitHub release `media-packs`, and the workflow `media.yml` sends their
files to R2 (see `06-hosting-and-deploy.md`).

## 2. The media record

One record for each picture, in `data/media/<source>-<nn>.jsonl`:

```json
{"id":"media/met-546454","kind":"image","label":"<short title>","desc":"<alternative text>",
 "rel":[["depicts","object/met-546454",{"s":0}]],
 "file":{"base":"met/546454","w":[400,960,1920],"ow":4000,"oh":3000,"fmt":"avif"},
 "lic":"cc0","credit":"The Metropolitan Museum of Art","page":"<address of the object at the museum>",
 "src":[{"id":"source/met-open-access","loc":"546454","url":"<address of the original picture>","at":"2026-12"}],
 "prov":{"by":"ingest/objects-met","v":1}}
```

- `file.base` is the source and the source's own id. It never changes. A file is served at
  `/media/<base>-<width>.<fmt>`.
- `file.w` lists only the widths that exist. A picture is never enlarged: the standard widths 400, 960 and 1920
  that are below the width of the original, then the width of the original when it is at most 1920. An original
  900 pixels wide gives `[400, 900]` (`widthsFor` in `tools/media/lib/widths.ts`).
- `file.ow` and `file.oh` are the size of the original in pixels, as it is shown (after the rotation that its EXIF
  data asks for).
- `lic` is a licence class of `schema/licences.json`, from `normaliseLicence` in `tools/ingest/lib/licence.ts`.
  A picture whose licence class does not allow copying gets no media record.
- `desc` is the alternative text. It is built from the object's own name and title, never from what a person
  might see in the picture.
- The first picture of an object that is not hidden is the object's `img`.
- `page` is the page of the object at its holder and `src[0].url` the address of the original picture file. The
  caption on the site links to both. A hidden picture gives no address of a file: its `src[0].url` is the page of
  the holder (D134). A veiled picture keeps the address in the data, and its caption does not link to it.
- `credit` is one line: a credit line that the museum gives in two lines is joined with "; ".

Two flags change what happens to a picture. They are first decided by the tested text classifiers in
`tools/ingest/lib/flags.ts`, and then by the picture review list (below), which can give a flag or take it away.

| Flag | The record | The files |
|---|---|---|
| `human-remains` | as above | the widths, and `/media/<base>-veil.avif`: 64 pixels wide, blurred (sigma 5). The page shows the veil and a notice; the picture itself is not in the page until the visitor opens the notice |
| `prophet-depiction` | the record is kept with the flag, **without `file`**; the base is in `x.base`. The object keeps its record and its text and has no `img` | none. The picture is not derived, not packed and not shown |

The rule for the second flag is islam.museum's: no figurative depiction of a prophet or of a Companion of the
Prophet Muhammad is ever shown, historical art included. When the classifier is in doubt, it flags.

The rule for the first flag (D136): the notice says "This picture shows human remains", so it stands only
where remains are to be seen: a photograph of a body, or a drawing made as a record of a real one. A coffin, a
canopic jar, a mask, a wig, the mummy of an animal and an ancient painting of a mummy have no notice.

On the page, a veiled picture is a closed `<details>` with the 64-pixel preview and a link to the picture file.
There is no `<img>` of the sharp picture in the page. `site/scripts/site.js` puts the picture in the place of the
link when the visitor opens the notice; without scripts the link opens the picture. A list shows no small picture
of a hidden or a veiled record.

### The picture review list

Words cannot see a picture. So the pictures are looked at, and what the looking decides is kept by hand in
`schema/media-review/<source>.json`:

```json
{"about":"…",
 "looked":[{"set":"wellcome","pictures":640,"how":"…","at":"2026-12-24"}],
 "flag":[{"id":"media/wellcome-geu4yk68","flag":"prophet-depiction","why":"…"}],
 "clear":[{"id":"object/wellcome-bk3xqrwf","flag":"prophet-depiction","why":"…"}],
 "drop":[{"id":"object/wellcome-kj5hdaaw","why":"…"}]}
```

- `looked` names a set, how many of its pictures the entry covers, how, and on which day. `how` says honestly when
  pictures were **not** looked at and are covered by the word rules alone (D133).
- `flag` gives a flag that the words did not give, `clear` takes one away, `drop` leaves a record out.
- An entry for an object holds for the object and for all its pictures; an entry for a picture holds for that
  picture and is read after the entries of its object.
- The loader is `tools/ingest/lib/media-review.ts`. It refuses a file with another shape, an entry that is there
  twice, and a record that is dropped and also has a flag entry. The object tools apply the list after their word
  rules, and a run stops when an entry of its source met no record. So when a word rule begins to leave a record
  out, its entry must leave the list.
- The Commons tool reads `commons.json` with the same loader, and has two more rules (section 12).

### Pictures of Wikimedia Commons

`tools/ingest/commons-media.ts` writes one media record for each harvested picture of the sets named in its `SETS`
list, from the sidecar file that the harvest wrote beside the picture:

- `id` is `media/commons-<page id>`, `file.base` is `commons/<page id>`;
- `label` is the title of the file without `File:` and the ending; `desc` is the description of the file when it
  is in Latin letters and says what the picture shows, otherwise the title. The description of a museum's upload
  is often the dump of its catalogue card: from a card of the Rijksmuseum or of the Library of Congress the tool
  takes the title of the object, and a card that says nothing of the picture ("Photograph; Photographs", a
  digital id) gives way to the title of the file (`captionOf`);
- `lic` is the licence class; the fact `licence` keeps the licence as Commons names it (`CC BY-SA 4.0`) and
  `x.licence_url` its address (section 12 has the rules of the classes);
- `credit` is the author, the licence and the words "via Wikimedia Commons"; when Commons names no author and
  the licence asks for a credit, the line also names whom the file credits (section 12); `page` is the Commons
  file page;
- the facts `author`, `date` and `origin` (where the uploader says the picture comes from) are the sidecar's own;
- `x.set` is the harvest set and `x.categories` the categories of the file without the housekeeping ones.

The record has no edge. Linking a picture to a monument, a place or a person is the work of
`tools/ingest/pictures.ts`.

Words are only the first reader of a picture. **Every picture of Commons is looked at by a person before the
museum shows it**, and what the look found is in `schema/media-review/commons.json` (section 12).

The two flags read the title, the categories and the description. A title and a category are captions: they
name what the picture shows. So a mummy counts wherever a caption names it ("Pharaoh's mummy in Cairo Museum",
the category "Seti I (mummy)", "Momie de femme"). A category is often the name of a person or of a place
("David Elazar", "Joseph-Philibert Girault de Prangey", "Yusuf's Well"), so there a prophet's name counts only in a
scene ("Moses in art", "Departure of the Israelites") or when it is the whole category ("Moses").

A file that is in two sets belongs to the first set in the alphabet. A record that the content-safety rule
refuses is left out and counted. So is a picture that names only a place outside Egypt, a picture that an AI tool
made or changed, and a picture that the list of looks drops (section 12).

A media record is not written for: a file that is not a picture (the Smithsonian harvest holds 245-byte refusal
pages with a picture's name), a picture smaller than 200 pixels on its longer side, a picture with more than
500 million pixels, a placeholder card of the museum (the Met's "consult primary record" and "images restricted"
cards), and a picture that the derive tool could not make.

The label of a picture is its caption and, when the source has no English description, its alternative text. A title in another
language gets an English one in `schema/english-titles.json`; the title of the source becomes `names` with its language
(`tools/ingest/lib/english-titles.ts`, decision D246). After a change of the table run `node tools/ingest/retidy.ts`.
The two sets of Cairo and the lead pictures brought 1,832 such titles (1,035 Arabic, the others Dutch, French, German, Italian,
Swedish, Catalan, Spanish, Hungarian, Polish and more). A title that comes many times ("Muizz Street, Cairo") has a number behind it.

## 3. The benchmark: AVIF or WebP

`node tools/media/benchmark.ts` encodes 40 Met pictures, spread evenly over the harvest, at the three widths, with
`sharp` 0.35.6, four pictures at a time, one thread each. It measures the bytes, the time to make one file
(decode, resize and encode), and the structural similarity (SSIM, on luma, in 8 by 8 windows with a step of 4)
between the resized original and the decoded file. A width that would enlarge the picture is not tested: 39
pictures count at 400, 36 at 960 and 26 at 1920. No encode failed. Other jobs ran on the Mac at the same time
(load average 27 to 54), so the times are high; they compare the settings with each other.

Mean bytes, mean milliseconds for one file, and mean SSIM, by width (`q` quality, `e` effort, then the chroma
sampling):

| Setting | 400: bytes | ms | SSIM | 960: bytes | ms | SSIM | 1920: bytes | ms | SSIM |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| `avif q50 e4 4:4:4` | 6,237 | 315 | 0.9704 | 26,834 | 1,631 | 0.9688 | 89,174 | 5,386 | 0.9681 |
| `avif q60 e4 4:4:4` | 9,226 | 431 | 0.9816 | 41,823 | 1,952 | 0.9802 | 142,180 | 6,560 | 0.9789 |
| `avif q60 e4 4:2:0` | 8,793 | 346 | 0.9816 | 40,124 | 1,553 | 0.9801 | 137,193 | 4,828 | 0.9789 |
| **`avif q60 e2 4:4:4`** | 9,513 | 87 | 0.9802 | 43,778 | 331 | 0.9790 | 148,810 | 977 | 0.9782 |
| `avif q60 e3 4:2:0` | 8,899 | 118 | 0.9808 | 40,726 | 422 | 0.9794 | 139,218 | 1,287 | 0.9785 |
| `avif q60 e2 4:2:0` | 9,145 | 80 | 0.9801 | 42,217 | 277 | 0.9790 | 143,766 | 925 | 0.9782 |
| `avif q70 e4 4:4:4` | 12,825 | 469 | 0.9889 | 59,078 | 2,246 | 0.9871 | 202,797 | 7,397 | 0.9852 |
| `webp q75 e4` | 9,438 | 58 | 0.9780 | 42,275 | 185 | 0.9754 | 142,687 | 502 | 0.9726 |
| `webp q82 e4` | 12,641 | 56 | 0.9858 | 58,223 | 184 | 0.9834 | 199,364 | 515 | 0.9805 |
| `webp q90 e4` | 18,767 | 59 | 0.9926 | 90,005 | 174 | 0.9908 | 316,181 | 557 | 0.9885 |

For one picture with all its widths:

| Setting | Bytes | Seconds | Mean SSIM | Lowest SSIM (400 / 960 / 1920) |
|---|--:|--:|--:|--:|
| `avif q50 e4 4:4:4` | 108,270 | 6.08 | 0.9692 | 0.8613 / 0.8697 / 0.9070 |
| `avif q60 e4 4:4:4` | 169,302 | 7.51 | 0.9804 | 0.9166 / 0.9357 / 0.9313 |
| `avif q60 e4 4:2:0` | 163,295 | 5.79 | 0.9804 | 0.9157 / 0.9352 / 0.9309 |
| **`avif q60 e2 4:4:4`** | 178,633 | 1.17 | 0.9792 | 0.9105 / 0.9285 / 0.9287 |
| `avif q60 e3 4:2:0` | 166,201 | 1.54 | 0.9797 | 0.9123 / 0.9284 / 0.9288 |
| `avif q60 e2 4:2:0` | 172,768 | 1.08 | 0.9792 | 0.9102 / 0.9285 / 0.9287 |
| `avif q70 e4 4:4:4` | 240,851 | 8.60 | 0.9875 | 0.9547 / 0.9655 / 0.9533 |
| `webp q75 e4` | 173,182 | 0.60 | 0.9757 | 0.8995 / 0.9459 / 0.9113 |
| `webp q82 e4` | 239,304 | 0.61 | 0.9836 | 0.9443 / 0.9589 / 0.9349 |
| `webp q90 e4` | 373,845 | 0.64 | 0.9910 | 0.9770 / 0.9748 / 0.9667 |

**The choice: AVIF, quality 60, effort 2, chroma 4:4:4** (`tools/media/lib/format.ts`).

- AVIF at quality 60 against WebP at quality 75, which has about the same bytes (178,633 against 173,182 for one
  picture): AVIF has the higher SSIM at every width (0.9802, 0.9790, 0.9782 against 0.9780, 0.9754, 0.9726), and
  the difference grows with the width. To reach the SSIM of AVIF at quality 60, WebP needs quality 82 and 34% more
  bytes (239,304).
- Effort 4 against effort 2 at the same quality: 5% fewer bytes (169,302 against 178,633) for 6.4 times the time
  (7.51 s against 1.17 s). With tens of thousands of pictures to make on a shared Mac, effort 2 is the choice.
  Files that exist are never made again, so a later change of the effort changes new files only.
- At effort 4, quality 50 is 36% smaller than quality 60 but its lowest SSIM falls to 0.86; quality 70 costs 42%
  more bytes for 0.007 SSIM.
- Chroma 4:4:4 against 4:2:0 at effort 2: 3% more bytes. The SSIM here is measured on luma only, so it cannot
  show what 4:2:0 loses. Painted and inked objects have fine coloured edges (red and black ink on papyrus, glaze
  lines). 4:4:4 keeps them for 3%.
- One format, not two: a second format would double the files, the packs and the R2 writes. The benchmark does not
  measure which browsers read AVIF; `04-architecture.md` names AVIF as the one format.

The result file is `$EGYPT_WORK/media-work/benchmark.json`.

## 4. The derivatives

`node tools/media/derive.ts` reads the media records and makes the missing files of each one:

- the EXIF rotation is applied, the picture is converted to sRGB through its embedded colour profile, and no
  metadata is written;
- a transparent picture is put on white, because a plate must stay readable on the dark theme;
- each width is resized from the original (never from another derivative) and never enlarged;
- a picture flagged `human-remains` also gets its veil; a picture flagged `prophet-depiction` is skipped, and it
  has no `file` to make in any case;
- four pictures are in work at a time, one thread each (the rule of this Mac: at most four workers);
- a file is written as `<name>.part` and renamed when it is complete, so a stopped run leaves no half file. A
  file that exists is not made again: the run can be stopped and started at any time;
- a picture that fails is appended to `$EGYPT_WORK/media-work/derive-failed.jsonl` and the run goes on. The ingest
  tools write no media record for a picture in that file, so run the ingest again after a run with failures.
  To try the failed pictures again, delete the file.

`node tools/media/derive.ts --all met cleveland` makes the files of every usable original of the named sources
before the records exist. It is a head start for a long run; the packs still take only what the records publish.
`--workers 3` takes fewer pictures at a time (1 to 4), so that a build or a check can run beside a long run inside
the limit of four workers. `--sets bonfils,frith-egypt` makes only the media records of those Commons sets.

### The preview cards

`node tools/media/share.ts <folder of packs> …` makes the picture that a chat or a feed shows when somebody sends a link (D356): one JPEG of 1200 × 630 for
each picture that may be shown, `share/<base>.jpg`, with the whole picture on the ground of the dark theme. It reads the derivatives from the packs. After new pictures: pack them first, then make their cards, then
`node tools/media/pack.ts --family share`. The files are served as "never changes" like all media, so a card with another look needs another name. When a picture is flagged later, its card and its files leave the packs with the next `pack.ts`, but nothing leaves the bucket by itself: delete `egypt/media/share/<base>.jpg` and the files of the picture there by hand, and purge their addresses. `shareKey` in `lib/published.ts` says which pictures have one: none that is
hidden, and none of human remains. `tools/check/built.ts` stops a page that names such a card. The card of pages without a picture is `site/static/share.jpg`; `node tools/dev/share-card.ts` draws it again.

## 5. The packs and the index

The files are not in git and this Mac holds no R2 credentials. They travel as packs.

`node tools/media/pack.ts` computes, from the media records, the list of the files that must be published (the
list never comes from the folder), reads the SHA-256 of each file, plans the packs and writes them.

A pack is a plain tar file of at most 1.9 GB, `pack-0001.tar`, `pack-0002.tar`, …, in
`$EGYPT_WORK/media-packs/`. The member that holds a file has the file's key as its path (`met/546454-960.avif`).
The tar is written by the tool itself (`tools/media/lib/tar-write.ts`) so that the same files always give the same
bytes: plain `ustar` headers, mode 0644, no owner, no time, the files in the order of their keys.

The rules of the plan (`planPacks` in `tools/media/lib/pack-plan.ts`, with tests):

1. A file that is in the index, with the same hash, stays in its pack.
2. New files go into new packs, in the order of their keys. An old pack is never filled up. So when pictures are
   only added, every old pack stays the same, byte for byte, and only the new packs are uploaded to the release.
3. A file that left (its picture lost its record, or was flagged) or changed leaves its pack, and that pack is
   written again without it. A changed file counts as a new file. So every pack holds exactly the files that the
   index gives to it, and a picture that must not be shown does not stay in a release asset.
4. A pack number is never used again.

**Families.** `tools/media/lib/pack-family.ts` divides the pictures into families by the first folder of their keys. Each
family has its own prefix for the names of its packs and its own files in the index: the plates of the Description de
l'Égypte are `plates-0001.tar` and `files-plates00.jsonl`. The films, the sounds and the 3D
scans are `av-0001.tar` and `files-av00.jsonl`. `node tools/media/pack.ts --family plates` packs one family
and leaves the others as they are, so two helpers can pack at the same time. `packs.json` lists the packs of all
families (D215).

The index is in git, under `derived/media/`:

- `packs.json`: `{"v":1,"packs":[{"name":"pack-0001.tar","sha256":"…","bytes":…,"files":…}]}`
- `files-<nn>.jsonl`: one line for each file, `{"k":"met/546454-960.avif","h":"<SHA-256>","n":<bytes>,"p":"pack-0001.tar"}`,
  sorted by `k`, cut into files of at most 5 MiB.

`tools/deploy/publish-media.mjs` reads this index. `tests/media-pack-reader.test.js` writes a pack with the
writer and reads it with the publisher's reader, and reads the index in git with the publisher's loader.

Options of the pack tool: `--dry` prints the plan and changes nothing; `--verify` reads every old pack on the
disk again and compares its SHA-256 with the index; `--prune` removes the files below `$EGYPT_WORK/media/` that no
media record publishes (do not use it while the derive tool runs).

## 6. The check `licences`

`tools/check/media.ts` exports the check (run it alone with `node tools/check/media.ts`). It fails when:

- a media record has a licence class that does not allow copying, no credit, no `page` address or no source;
- an `img` points to a record that is not a media record, or to a hidden picture; or an object flagged
  `prophet-depiction` has an `img`;
- a person flagged `no-depiction` has an `img` (section 11);
- a media record flagged `prophet-depiction` has a `file`, or any file of its base is in the pack index;
- a file of a media record that is not hidden is missing from the pack index;
- a model, a film or a sound has no file to play, no words, or sound without captions (`playFaults`, section 14);
- the index has a file that no media record publishes, a key twice, keys out of order, a pack that
  `packs.json` does not list, a wrong count of files for a pack, a pack above the limit, or a bad hash.

So the order of work is fixed: a media record is committed together with the index that holds its files.

### The check `reviewed`

`tools/check/media-review.ts` holds the picture review list to the records (alone:
`node tools/check/media-review.ts`). It fails when:

- a file of the list has the wrong shape;
- an id under `flag` or `clear` is not the id of a record, a flagged picture does not carry its flag, or a cleared
  one still does; a dropped record is still there, or a picture shows a dropped object;
- a file of a hidden or dropped picture is in the pack index or, when `EGYPT_WORK` is set, in the work folder of
  the derived pictures;
- the title or the file name of a published picture has a word of human remains, or names a prophet in a scene, and
  neither the flag nor an entry under `clear` stands beside it (decision D249);
- a picture is published whose set is not under `looked`, or `looked` covers fewer pictures of the set than are
  published. The check adds up the counts; it does not judge the words of `how`.

It reads the lists of all sources, that of Commons too. The branch of the pictures had these rules for Commons a
second time in the check `licences`; they left it when the two branches met.

## 7. How to add pictures

```
node tools/media/probe.ts                  # the sizes of new originals
node tools/ingest/objects/run.ts           # or one source: node tools/ingest/objects/met.ts
node tools/ingest/wikidata.ts              # the two read each other: run both again until nothing changes
node tools/ingest/commons-media.ts         # the Commons sets named in its SETS list
node tools/media/derive.ts                 # make the missing files; read the count of failures
node tools/media/pack.ts --dry             # read the plan
node tools/media/pack.ts                   # new packs and the index
node tools/check/media.ts && node tools/check/media-review.ts && npm run check
```

Look at the new pictures before they are published, write what you saw into `schema/media-review/`, and run the
ingest tool again. When the list hides or drops a picture whose files were already made, delete those files below
`$EGYPT_WORK/media/` by name. The check `reviewed` names the files that are left of a hidden picture and of a
picture that is dropped by its own id. It cannot know the pictures of a dropped object, because they have no record
any more; the check `licences` keeps their files out of the packs.

Then commit `data/` and `derived/media/` together, and upload the new packs to the release (section 9).

A set of Commons has two more steps before the first of these commands; section 12 gives them (list the
pictures, look at every one, write the list of looks).

## 8. The numbers (24 December 2026)

**The first run, the museum pictures.** `derive.ts --all` made the files of 16,208 originals in 6,021 seconds:
45,360 files, no failure. `pack.ts --prune` then removed the 3,105 files that no media record publishes and wrote
two packs with 42,274 files.

**The second run, five sets of Commons** (Bonfils, David Roberts, Frith, Lepsius, Prisse d'Avennes), proved the
rule of the packs. 1,697 pictures took 806 seconds with four workers when 464 of them were made already. The pack
tool kept `pack-0001.tar` and `pack-0002.tar` as they were (same bytes, same SHA-256, same time on the disk) and
wrote `pack-0003.tar` with the 4,917 new files. Three of those are of one Wellcome picture that lost its
`prophet-depiction` flag when the classifier was corrected (a plate of the plant "Jacobæa").

**The third run, the picture review** (decisions D131 to D141). Pictures were hidden, left out,
unveiled and added, so files left the packs `pack-0001.tar` and `pack-0002.tar`, and both were written again (2.98 GB);
`pack-0004.tar` holds the 68 new files; `pack-0003.tar` stayed as it was.

| | Before the review | Now |
|---|--:|--:|
| Media records | 16,900 | 16,790 |
| Without files (`prophet-depiction`) | 72 | 75 |
| Pictures with files | 16,828 | 16,715 |
| With a veil (`human-remains`) | 21 | 20 |
| Files in the packs | 47,191 | 46,859 |
| Bytes of the files | 3,562,682,200 | 3,473,532,202 |

**The fourth run, the papyri of Elephantine, Islamic Cairo, the history of Cairo and the lead pictures.** `derive.ts` made
29,108 files of 10,947 originals with three workers, while other jobs used the same disks; 0 failed. (9,492 of these files
are of copies of the plates of the Description de l'Égypte, which stayed out: the plates have a tool and a family of packs of
their own.) The pack tool ran twice. The first run joined the two branches (the review of the object pictures and the first
Commons sets): `pack-0003.tar` was written again without the pictures that had left, and `pack-0005.tar` took the files that
had left the first two packs. The second run kept the five packs and wrote 2 new ones with 19,935 files
(2,457,038,848 bytes). All packs of the family "main": 66,805 files, 6,008,794,624 bytes. With the
plates: 69,504 files, 6,304,210,944 bytes.

**The fifth run, the pictures chosen by hand** (decisions D300 to D309). 71 new pictures made 183 files (`pack-0008.tar`, 18,767,872
bytes). 182 pictures left: 163 plates of Prisse d'Avennes with a word printed on them, 18 weaker copies, and one whose status in the
United States is not known. So `pack-0003.tar`, `pack-0005.tar`, `pack-0006.tar` and `pack-0007.tar` were written again. All packs of the
family "main": 66,451 files, 5,959,110,656 bytes. With the plates: 69,150 files, 6,254,526,976 bytes.

**The sixth run, the second harvest by hand.** 154 new pictures made 406 files (`pack-0009.tar`, 46,987,776 bytes). No picture left, so
no old pack was written again. All packs of the family "main": 66,857 files, 6,006,098,432 bytes. With the plates: 69,556 files,
6,301,514,752 bytes.

**The seventh run, the pictures that Wikidata names for the well-known records** (Set 36). 310 new pictures made 858 files
(`pack-0010.tar`, 82,031,616 bytes). No picture left, so no old pack was written again. All packs of the family "main": 67,715 files,
6,088,130,048 bytes. With the plates: 70,414 files, 6,383,546,368 bytes.

**The eighth run, the pictures for the subjects of Set 38 and for the pages that had none.** 399 new pictures made 1,012 files
(`pack-0011.tar`, 29,552,640 bytes, `pack-0012.tar`, 35,810,304 bytes, `pack-0013.tar`, 18,057,728 bytes, `pack-0014.tar`, 23,858,688
bytes). No picture left, so no old pack was written again. All packs of the family "main": 68,727 files, 6,195,409,408 bytes. With the
plates: 71,426 files, 6,490,825,728 bytes.

**The ninth run, the last that waited (Set 56, 27 December 2026).** 123 new pictures made 352 files (`pack-0015.tar`, 33,267,200 bytes). Two
photographs left (section 12), so `pack-0006.tar` was written again without their six files. All packs of the family "main": 69,073 files,
6,228,119,040 bytes. With the plates: 71,772 files, 6,523,535,360 bytes. The preview cards: `share-0001.tar` without two cards (31,668),
`share-0002.tar` with the 123 new ones (9,580,032 bytes).

The state in git after the ninth run:

| Source | Media records | Without files (`prophet-depiction`) | Pictures with files | With a veil | Files | Bytes |
|---|--:|--:|--:|--:|--:|--:|
| The Met (`met/`) | 13,588 | 0 | 13,588 | 10 | 38,320 | 2,543,685,934 |
| Cleveland (`cleveland/`) | 882 | 0 | 882 | 0 | 1,983 | 50,255,686 |
| The Walters (`walters/`) | 19 | 0 | 19 | 0 | 47 | 1,555,239 |
| Wellcome (`wellcome/`) | 593 | 63 | 530 | 10 | 1,597 | 365,773,325 |
| Commons, twelve sets (`commons/`) | 9,582 | 9 | 9,573 | 14 | 27,126 | 3,213,773,086 |
| The plates of the Description de l'Égypte (`description/`) | 898 | 0 | 898 | 5 | 2,699 | 293,356,187 |
| **All** | **25,562** | **72** | **25,490** | **39** | **71,772** | **6,468,399,457** |

| Width | Files | Bytes |
|---|--:|--:|
| 400 | 24,687 | 340,418,920 |
| 960 | 21,642 | 1,407,503,298 |
| 1920 | 17,053 | 3,837,011,570 |
| the width of the original, below 1920 | 8,351 | 883,449,282 |
| veil | 39 | 16,387 |

| Pack | Files | Bytes | SHA-256 |
|---|--:|--:|---|
<!-- packs:start -->
| `pack-0001.tar` | 29,272 | 1,899,122,688 | `7ef311f1afe75f25b79f777f8135c2b19372cc57940c49eef89854af97e3c701` |
| `pack-0002.tar` | 12,602 | 1,077,043,200 | `db13cd20b263e8871ca170124e764058f7964792b154dbda49ad6ce165c5ab5a` |
| `pack-0003.tar` | 1,956 | 214,940,160 | `73d2e238a108ed07bff43bc4624b1b45b6df7b6a616bdaf07c2982983fc89679` |
| `pack-0004.tar` | 68 | 15,582,720 | `f023cfd711aaea8aa205c89f5419e2a2590ad321b9211eb1f2a09e2608e0245e` |
| `pack-0005.tar` | 2,457 | 278,720,000 | `b9c92a1bff28334b5645c79499a58e44416d74f969a6302e2b6c1d3730fc60d8` |
| `pack-0006.tar` | 14,907 | 1,897,612,800 | `d4de5e07abafa822861c4d78bf5502d8dc3b6fc2f47dfbea796a40a67d7dde1b` |
| `pack-0007.tar` | 5,000 | 556,763,648 | `08f33b446267a563ccc5a55fad9c69e10d1b1465aec9a72a4f74c12b302686ef` |
| `pack-0008.tar` | 183 | 18,767,872 | `9bade1d184795fffd4dd67fd4952a3a489a80fa15767fad99ef84dcdfbce3734` |
| `pack-0009.tar` | 406 | 46,987,776 | `5529ae6997db172c91168e9fd61144070d90fe1cd82188074af2c57b0ab10600` |
| `pack-0010.tar` | 858 | 82,031,616 | `d32d46c12f545ee4390e458976840989a249c8c540497946b4aa3a9fe8a1d5ea` |
| `pack-0011.tar` | 253 | 29,552,640 | `f81b158117a42cabd8781cf9c18c8deb3f55ea62c202251cb24e81f2fe59e6d8` |
| `pack-0012.tar` | 327 | 35,810,304 | `0d03711b631e7e8e684b6d375fad2bbf4b1547bcd595fc46d8a017dd27eeea93` |
| `pack-0013.tar` | 183 | 18,057,728 | `95c58b94da01fe26948593a08d7cdfa8e40dc3f80527440f11c6339346d22362` |
| `pack-0014.tar` | 249 | 23,858,688 | `fb3964444955edf9bddce8f89dc6fb8bd66dffe1b936bc995ba4bbb39f8836dd` |
| `pack-0015.tar` | 352 | 33,267,200 | `6ea295987595d7ec28ff7fd816a76e05ea336a2bc8e9bd8f2748fb2764c7e9f2` |
| `plates-0001.tar` | 2,699 | 295,416,320 | `c88a4f6249e2d4f2b460563ddde0c9440530c6e15cdeebcd918dcb5c4e20daf1` |
<!-- packs:end -->

Checked after the third run: every pack was read again. The SHA-256 of the four tar files is that of the index;
each of the 46,859 members has the size and the hash of its line; no member belongs to a hidden or a dropped
picture.

**The pictures that were looked at** (the entries under `looked`):

| Source | Pictures with files | Looked at | Covered by the word rules alone |
|---|--:|--:|--:|
| Wellcome | 530 | all (640, with those that were then hidden or left out) | 0 |
| The Walters | 19 | all | 0 |
| The Met | 13,588 | 1,285 | 12,303 |
| Cleveland | 882 | 72 | 810 |

Every picture of Commons is looked at; their list is `commons.json` (section 12).

Sources without pictures:

- The Smithsonian: all 1,328 harvested files with a picture's name are 245-byte refusal pages. No media record.
- The Art Institute of Chicago: 64 pictures since Set 20 (section 15); its picture server refused the rest.
- Penn and the Fitzwilliam: the harvest holds text only.

## 9. The release

The pack tool uploads nothing. The packs of an index lie in the folder `media-packs/` of the work folder that the pack tool
ran with. On 24 December 2026 the packs of these families lay in three places on the build disk:

| Packs | Folder |
|---|---|
| `pack-0001.tar` to `pack-0008.tar` | `/Volumes/egypt-build/out/scratch-pictures/work/media-packs/` |
| `plates-0001.tar` | `/Volumes/egypt-build/out/plates/work/media-packs/` |
| `share-0001.tar` (before Set 56) | `/Volumes/egypt-build/out/media-packs/` |
| `av-0001.tar` | `/Volumes/egypt-build/out/media-packs/` (the packs `pack-0001` to `pack-0003` in this folder are old: never upload them) |

Before an upload, compare each pack with `derived/media/packs.json`: its size and its SHA-256. The packs of an older run can hold
pictures that must not be shown.

**A work folder can be made from the release** (D384), on any disk with about 14 GB:

```
mkdir -p $EGYPT_WORK/media $EGYPT_WORK/media-work $EGYPT_WORK/media-packs && cd $EGYPT_WORK/media-packs
gh release download media-packs --repo amado2k5/egypt-museum --pattern 'pack-*.tar'
for f in pack-*.tar; do tar -xf $f -C $EGYPT_WORK/media; done
```

Then `probe.jsonl` goes into `media-work/` (or `probe.ts` makes it again), and `derive.ts` makes only the files that are new.

The publisher downloads `https://github.com/amado2k5/egypt-museum/releases/download/media-packs/<pack name>`, so the packs must be
assets of the release with the tag `media-packs`, under their own names. A draft of this release was made on
24 December 2026 and the packs were uploaded to it:

```
gh release create media-packs --repo amado2k5/egypt-museum --draft --target main --title "Media packs" --notes "…"
gh release upload media-packs --repo amado2k5/egypt-museum <pack> …
```

The release also holds the two tile archives of the atlas (`black-land.pmtiles`, `papyrus.pmtiles`; `07-maps.md`,
section 5).

**A draft is not public, and the publisher cannot read it.** Before the first media run, publish the draft (step 3 of the
runbook in `06-hosting-and-deploy.md`, section 10):

```
gh release edit media-packs --repo amado2k5/egypt-museum --draft=false
```

After a later run that adds packs, upload only the new ones. When the pack tool says that an old pack was written again (a picture left
it), upload that pack with `--clobber`. A pack must be in the release before the commit with its index is deployed, or the
workflow `media.yml` cannot find it. A picture that is taken down leaves the release with its pack in the same way.

## 10. Not done, and known limits

- **Sets of Commons that wait.** A set enters the museum only after every one of its pictures was looked at
  (section 12). In `tools/ingest/commons-media.ts` the sets that wait are in the list `WAITING`:
<!-- waiting:start -->
  `egyptian-revolution-2011` (595 files of the harvest), `october-war-1973` (1,805 files of the harvest),
  `suez-crisis` (607 files of the harvest).
<!-- waiting:end -->
  The set `description-de-l-egypte` is in the museum by a tool of its own (`17-plates.md`).
  For each set: list its pictures and look at every one (section 12), move its name to `SETS`, run
  `node tools/ingest/commons-media.ts`, then `node tools/media/derive.ts --sets <name>`, then
  `node tools/ingest/commons-media.ts` again if a picture failed, then `node tools/media/pack.ts`,
  `node tools/check/media.ts` and `node tools/ingest/pictures.ts`. With four workers, while other jobs ran, the
  Mac made 1,233 Commons pictures in 806 seconds.
- **Lead pictures.** 2,134 titles of the list of `tools/ingest/lead-titles.ts` are not asked for yet; the harvest
  stopped when Commons answered HTTP 429 (section 12). To go on another day: `node tools/ingest/lead-titles.ts`, then
  `EGYPT_RAW=… python3 scripts/commons.py --titles $EGYPT_WORK/pictures/lead-titles.json --limit 300`,
  `node tools/media/probe.ts commons`, and the look. A new picture of the set makes `commons-media.ts` stop until its
  `looked` entry is true again.
- **The three sets wait for a reason of their own: `october-war-1973`, `suez-crisis` and `egyptian-revolution-2011`.** They
  can hold pictures of the wounded and the dead, and pictures of living people whom no caption names, and nobody
  has looked at them. They are not to be added by moving a name: their look must ask, picture by picture, whether
  the museum may show a person who is hurt, dead or alive and unnamed, and the founder's rule on human remains
  ("only where the exhibit needs them, behind a notice") decides.
- **Records whose files nobody has looked at: none.** `schema/pictures-waiting.json` is empty since 27 December 2026 (section 12). A
  new record of the first ranks without a picture goes back in there, with the files that Commons has for it, under `look`.
- The trial run of 23 December over all fourteen sets, by words alone, flagged 30 Commons pictures
  `human-remains` and 24 `prophet-depiction`, left out 64 records by the content-safety rule, and found 99 files
  that are not usable pictures. 1,540 of the
  16,373 titles are in Hebrew, Arabic, Cyrillic or Chinese letters. A set that enters the museum brings such titles; each gets
  an English one by hand (section 2).
- The flags come from words and from the picture review list. A picture that nobody looked at and whose record does
  not name what it shows is not flagged: that can be so for the 12,303 pictures of the Met and the 810 of Cleveland
  that the word rules alone cover (objects that end before 30 BCE). Every run of an
  ingest tool writes the flagged records, with the words that gave the flag, to its statistics file in
  `$EGYPT_WORK/objects/` for a person to review. For the pictures of Commons this is no longer the only reader:
  every one of them is looked at (section 12).
- The benchmark measures luma SSIM on 40 pictures of one museum. It does not measure plates with fine line work
  or how browsers decode AVIF.
- The pack tool reads every file once to hash it (about two minutes for 42,274 files) and keeps the hashes in a
  work file. A file is trusted while its size and time are the same.

## 11. People who are never shown

The rule is islam.museum's: no figurative depiction of a prophet or of a Companion of the Prophet Muhammad,
historical art included. Section 2 keeps it for a picture (`prophet-depiction`: the record stays, the file does
not). This section keeps it for a person: a person record with the flag `no-depiction` never gets a picture, and
no page shows a picture as the picture of that person. A portrait of any other person may be shown.

**Who gets the flag** is data, in `schema/no-depiction.json`, and `tools/ingest/lib/no-depiction.ts` reads it.
Three roads lead to the flag:

| Road | What is read | Set by |
|---|---|---|
| islam.museum's own marks | the role `companion`, `prophet`, `prophet-household` or `prophetic-family`; the story role `prophet-figure`, `companion` or `family-of-the-prophet`; the tag `bayt-ahl`; membership of `group/sahaba`, `group/muhajirun`, `group/ansar`, `group/ahl-al-bayt` or `group/mothers-of-the-believers`; a relation `spouse_of`, `child_of`, `sibling_of` or `converted_under` to `person/muhammad`; the theme `prophets` on a record that has no role of a later person | `tools/ingest/islam-museum.ts` |
| statements of Wikidata | occupation (P106) "prophet" (Q42857), "prophet of Islam" (Q168827) or "companions of the Prophet" (Q188711); part of (P361) "companions of the Prophet"; instance of (P31) "human biblical figure" (Q20643955) or "biblical character" (Q12405827) | `tools/ingest/wikidata.ts`, and `islam-museum.ts` for a record of islam.museum that names a Wikidata entity |
| the hand list | records named one by one, each with its id, its Wikidata id, its label and the reason | both tools |

The identifiers of the statements were read from the stored entities, not written from memory. Each one stands in
the file with the English label that the harvest gives it, and the Wikidata tool stops when a label is another
one. The check `schema` compares every entry of the hand list with the records: the record exists, has the listed
label and Wikidata id, and carries the flag.

**The theme `prophets` alone is not enough.** islam.museum puts it on two kinds of record: a figure of the stories
of the prophets, who has no role (Maryam, the wife of Pharaoh, Pharaoh, Haman), and a later scholar who wrote
about the prophets (Ibn Sayyid al-Nas, died 1334; Muhammad al-Khudari, died 1927; both have roles such as
`scholar` and `historian`). The first kind is flagged, the second is not.

**The hand list is short, and it is a judgement.** It holds a person whom no statement and no mark names, and
whom the tradition counts, or may count, among the Companions or the figures of the stories: the rule of the
brief is "when in doubt, flag". A person reviews the list in `schema/no-depiction.json`; the two tools write the
flagged people with the marks that gave the flag to `$EGYPT_WORK/no-depiction/im.json` and `wikidata.json`.

**Two tests keep a picture away, as for `prophet-depiction`** (decision D74 is the model):

1. No tool gives a flagged person a picture. The picture linker of section 13 leaves the person out, and it
   links no picture that stands in the Commons category of a flagged person to any record. The check `licences`
   reports a flagged person with an `img`, in the records and in the link file.
2. Every template takes the pictures of a record from `picturesOf` (`site/templates/parts.ts`), which gives none
   for a flagged person, and `figure` is told on whose page it stands and gives nothing there. So the page, the
   lists, the home page and the share picture of a link preview show nothing, whatever the data says.

The numbers of 24 December 2026: 39 people carry the flag, 22 of islam.museum's records and 17 records from
Wikidata. 31 have the flag from a mark or a statement and 8 from the hand list alone.

## 12. Every picture of Commons is looked at

The independent review of the objects set looked at pictures and found what words cannot find: a photograph of a
mosaic with a haloed figure, in a set whose titles name only streets and churches; and, the other way round,
ten of the twelve Commons pictures that the words had flagged were photographs of places with no figure in them.
In Islam Jesus is a prophet, so a crucifix, an icon or a mosaic of Christ, a Virgin with the Child, a Nativity,
and every scene of Moses, Aaron, Joseph, Abraham, Noah, David, Solomon or John the Baptist is a depiction of a
prophet. No title is bound to say so. So the rule is: **a picture of Commons enters the museum only after a
person looked at it.**

### The list of looks

`schema/media-review/commons.json` has four lists, one entry a line:

| List | An entry | What it does |
|---|---|---|
| `looked` | `set`, `pictures`, `how`, `at` | says that every picture of this set of the harvest was looked at, how many they were, how (the size on the contact sheet) and on which day |
| `flag` | `id`, `flag`, `why` | gives a flag that the words did not give: `prophet-depiction` or `human-remains`; only for a picture that has a record |
| `clear` | `id`, `flag`, `why` | takes away a flag that the words gave wrongly; only for a picture that has a record |
| `drop` | `id`, `why` | leaves the picture out: not of Egypt, not usable (a blank page, the back of a card), or not needed |

A picture stands in one list only. When a picture that a rule leaves out (the place words) also shows a prophet, it
has a `drop` entry whose reason says both, so that it stays out if the rule ever changes.

When in doubt whether a figure is a prophet, the picture is flagged: a hidden picture costs little, a shown one
breaks the rule. A church interior hung with icons that are too small to read is flagged for that reason.

Two tests hold the list, as decision D74 asks for flags:

1. `tools/ingest/commons-media.ts` applies it when it writes the records, and **stops without writing** when a
   set of `SETS` has no `looked` entry or a different number of pictures than the entry says. The number is the
   number of pictures of the set that the licence allows. A different number means that the harvest or a rule
   changed after the look; then the new pictures are looked at and the entry is corrected. It also stops when a
   `flag` or `clear` entry has no record, or when a `drop` entry met no picture of the sets.
2. The check `reviewed` reads the committed records and the work folder against the list (section 6).

The list has the loader of all the lists, `tools/ingest/lib/media-review.ts` (section 2).

### How to look at a set

```
node tools/ingest/commons-media.ts --list <set>     # writes $EGYPT_WORK/objects/commons-candidates-<set>.json, no record
```

The file lists every picture of the set that the licence allows, with its title, its categories, the path of the
original, the place class and the flags of the words. Make contact sheets from it (48 pictures a sheet at 200
pixels a picture, or 80 at 160, with the page id above each picture), read every sheet, and enlarge every picture that is in doubt.
Write what you find into the list, then the `looked` entry, then move the set from `WAITING` to `SETS`.

### Not of Egypt

This is a museum of Egypt. Félix Bonfils worked in Beirut, and most of the set `bonfils` shows Jerusalem, Syria,
Lebanon, Athens and Istanbul. The rule:

- `schema/commons-places.json` has two lists of place words, `egypt` and `elsewhere`. The tool reads the title
  and the categories of a picture. **A picture that names a place elsewhere and no place of Egypt is left out.**
- A picture that names both (an album "Palestine, Égypte, Grèce, Syrie"), or neither, stays until the look
  decides; a picture that the look finds to be of another country gets a `drop` entry ("not of Egypt: Damascus").
- `elsewhere` holds only names that mean one place (Jerusalem, Baalbek, Athens). A name that can mean something
  else ("Omar", "Tyre", "Jordan") is in neither list, so that the word rule never takes a picture of Egypt away
  in a later set; the look decides those.
- Nubia and Sinai count as Egypt here, as in Frith's and Bonfils's own titles.

The statistics file `$EGYPT_WORK/objects/commons-stats.json` lists every picture that the place rule left out,
with the word that did it (`notOfEgypt`), and every picture that the list dropped (`dropped`).

### The licences of Commons

`commonsLicence` in `tools/ingest/lib/commons-media.ts` gives the class:

- **"No restrictions"** is the short name of Commons for "No known copyright restrictions", the statement of a
  library or a museum on Flickr that it knows of no copyright in the picture. It is not the public domain mark,
  so it has a class of its own, `no-known-restrictions` (`schema/licences.json`). The fact `licence` and the
  caption say "No known copyright restrictions", the credit line says "no known copyright restrictions", and the
  link goes to the statement's own page. The museum copies these pictures; decision D145 says why, and
  that the founder may decide otherwise.
- **"PD Egypt" alone.** Commons holds some files as public domain on the ground of Egyptian law only (the
  category "PD Egypt" and no other ground: no "PD-old", no "PD US expired"). Such a file is public domain in
  Egypt; its status elsewhere is not checked. That is the museum's class `egypt-pd`, which is read and cited but
  never copied, so the picture gets no record. A file with a second ground stays `pd`.
- **Public domain by the law of one other country alone.** The same holds when the only grounds are the law of
  one country that is not the United States ("PD Israel", "PD-Syria", "PD France" alone, "PD China" beside
  "PD Egypt"): no record. A ground of the United States ("PD US expired", "PD-1996"), an old work ("PD-old-70",
  "PD Old", the category "Author died more than 70 years ago…"), or the author's own gift ("PD-self") makes the
  file `pd`. The list of country names is `LOCAL_PD` in `tools/ingest/lib/commons-media.ts`.
- **A word on the United States** lets such a file in (decision D306): an entry in `schema/commons-us-grounds.json` names
  the file and says why it is free there too. The word stands on the page of the picture. The tool stops at an entry for a
  file that needs none.
- **A Creative Commons licence without the number of its version** is not copied (decision D73). No harvested
  file has one today; the rule is in the code so that it holds for the next harvest.
- **A picture that an AI tool made or changed** gets no record: a title or a category with "AI-generated",
  "AI upscaler", "Upscayl", "PD-algorithm" and the like.

**The credit.** Third-party material keeps its credit. Commons has two fields: the author (`artist`) and the
credit (where the file comes from). The line was "author, licence, via Wikimedia Commons". When Commons names no
author ("Unknown author", "Unknown artist") and the licence asks for attribution (CC BY, CC BY-SA), the line now
also names whom the credit field names: "Unknown artist; credit: Mbzt 2011, CC BY 3.0, via Wikimedia Commons" (a
photograph of an ancient relief: the photographer holds the licence), "Unknown author; credit: Wellcome
Collection, CC BY 4.0, via Wikimedia Commons". A full stop that ends the author's field goes ("Frith, Francis,
photographer."), the stop of an initial stays ("Schmoranz, F.").

### The caption

The name of a file on Commons often carries the marks of a collection: a number of the Library of Congress, a camera number,
"panoramio", "(n.d.) - front - TIMEA". `tools/ingest/lib/plain-caption.ts` takes these marks away and adds nothing. When nothing is
left that says anything ("AswanHighDamSouth"), the first sentence of the description takes the place, if it is short. Pictures that end
with one and the same name get a number, in the order of their ids. A caption in `schema/english-titles.json` goes before the rule: use
it when the source does not tell what the picture shows, and look at the picture first. The name of the file stays on the record as its
source. The test `tests/plain-caption.test.ts` holds the pages to it: no caption that is a file name, and no page with one caption for
two of its pictures.

### The files of a picture that was flagged later

The derivatives are made before anyone looks. When a look flags a picture `prophet-depiction`, its files are
still below `$EGYPT_WORK/media/commons/`.

- **The packs.** `pack.ts` packs only the files that the media records publish, and a hidden record publishes
  nothing. When a picture is flagged or loses its record, the pack that held its files is written again without
  them. The check `licences` fails when a file of a hidden picture is in the index. So no flagged and no dropped
  picture has a file in a pack.
- **The local server** answers for every file of the folder, in a pack or not. `node tools/media/hidden-files.ts`
  lists the files of every Commons picture that is hidden, that the list flags `prophet-depiction` or that the
  list drops; `--remove` removes exactly those. `pack.ts --prune` removes every file that no record publishes, which is far
  more: read its list before you use it, and not while another branch still has records for those files.
- **The bucket.** The publisher (`tools/deploy/publish-media.mjs`) never deletes: a file that was uploaded
  before its picture was flagged stays in R2, and the plan only says how many such files there are. After a
  flag, delete the keys that `hidden-files.ts` printed from the bucket by hand.

### The sets in the museum

"Looked at" counts every picture of the set that was on a contact sheet, also those that a rule left out
afterwards. "The licence allows" is the number that the `looked` entry of the list holds.

<!-- sets:start -->
| Set | Looked at | Of these, the licence allows | Left out by the place words | Dropped after the look | In the museum |
|---|--:|--:|--:|--:|--:|
| `bonfils` | 1,081 | 1,070 | 772 | 66 | 232 |
| `david-roberts-egypt` | 9 | 9 | 0 | 1 | 8 |
| `egyptian-revolution-1919` | 99 | 96 | 0 | 18 | 78 |
| `egyptian-revolution-1952` | 21 | 20 | 0 | 6 | 14 |
| `elephantine-papyri` | 743 | 743 | 0 | 1 | 742 |
| `frith-egypt` | 235 | 233 | 0 | 7 | 226 |
| `history-of-cairo` | 2,776 | 2,773 | 0 | 369 | 2,404 |
| `islamic-architecture-cairo` | 4,498 | 4,498 | 0 | 256 | 4,242 |
| `lepsius-denkmaeler` | 1 | 1 | 0 | 0 | 1 |
| `prisse-d-avesnes` | 382 | 382 | 0 | 165 | 217 |
| `wikidata-leads` | 397 | 397 | 0 | 34 | 363 |
| `hand-picked` | 1,120 | 1,116 | 0 | 61 | 1,055 |
| **All** | **11,362** | **11,338** | **772** | **984** | **9,582** |
<!-- sets:end -->

**The look of the first five sets (24 December 2026).** 1,708 pictures on 39 contact sheets of 48 pictures; 31
doubtful pictures were enlarged.

- The look found 15 pictures that show, or may show, a prophet (the mosaic of the Chora church, the altars of
  Calvary, the grotto of the Nativity, the chapel of Ecce Homo, and church interiors hung with icons), and 10
  photographs of places that the words had flagged for nothing. All 25 are of Jerusalem, Bethlehem, Damascus or
  Istanbul, so none of them is in the museum. The 15 stand under `drop` with both reasons, so that they stay out
  if the place rule ever changes; the 10 have no entry.
- Two pictures of the museum are hidden: David Roberts's "The Israelites Leaving Egypt" in two files (the words
  flagged them; the look kept the flag, because the scene is the story of Moses). Two are veiled as human
  remains: Bonfils's "Mumienhändler" in two files.
- 3 pictures left as `egypt-pd`, 9 as public domain in Israel or Lebanon only, 1 as changed by an AI tool (an
  "Upscayl" copy); 33 pictures have the class `no-known-restrictions`; 12 credit lines now name whom the file
  credits.
- 48 files of 16 pictures were removed from `$EGYPT_WORK/media/commons/` (45 with `hidden-files.ts --remove`,
  3 of `commons/95205274` by name). The files of the other pictures that left stay on the disk until the branch
  of the museums' catalogues, which still has records for them, is merged with this one.
- The pack tool kept `pack-0001.tar` and `pack-0002.tar` and wrote `pack-0003.tar` again without the 2,449 files
  that left: 2,468 files, 281,148,928 bytes, SHA-256
  `c7ea2b7eeb2d4b0a6fa099b90836094f3934c4f77ba01efb7a86837e14f45a5c`.

**The revolutions of 1919 and 1952 (24 December 2026).** 120 pictures on four contact sheets, 9 enlarged. Most
pictures that the harvest holds for these two sets are press photographs that Commons keeps as public domain in
Egypt only: 182 of them left by that rule before the look, and 6 more as public domain in France, India, Syria
or China only. No picture shows a prophet, and none shows the dead or the wounded. 23 pictures got a `drop` entry:

- 8 that are not of Egypt or not of the event (London, Tunis, Geneva, a sculpture by Rodin that Commons files
  under the wrong Dusé, a protest of 2011);
- 8 whose licence cannot be what the file page says: a studio portrait of the 1930s, photographs of 1942 and of
  the 1950s and a magazine cover of 1936 that their uploaders give as their own work or as CC0, and two whose
  ground "the author died seventy years ago" cannot hold for a picture of 1956 or for an undated portrait;
- 7 that the museum does not need: two close views of the bronze figure with a bare torso at the foot of the
  monument to Saad Zaghloul (in doubt: left out), a street festival with living people whom no caption names, a
  heap of rubbish, a printed banner, a drain cover, and a picture whose title is keyboard noise.

The licence was judged only where the look made the doubt plain. Nobody checked the licence of every picture
against its source.

**The papyri of Elephantine (24 December 2026).** 743 pictures on ten sheets of 80; nearly all are fragments with
writing. One is flagged `prophet-depiction` in doubt, one left.

**The two large sets (24 December 2026).** 7,274 pictures on 92 contact sheets of 80 pictures, 160 pixels a
picture; 136 doubtful ones were enlarged to 170 to 530 pixels. 618 pictures got a `drop` entry, 5 a flag; 9 have a `clear`
entry, because a word of their title asked for a flag for nothing.

- **Islamic Cairo** (`islamic-architecture-cairo`, 253 left out). Most of what left are close pictures of living
  people and of children whom no caption names (133), and pictures whose subject is a modern work of art, a poster or
  a board of photographs, where the maker's rights may still stand (49). Three pictures of the military museum in the
  Citadel are flagged in doubt: two of a statue of a commander without a readable label, and one of a painted battle.
  Sixteen pictures left only when the links were read (section 13): ten photographs of a model of the Mevlevi house
  of Cairo in the garden of a museum in Konya, five pictures that are black, and one of the mosque of Sayyida
  Ruqayya in Damascus, which Commons files under the shrine in Cairo.
- **History of Cairo** (`history-of-cairo`, 365 left out). The harvest took everything below the category: news
  pictures of the visits of politicians (72), a training course and conferences (95), the backs of postcards and the
  covers of card sets (57), the "Rue du Caire" of the exhibition of 1889 in Paris (38, not of Egypt), scans that lie
  on their side (21), close pictures of living people and of children (37). A picture of a hanged man and one of
  naked prisoners of war are not shown. Two church interiors are flagged: in the apse sits a figure that is very
  likely Christ; the words flagged a painting of Joseph in Heliopolis. Twelve pictures of mummies have the veil.

The set `description-de-l-egypte` was looked at here too (3,335 pictures on 42 sheets, 108 enlarged) before the plates came
into the museum by their own tool. `17-plates.md`, section 7, compares the two looks.

**The lead pictures (24 December 2026).** The set `wikidata-leads` is not a category of Commons. Its files were
asked for by name: each is the image statement (P18) of a record that had no picture. `tools/ingest/lead-titles.ts`
writes the list, the most important records first, and `scripts/commons.py --titles` harvests it, one request a
second, and stops at the first error. Of the 2,546 titles 412 were handled: 406 files came, 6 have no licence that
the museum copies. Then Commons answered "too many requests" (HTTP 429), and the harvest ended there: 2,134 titles
are left, 70 of them for records of the first rank. 397 pictures pass the licence rules. They were looked at on nine
contact sheets, each beside the record that asked for it, and 40 were enlarged. 34 are left out: 10 modern statues,
memorials and murals, 6 modern icons and copies without a maker, 3 montages, and 15 for other reasons. One is an
icon of Mary of Egypt that shows the infant Jesus in a corner scene; at 220 pixels nobody would see it. 8 image
statements of Wikidata are wrong for the record (a coin of another queen, a temple of another town); the pictures
stay and the links are refused in `schema/picture-links.json`. An image statement is a statement, not a proof.

**The pictures chosen by hand (24 December 2026).** The set `hand-picked` is no category either. Each file was chosen by a
person for one record: the people, events and monuments of the first rank (`schema/first-rank.json`), and places whose
page opened with a map or with the picture of another page. A person of our time has a photograph with its date; a sultan
has his coin, his building or a book; a king has a statue that the source names. 78 files came before Commons answered
HTTP 429. All were looked at as small pictures before the harvest and twice
from the original after it. 9 were dropped: two of them show the dead, and one icon shows the hand of God in a cloud, which
nobody saw at 240 pixels. So a painting with a holy scene, and a photograph of a church, is looked at in at least 800 pixels.

The other 162 came the same afternoon with `--pause 6`, and Commons refused none. Each was looked at again from the original, beside the
record that asked for it. 8 were dropped: three battle pictures (dead, wounded or drowning men), a gate whose small mosaic shows the
flight into Egypt with the child Jesus, an apse with the Virgin and the child, a print with a naked man, and two photographs whose
statement on the licence is wrong or empty. All eight had passed the look at the small picture. Seven captions were changed after
the look: a painting that Commons calls a Mongol siege tells, by its own text, of a siege in Sistan in 393 AH.

353 more came the same evening (Set 36). They are the pictures that Wikidata names for monuments, museums, subjects, groups, works,
states and events of the first two ranks, and 11 that a small search found where the named picture could not be used. Commons
refused none. Each was looked at beside its record, and about 60 of them large. 310 came in. 41 were dropped after the look (the dead
or human remains, a holy person, a modern work of art, a living private person, the wrong subject, a doubtful licence), and 2 have a
licence that the museum does not take. The rules D338 to D340 say how a museum, a new building and a tomb without a photograph are shown.

**The last that waited (Set 56, 27 December 2026).** `look` held 256 files for 170 records of the first ranks, most of them towns, oases,
lakes and governorates with only a map. Each was looked at as a small picture beside its record, and 190 were chosen. Commons gave them at
one request in six seconds without a refusal. 63 of the 190 were in another set of the harvest already, and 56 of those in the museum:
they had a record, and nobody had tied them to this place. 40 doubtful ones were looked at from the original. What the look and the
tool then stopped:

- a photograph of a street with living people close by, whom no caption names;
- a "drawing of 1895" on which somebody had written words of our own time;
- an engraving that Commons calls the baths of Alexandria in Egypt: the print itself says Alexandria Troas, a town in today's Turkey.
  **Read what stands on the picture before what stands under it**;
- an aerial view that its page puts under "AI upscaler" (the rule of the licence step refuses those);
- two squares with a modern monument, refused already in an earlier set (the rights of the sculptor);
- four plates of the Description de l'Égypte, which the museum has from its own tool: the places now show the records of the plates.

Two photographs of a Slovenian collection (the Azhar mosque, the obelisk of Heliopolis, "between 1920 and 1950") left the museum in the
same run. Commons calls them free by the law of Slovenia alone, and since 26 December the licence step asks what holds elsewhere; nobody
knows when they were made or first printed. The portrait of Lady Evelyn Herbert stays: it was printed on 19 May 1923, and the list
`schema/commons-us-grounds.json` says so.

Two pictures of the first harvest come from sets that wait (`suez-crisis`, `egyptian-revolution-2011`):
a picture chosen by hand may leave such a set alone.

When pictures wait again:

```
python3 scripts/commons.py --titles schema/pictures-waiting.json --set hand-picked --pause 6   # stops at the first refusal
node tools/media/probe.ts commons
node tools/ingest/pictures-waiting.ts          # moves the entries whose file came into the lists by hand
node tools/ingest/commons-media.ts --list hand-picked
```

Look at every new file, correct the number in the `looked` entry of `hand-picked`, run `commons-media.ts` without
`--list`, and go on as section 7 says. For records under `look`, look first and choose: an entry moves from `look` to
`chosen` with a reason and, where the title says little, a caption.

## 13. The picture linker: pictures for places, monuments, museums, people, states, events and works

A media record of Commons has no edge, so until now only museum objects had pictures. `tools/ingest/pictures.ts`
gives the records of seven classes (`event`, `holder`, `monument`, `person`, `place`, `state`, `work`) the pictures that
belong to them. Run it after every run of `commons-media.ts`:

```
node tools/ingest/pictures.ts --dry    # the counts, nothing written
node tools/ingest/pictures.ts          # writes derived/pictures/<class>.jsonl
```

**Three rules link a picture to a record**, and all rest on statements that other people made and that the museum
already holds:

1. the file name of the picture is the record's image statement on Wikidata (P18);
2. one of the picture's categories on Commons is the record's Commons category on Wikidata (P373). This rule
   does not hold for people: the category of a person holds everything about the person, and a picture "of" a
   person must be the one that Wikidata names. Nor does it hold for a museum or a library (`holder`): the category of a museum
   holds everything that stands in it;
3. a record that the first two rules leave without a picture, and that has none of its own, gets **one plate of the Description
   de l'Égypte** as its lead picture: a plate whose record says that it shows the record (`depicts`, `17-plates.md`, section 3), else
   a plate that Commons files under the record's category. A plate with one view comes first, then one that has a view among its drawings,
   then a detail; a plan or a map comes last. A plate with human remains is never taken, and a person or a museum never gets a plate. The
   other plates of a record stand on its page under "Early pictures", and not in the links.

A record of the Wikidata ingest carries the two statements in `x.p18` and `x.commonscat`. A record of
islam.museum carries neither; for it the tool reads P18 and P373 of the record's Wikidata entity from the
compact work file `$EGYPT_WORK/wd/compact.jsonl`.

**A person can give a picture first** (the list `add` of `schema/picture-links.json`): any picture of the museum, with
the reason that ties it to the record. This is how a person or an event that Wikidata gives no image statement gets
one, and how a coin stands for a sultan. The picture leads the page. The list `none` names the records of the first
rank for which no free picture was found, each with its reason (decision D300).

**The order.** A picture that a person chose leads (the list `lead` of `schema/picture-links.json`, with a reason;
only a picture that the rules give the record can be chosen). Else the picture of the image statement leads. The
pictures of the category follow, the largest original first, and the id decides a tie; of one series (names that
differ only in their numbers) three pictures come first and the others after the pictures of other makers; a map or
a plan comes last, and leads only when the record has nothing else (D303). A picture flagged `human-remains` goes to the end and never leads; a record whose pictures all
show human remains gets none. At most 12 pictures a record (`MAX_PICTURES`).

**One picture leads one page** (D302). When two records would open with the same picture, a choice by hand
counts first, and then the more important record. The other takes its next picture. A record that has several moves on when
that gives another record its only one. A page that still has none has no lead picture.

**Never linked:**

- a picture flagged `prophet-depiction`;
- any picture to a person flagged `no-depiction`; and a picture that is the image statement of such a person, or
  stands in the person's category, is linked to no record at all;
- a picture to an event or a work whose name is a scene of a prophet;
- the back of a card or a print (the categories "Reverses", "Versos");
- anything by a category that names a class of things ("Mosques in Egypt"): Wikidata gives such a category to some
  single mosques, and it would link any mosque to them;
- the second copy of a picture among the pictures of one record: a file with the same size and the same
  fingerprint as an earlier one (two uploads of one scan), and a cropped copy of a file that is there. The
  fingerprint is 64 bits, read from a grey copy of 9 by 8 pixels of the smallest derivative; the tool keeps the
  fingerprints in `derived/picture-prints.json`. Two uploads of one plate differ in 0 to 7 bits, two
  different pictures of one size in 16 or more; the limit is 10 (`SAME_PRINT`). A first rule compared the
  descriptions, and called eight photographs of one street, with one caption and from one camera, copies of
  each other. When a picture has no fingerprint there and its derivative is not on the disk, the tool stops;
- a link that a person looked at and refused, in `schema/picture-links.json`: a category also holds pictures
  that do not show the thing itself (the title page of an album, a view of the neighbouring temple). An entry
  names the record, the picture (`img`) and the reason; the picture stays in the museum and may belong to other records.
  An entry with `cat` in place of `img` refuses the whole category for this record, except the pictures under `but`:
  the category of the house next door, or a name that Commons uses loosely ("Old Cairo" stands for any old street).

**Where the links live.** One line a record in `derived/pictures/<class>.jsonl`, sorted by id:
`{"id":"monument/kv2","img":["media/commons-20098846"],"by":["category"]}`; `by` names the rule of each picture (`hand`, `p18`, `category`,
`plate`). The links are not written into the shards of `data/`: a shard belongs to the one tool that writes it, and the
records of islam.museum are read-only copies (decision D147). `load()` in `site/lib/store.ts` reads the
files and adds the pictures to the record's `img`, after the pictures that the record has of its own. The
templates need no change: the first picture is the lead picture of the page, the others are the gallery, lazy.

**The check `licences`** reads the link files too. It fails when a line names a record that does not exist, a
class that gets no pictures, a person flagged `no-depiction`, a picture that is not a media record, a picture
flagged `prophet-depiction`, a lead picture flagged `human-remains`, more than 12 pictures, a picture twice, a
link or a category that `schema/picture-links.json` refuses, or when a file is not sorted. It also fails when an entry of
`schema/picture-links.json` names a record that is gone: two records of one mosque were joined, the refusals of the one that went
refused nothing any more, and two refused pictures came back.
For the first rank it asks one thing more: every person, event and monument of `schema/first-rank.json` has a picture,
or an entry under `none`, or waits in `schema/pictures-waiting.json` (section 12), or is a person who is never shown
(section 11).

The tool writes its counts, and every record that a rule left without pictures, to
`$EGYPT_WORK/pictures/link-stats.json`.

### An object, a god, a subject and a group: by hand only

A god, a subject or a group gets a picture only from the list `add` (D334): a Commons category such as "Papyrus" holds anything at
all, and no rule can tell the good example. The list names a thing of the museum: Osiris a bronze statuette, the page on faience the
blue hippopotamus, the page on the vizier the statue of one. The picture may lead the page of the thing and one such page, never two
such pages. A subject without a fitting picture has none; a picture that only comes near it (a café for the Arabic of Egypt) is no example.

An object shows the pictures of its museum. Some famous objects came from Wikidata without one: the Narmer Palette, the bust of
Nefertiti, the Merneptah Stele. The list `add` of `schema/picture-links.json` may give such an object a picture that the museum already
holds (`derived/pictures/object.jsonl`). No rule links an object by itself, and the rule "one picture leads one page" does not count
an object: the picture of a statue may lead the page of the statue and the page of the king.

A picture of a thing may also stand for a place or a tomb: the statue that was found at Lisht leads the page of Lisht, which showed a map
before. The record of the object says where it was found; the list says why the picture was chosen.

### The numbers of 27 December 2026

<!-- links:start -->
9,582 pictures of Commons and 25,383 records with an image statement, a category, a Wikidata entity or a picture given by hand (27 December
2026). 1,874 records get 3,181 picture links: 612 people, 467 monuments, 312 places, 120 subjects, 99 events, 89 gods, 73 states, 38 museums and
libraries, 31 works, 22 groups, 11 objects. 1,310 links come from the category, 1,009 from the image statement, 833 were given by hand
and 29 are plates. 144 second copies were not linked, 3,047 pictures were beyond the twelve of their record, 9 pictures are flagged
`prophet-depiction`, and 81 links are refused by the list.
<!-- links:end -->

Every one of the 111 links that the rules first gave for the five sets was looked at on a contact sheet, and so
were the 48 links that the sets of the two revolutions added; the look gave the 6 refusals of
`schema/picture-links.json`.

**The look at the links.** Every link of today was read beside its record, on contact sheets with the id of the record
above each picture: first the lead picture of every record, then a random sample of 140 pictures of the galleries, then
all the others, and then what came in the place of the refused ones. In the sample 8 of 140 links were wrong, and of 3 it
was hard to say; so the look did not end with the sample. Of the 277 lead pictures that no image statement of the lead
harvest had brought, 15 were wrong or a bad choice. The 75 plates that the third rule first gave were looked at too; 2 were
refused (a plate that names a town and shows only its map or its neighbour). When the records of the
rulers and the repaired joins came in, 60 more links were read: 4 were refused and 3 lead pictures were chosen by hand.
`schema/picture-links.json` refuses 79 links and, for 6 records, a whole category. The causes, the most frequent first:

- the photographer filed the picture under the place of the walk, not under the thing in it: the category "Fustat" holds
  about 200 pictures of the mosques of al-Hakim, al-Azhar and al-Muayyad;
- the picture shows something in the building, and not the building: a dance show, a reader, pigeons;
- the name is older or wider than the record: the obelisk of ancient Heliopolis in the category of the modern quarter;
- Wikidata gives the record the category of its neighbour, or of the city around it.

For 15 records the largest picture was true but a poor first picture (a street sign, a window grille, people at prayer);
their lead picture was chosen by hand.

## 14. Film, sound and shapes

Added on 24 December 2026. The exhibit is at `/collection/film-sound-shapes/`: 16 films, 6 sounds and 20 stone
vessels that a visitor can turn. Each film and sound has a page below that address. Each vessel is an object with its
own object page. The decisions are D200 to D209 in `decisions.md`.

### The record

A media record can have the kind `model`, `film` or `sound`. It then has a field `play`, beside the picture in `file`:

```json
{"id":"media/suez-canal-seized","kind":"film",
 "file":{"base":"film/suez-canal-seized","w":[400,640],"ow":640,"oh":480,"fmt":"avif"},
 "play":{"key":"film/suez-canal-seized.mp4","n":3024921,"w":640,"h":480,"dur":40.8,"captions":["en"]}}
```

| Kind | The one file type | `file` (the still) | Words that the check asks for |
|---|---|---|---|
| `model` | `.glb` | must be there | none; the vessel page has them |
| `film` | `.mp4` (H.264 and AAC, at most 960 wide) | must be there | `x.seen`; captions, unless `x.silent` is true |
| `sound` | `.m4a` (AAC) | none | `x.heard`; captions when somebody speaks |

- `play.key` is the address below `/media/`. The files there are kept for a year by browsers. So a file that
  changes needs a new key. A key must not end like a picture (`-960.mp4`): the pack tool reads that end as a width.
- `x.ground` says in one or two sentences why the museum may show the piece. The check refuses a film or a sound without it.
- The rule "only a picture has widths, only these three kinds have a file to play" is in `playFaults` in
  `tools/check/media.ts`. `publishedKeys` in `tools/media/lib/published.ts` gives the pack tool the file of `play` too.

### The words

The words of the exhibit are in `schema/film-sound-shapes.json`. The captions are in
`content/en/av/<slug>.<language>.vtt`. One caption file has three uses: the browser shows it, the page prints it as
the transcript, and the check reads it. The build writes the captions to `/assets/captions/`, not to `/media/`, so
that a corrected caption is seen at once.

How the captions were made: two speech models (`tools/media/transcribe.py`) wrote a draft on this Mac. The places
where the two do not agree were heard again in short pieces, and compared with a text of the source where there is
one. `[unclear]` stands where the words stayed unclear. The descriptions "What is seen" come from single frames of the
**finished** file, and from what the source says. The descriptions "What is heard" come from the source and from a
program that names sounds. An AI model wrote all of them, and each page says so. **No person has checked them.**

### The tools

```
scripts/film_sound.py                 fetches the originals → film/opus-1/, sound/opus-1/ on the harvest drive
uv run tools/media/models.py          the small models, the big still pictures, the numbers → media/petrie/, media-work/petrie/
node tools/media/av.ts                the films, the sounds and all stills → media/film/, media/sound/, media-work/
uv run tools/media/transcribe.py      a draft of the captions of one piece
node tools/ingest/objects/run.ts petrie   the vessels → data/object/petrie-00.jsonl, data/media/petrie-00.jsonl
node tools/ingest/film-sound.ts       the films and sounds → data/media/film-sound-00.jsonl
```

To add a piece: name its file in `scripts/countries/egypt-film-sound.json` and fetch it; write the piece in
`schema/film-sound-shapes.json` (`ground` first); run `av.ts <slug>`; write the captions; look at frames of the
finished file and write `seen` or `heard`; run `film-sound.ts`; then the pack tool and the checks.

### The numbers

| | Pieces | Bytes to play | |
|---|---|---|---|
| Films and sounds | 16 and 6 | 151,023,082 | 44 minutes |
| Vessels | 20 | 10,045,620 | 487 to 574 kB each; about 40,000 triangles instead of 494,143 to 2,349,245 |

The distance between a small model and its scan is measured in both directions. In the worst of the 20 models, 95 of 100
measured points lie within 0.024 mm, and the largest distance is 0.42 mm. Each vessel page gives its own numbers.

### The viewer

`site/scripts/model.js` (11.1 kB, no library) draws a model with WebGL. It loads only on a page that has a model, and
the model loads only when the visitor asks for it. Without JavaScript, or without WebGL, the page keeps the picture
and the link to the file. It draws only after an input, so nothing moves by itself. The mouse wheel and a finger that
moves up or down scroll the page as always.

A device can take the drawing away while the page is open ("context lost"), and give it back. The viewer then draws again. This
happened once in a test in WebKit while the Mac was busy: the first version of the viewer gave up and could not start again.

### What was left out

**Two sets of vessel scans.** The 11 scans of December 2025 (Zenodo 24487867) have no catalogue data: nobody can say
what they show. The eight "ME" vessels (Zenodo 24487877) have no find-place and no owner in the deposit. The museum does
not show an object from Egypt whose owner and origin it cannot name. Both sets can come when the makers add the data.

**Films and sounds, by reason:**

- *The right is not proven.* The Movietone film of Suez, outtakes of "The March of Time", films of the Ford company, GM's
  "Around the World" (1927), the reel "Gifts of Friendship", reels whose maker is not named (111-ADC-773 and the Armat
  reel), reel 111-ADC-3372 (the archive says that it may be restricted), a British Pathé film of Ismailia in 1952, the
  excavation film of the Metropolitan Museum (no date), songs of the 1930s on Berlin and Parlophone records, "Ala fi
  sabil Allah" by Sayed el-Safti (no proven date), "Walla zaman ya selahy" and "Islami ya Misr" (a work whose author or
  performer is not named or is still protected), radio recordings of Mustafa el-Nahhas, Naguib el-Rihani and Gamal Abdel
  Nasser, a recording of the epic al-Sira al-Hilaliyya, and compilations by the Soviet Union and by the CIA that use
  the films of others. A mark "public domain" that an uploader chose is not a ground.
- *What it shows.* Dead or wounded people (Ismailia 1952; El Alamein 1942, F07021). A listed organisation (Nasser's
  speech on it). Private people filmed close ("Cairo Wakes Up", "Chaos in Cairo", a clip on the history of Cairo).
- *Recitation of the Qur'an.* All recordings of al-Minshawi and of Umm Kulthum's recitation; and President Obama's speech in
  Cairo (2009), which quotes the Qur'an. The recording "Evening over Aswan" too: nobody here could say what is heard.
- *Not Egypt, or not certain.* A film of Nubia in colour (1911, Wadi Halfa), a camel caravan (Jerusalem), travel films
  without a named place, and the newsreel of 24 July 1958 (most of it is not about Egypt).
- *Enough of the same kind.* More streets of Cairo, Luxor and Alexandria from Radio Aporee, more short films of Lake Burullus and
  Alexandria, and President Sadat's arrival at Camp David on 5 September 1978.
- *Recordings of one word* that were made for a dictionary.

### Not done, and known limits

- **No spoken description.** WCAG 2.2 AA asks for one in films with sound (success criterion 1.2.5). The museum gives
  the description as text on the page and as a `descriptions` track. Browsers do not speak such a track by
  themselves. So the exhibit does not claim that it meets 1.2.5; the page says that there is no spoken description yet.
- No person has checked the captions, the translation from German, and the descriptions.
- The 131 files of the exhibit (89 pictures, 20 models, 16 films, 6 sounds) are in the pack `av-0001.tar`, a family of its own
  (section 5). A new or changed film needs `node tools/media/pack.ts --family av`; until then the check `licences` names it.
- `riq-rhythm` leads to no record: the museum has no record of the riq.
- "In the public domain" for a work of the United States Government is stated for the United States, and each page says so.

The number is small because the first sets are sets of photographers, not of places: the large sets (Islamic
Cairo, the history of Cairo, the Description de l'Égypte) wait for their look (section 10), and the lead
pictures of Wikidata's image statements are not harvested yet.

## 15. The objects of later Egypt (the family `later`)

The first harvests of the museums took their Egyptian departments. The things that Egypt made after the pharaohs are in other
departments, so the chapters from the Umayyads to the Ottomans had almost no picture. Set 20 brought them in
(decisions D250 to D256).

### The harvest

`scripts/later_objects.py` has one job for each step. It names itself `islam.museum research (https://islam.museum)`, keeps every answer and
writes each file into the manifest through `scripts/common.py`. A job that is started again takes only what is missing.

| Job | What it does | Where the files lie (below the harvest folder) |
|---|---|---|
| `met-select` | reads the open-access file `MetObjects.csv` and lists the works of every department but Egyptian Art that were made in, found in or attributed to Egypt, or photographed there | `met-open-access/openaccess-csv/`, `met-open-access/later-objectIDs.json` |
| `met-records` | the record of each number from the collection API, 1.25 requests a second | `met-open-access/metadata-later/` |
| `met-images` | the main picture of each record that the museum marks as public domain | `met-open-access/images-later/` |
| `cleveland` | the CC0 works of Egypt that the first harvest left out, with their pictures | `cleveland-open-access/metadata-later/`, `images-later/` |
| `aic-records` | the works of Egypt that the search of the Art Institute of Chicago had cut off at 1,000 | `museums/aic/metadata-later/` |
| `aic-images` | the pictures of its public-domain works, until the server refused | `museums/aic/images/` |

What each server said:

- **The Met** answered 403 after about 80 requests in a short time. At 1.25 requests a second it answered to the end. 14 numbers of the open-access file
  are no longer in the API (404); they have no record here.
- **Cleveland** answered every request.
- **Chicago** gave the records. Its picture server gave 65 pictures and then refused three requests in a row. The harvest ended there, and nobody should start
  it again without asking the museum. 
- **The Smithsonian** was not asked again; it had refused before.

### How the records are read

The mappers are `tools/ingest/objects/met-later.ts` and `cleveland-later.ts`; `aic.ts` reads both harvests of Chicago. They use the common part
`lib.ts` as every other museum does, with four new fields: `span` (dates that the mapper has read itself), `rulers`, `shows` (the monument on a photograph)
and `shard`. New parts of the library, each with tests: `later-date.ts` (dates), `later-rulers.ts` (rulers, by name and year), `photograph-places.ts` (what a
photograph shows), `object-importance.ts` (the list by hand). The places and the culture of a work of the Met come from the open-access file, because the API
gives only one place when the museum names two (46 works).

An object keeps the id of its museum (`object/met-447000`). Its picture is `media/later-met-447000` with the base `later/met-447000`: the folder `later`
is what makes the family of packs. The one English title of an object holds for its picture too (`titleOf` in `english-titles.ts`).

### The review

Every picture was looked at: `schema/media-review/later.json`. The Coptic textiles needed the most care. Their small figures often follow the scheme of the story of
Joseph or of the childhood of Jesus, and the catalogue says "Textile fragment". Where a prophet, or Mary with the Child, cannot be ruled out, the entry says so and
the picture is not made. The words of the record found 17 of the 40 hidden pictures; the look found the others.

### The numbers of 24 December 2026

| Chapter | New records | the Met | Cleveland | Chicago | New shown pictures | the Met | Cleveland | Chicago | Objects with a picture before | now |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Before writing | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 6 | 544 | 550 |
| Early Dynastic Egypt | 2 | 0 | 0 | 2 | 3 | 0 | 0 | 3 | 273 | 276 |
| The Old Kingdom | 6 | 0 | 0 | 6 | 4 | 0 | 0 | 4 | 296 | 305 |
| The First Intermediate Period | 2 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 158 | 158 |
| The Middle Kingdom | 23 | 0 | 1 | 22 | 7 | 0 | 1 | 6 | 3,237 | 3,244 |
| The Second Intermediate Period | 11 | 0 | 0 | 11 | 0 | 0 | 0 | 0 | 471 | 471 |
| The New Kingdom | 75 | 0 | 9 | 66 | 26 | 0 | 9 | 17 | 5,907 | 5,933 |
| The Third Intermediate Period | 34 | 0 | 0 | 34 | 3 | 0 | 0 | 3 | 1,335 | 1,339 |
| The Late Period | 17 | 0 | 0 | 17 | 10 | 0 | 0 | 10 | 2,018 | 2,030 |
| Ptolemaic Egypt | 16 | 0 | 6 | 10 | 13 | 0 | 6 | 7 | 1,281 | 1,295 |
| Roman Egypt | 628 | 598 | 5 | 25 | 594 | 585 | 5 | 4 | 779 | 1,373 |
| Byzantine and Coptic Egypt | 3,036 | 2,859 | 149 | 28 | 2,951 | 2,804 | 146 | 1 | 12 | 2,970 |
| The Arab conquest and the Rashidun | 58 | 58 | 0 | 0 | 48 | 48 | 0 | 0 | 0 | 48 |
| Umayyad Egypt | 223 | 157 | 66 | 0 | 207 | 141 | 66 | 0 | 0 | 207 |
| Abbasid Egypt | 240 | 165 | 75 | 0 | 228 | 160 | 68 | 0 | 8 | 258 |
| The Tulunids | 68 | 58 | 9 | 1 | 67 | 58 | 9 | 0 | 1 | 76 |
| The Ikhshidids | 96 | 87 | 8 | 1 | 94 | 86 | 8 | 0 | 1 | 95 |
| The Fatimids | 609 | 488 | 95 | 26 | 538 | 445 | 93 | 0 | 3 | 541 |
| The Ayyubids | 24 | 18 | 5 | 1 | 22 | 17 | 5 | 0 | 0 | 22 |
| The Bahri Mamluks | 423 | 380 | 35 | 8 | 374 | 337 | 35 | 2 | 0 | 374 |
| The Burji Mamluks | 614 | 610 | 3 | 1 | 589 | 587 | 2 | 0 | 0 | 627 |
| Ottoman Egypt | 59 | 59 | 0 | 0 | 55 | 55 | 0 | 0 | 12 | 67 |
| The French expedition | 3 | 3 | 0 | 0 | 2 | 2 | 0 | 0 | 3 | 5 |
| Muhammad Ali and his successors | 470 | 470 | 0 | 0 | 395 | 395 | 0 | 0 | 148 | 543 |
| The Khedivate | 234 | 232 | 0 | 2 | 37 | 36 | 0 | 1 | 42 | 79 |
| The British occupation | 47 | 40 | 2 | 5 | 10 | 8 | 2 | 0 | 33 | 43 |
| The Kingdom of Egypt | 29 | 23 | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 |
| The Republic under Nasser | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| The Republic under Sadat and Mubarak | 14 | 10 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 |
| Egypt today | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| (no chapter) | 34 | 21 | 12 | 1 | 26 | 16 | 10 | 0 | 263 | 289 |
| **All** | 7,105 | 6,346 | 480 | 279 | 6,309 | 5,780 | 465 | 64 |  |  |

"Objects with a picture" counts the objects of all museums that a page may show, before and after this set. An object that belongs to two
chapters counts in both, and "All" counts each object once. The Kingdom of Egypt and the chapters after it have 53 new records and no picture: the works are still in
copyright, or the museum does not mark them as public domain.

40 new objects are hidden under the prophet rule (31 of the Met, 9 of Cleveland). Two photographs of children without clothes, and one painted
nude, have a record and no picture.

The packs are `later-0001.tar` (1,899,723,264 bytes, 14,671 files) and `later-0002.tar` (285,274,112 bytes, 3,043 files); their hashes are in
`derived/media/packs.json`. They were made in the work folder of this set, not on the LaCie: whoever publishes the media copies them beside the other packs
first, and the release needs them before a site with these records goes out (section 9).
