# 13 · Media: pictures, derivatives and packs

Written 23 December 2026, with the first run of the pipeline. The plan this document carries out is in
`04-architecture.md`, section 7d. The other end of the packs (the upload to R2) is in `06-hosting-and-deploy.md`.
Every number here comes from a run on this Mac; section 8 gives the numbers of the first run. Section 14 is about
the files that are not pictures: 3D models, films and sounds.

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
- The first picture of an object is the object's `img`.

Two flags change what happens to a picture. Both come from the tested text classifiers in
`tools/ingest/lib/flags.ts`.

| Flag | The record | The files |
|---|---|---|
| `human-remains` | as above | the widths, and `/media/<base>-veil.avif`: 64 pixels wide, blurred (sigma 5). The page shows the veil behind a notice until the visitor chooses to look |
| `prophet-depiction` | the record is kept with the flag, **without `file`**; the base is in `x.base`. The object keeps its record and its text and has no `img` | none. The picture is not derived, not packed and not shown |

The rule for the second flag is islam.museum's: no figurative depiction of a prophet or of a Companion of the
Prophet Muhammad is ever shown, historical art included. When the classifier is in doubt, it flags.

### Pictures of Wikimedia Commons

`tools/ingest/commons-media.ts` writes one media record for each harvested picture of the sets named in its `SETS`
list, from the sidecar file that the harvest wrote beside the picture:

- `id` is `media/commons-<page id>`, `file.base` is `commons/<page id>`;
- `label` is the title of the file without `File:` and the ending; `desc` is the description of the file when it
  is in Latin letters, otherwise the title;
- `lic` is the licence class; the fact `licence` keeps the licence as Commons names it (`CC BY-SA 4.0`) and
  `x.licence_url` its address;
- `credit` is the author, the licence and the words "via Wikimedia Commons"; `page` is the Commons file page;
- the facts `author`, `date` and `origin` (where the uploader says the picture comes from) are the sidecar's own;
- `x.set` is the harvest set and `x.categories` the categories of the file without the housekeeping ones.

The record has no edge. Linking a picture to a monument or an event is the work of the Commons ingest tool.

The two flags read the title, the categories and the description. A title and a category are captions: they
name what the picture shows. So a mummy counts wherever a caption names it ("Pharaoh's mummy in Cairo Museum",
the category "Seti I (mummy)", "Momie de femme"). A category is often the name of a person or of a place
("David Elazar", "Joseph-Philibert Girault de Prangey", "Yusuf's Well"), so there a prophet's name counts only in a
scene ("Moses in art", "Departure of the Israelites") or when it is the whole category ("Moses").

A file that is in two sets belongs to the first set in the alphabet. A record that the content-safety rule
refuses is left out and counted.

A media record is not written for: a file that is not a picture (the Smithsonian harvest holds 245-byte refusal
pages with a picture's name), a picture smaller than 200 pixels on its longer side, a picture with more than
500 million pixels, a placeholder card of the museum (the Met's "consult primary record" and "images restricted"
cards), and a picture that the derive tool could not make.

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
- a media record flagged `prophet-depiction` has a `file`, or any file of its base is in the pack index;
- a file of a media record that is not hidden is missing from the pack index;
- a model, a film or a sound has no file to play, no words, or sound without captions (`playFaults`, section 14);
- the index has a file that no media record publishes, a key twice, keys out of order, a pack that
  `packs.json` does not list, a wrong count of files for a pack, a pack above the limit, or a bad hash.

So the order of work is fixed: a media record is committed together with the index that holds its files.

## 7. How to add pictures

```
node tools/media/probe.ts                  # the sizes of new originals
node tools/ingest/objects/run.ts           # or one source: node tools/ingest/objects/met.ts
node tools/ingest/commons-media.ts         # the Commons sets named in its SETS list
node tools/media/derive.ts                 # make the missing files; read the count of failures
node tools/media/pack.ts --dry             # read the plan
node tools/media/pack.ts                   # new packs and the index
node tools/check/media.ts && npm run check
```

Then commit `data/` and `derived/media/` together, and upload the new packs to the release (section 9).

## 8. The numbers of the first two runs (23 and 24 December 2026)

**The museum pictures.** `derive.ts --all` made the files of 16,208 originals in 6,021 seconds: 45,360 files, no
failure. `pack.ts --prune` then removed the 3,105 files that no media record publishes and wrote two packs with
42,274 files.

**Five sets of Commons** (Bonfils, David Roberts, Frith, Lepsius, Prisse d'Avennes) came in a second run, to
prove the rule of the packs. 1,697 pictures took 806 seconds with four workers when 464 of them were made already.
The pack tool kept `pack-0001.tar` and `pack-0002.tar` as they were (same bytes, same SHA-256, same time on the
disk) and wrote `pack-0003.tar` with the 4,917 new files. Three of those are of one Wellcome picture that lost its
`prophet-depiction` flag when the classifier was corrected (a plate of the plant "Jacobæa").

| Source | Media records | Without files (`prophet-depiction`) | Pictures with files | Files | Bytes |
|---|--:|--:|--:|--:|--:|
| The Met (`met/`) | 13,588 | 0 | 13,588 | 38,327 | 2,543,688,938 |
| Cleveland (`cleveland/`) | 892 | 0 | 892 | 2,005 | 50,818,076 |
| The Walters (`walters/`) | 19 | 0 | 19 | 47 | 1,555,239 |
| Wellcome (`wellcome/`) | 693 | 60 | 633 | 1,898 | 454,357,133 |
| Commons, five sets (`commons/`) | 1,708 | 12 | 1,696 | 4,914 | 512,262,814 |
| **All** | **16,900** | **72** | **16,828** | **47,191** | **3,562,682,200** |

21 pictures are flagged `human-remains` and have a veil: 17 of the Met, 2 of Wellcome, 2 of Commons.

| Width | Files | Bytes |
|---|--:|--:|
| 400 | 16,126 | 178,775,031 |
| 960 | 14,226 | 761,928,786 |
| 1920 | 10,906 | 1,999,740,685 |
| the width of the original, below 1920 | 5,912 | 622,228,799 |
| veil | 21 | 8,899 |

| Pack | Files | Bytes | SHA-256 |
|---|--:|--:|---|
| `pack-0001.tar` | 29,300 | 1,899,869,696 | `1c426eea640592e62f5a5424f5eae0c35a4f79027cd1a624745465f1c52ab877` |
| `pack-0002.tar` | 12,974 | 1,181,279,744 | `a2760bfa5b4de56e9f14bd64c82d7e4d1cd85368a5c680a65431d3b08446cc9c` |
| `pack-0003.tar` | 4,917 | 517,752,320 | `592fce351993a1bb172b8bd1e0828cd0bce2b5dbc05ebd5ab6ad639f57fce851` |

Checked after the runs: the system `tar` lists the 12,974 members of `pack-0002.tar`; `shasum -a 256` of each
pack gives the hash of the index; a member taken out with `tar -x` has the hash of its line in the index.

Sources without pictures:

- The Smithsonian: all 1,328 harvested files with a picture's name are 245-byte refusal pages. No media record.
- The Art Institute of Chicago: records only, as the task says.
- Penn and the Fitzwilliam: the harvest holds text only.

## 9. The release (not done here)

The pack tool uploads nothing. The packs are on this Mac in `/Volumes/egypt-build/out/media-packs/`. The
publisher downloads `https://github.com/amado2k5/egypt-museum/releases/download/media-packs/<pack name>`, so the
packs must be assets of the release with the tag `media-packs`, under their own names:

```
gh release create media-packs --repo amado2k5/egypt-museum --target main \
  --title "Media packs" \
  --notes "Image derivatives of egypt.islam.museum. derived/media/ in the repository lists every file with its SHA-256. Every picture carries an open licence that its media record in data/media/ names."
gh release upload media-packs --repo amado2k5/egypt-museum \
  /Volumes/egypt-build/out/media-packs/pack-0001.tar \
  /Volumes/egypt-build/out/media-packs/pack-0002.tar \
  /Volumes/egypt-build/out/media-packs/pack-0003.tar
```

After a later run that adds packs, upload only the new ones with `gh release upload`. When the pack tool says
that an old pack was written again (a picture left it), upload that pack with `--clobber`. A pack must be in the
release before the commit with its index is deployed, or the workflow `media.yml` cannot find it.

## 10. Not done, and known limits

- **Nine sets of Commons wait.** Their pictures are not derived, so they have no media records yet (the check
  `licences` asks for every file of every record). In `tools/ingest/commons-media.ts` they are in the list
  `WAITING`: `description-de-l-egypte` (3,336 pictures, 30 megapixels each on average), `islamic-architecture-cairo`
  (4,514), `history-of-cairo` (2,902), `october-war-1973` (1,692), `elephantine-papyri` (743),
  `egyptian-revolution-2011` (588), `suez-crisis` (588), `egyptian-revolution-1919` (168),
  `egyptian-revolution-1952` (134): 14,665 records in a trial run. With four workers, while other jobs ran, the
  Mac made 1,233 Commons pictures in 806 seconds (1.5 in a second; 0.9 in the slowest part). So the nine sets
  need about three to five hours; this is an estimate. About 1,380 of their pictures are made already and wait
  in `$EGYPT_WORK/media/commons/`; so do not use `--prune` before the sets are added. For each set: move its name to `SETS`, run `node tools/ingest/commons-media.ts`, then
  `node tools/media/derive.ts --sets <name>`, then `node tools/ingest/commons-media.ts` again if a picture failed,
  then `node tools/media/pack.ts` and `node tools/check/media.ts`.
- The trial run over all fourteen sets flagged 30 Commons pictures `human-remains` and 24 `prophet-depiction`,
  left out 64 records by the content-safety rule, and found 99 files that are not usable pictures. 1,540 of the
  16,373 titles are in Hebrew, Arabic, Cyrillic or Chinese letters: the label of such a record is not English.
- The sets of the wars and the revolutions can hold pictures of the wounded and the dead that no caption names.
  The flag `human-remains` does not find those. Whoever links these pictures to records must look at them.
- The flags come from words. A picture whose record does not name what it shows is not flagged. Every run of an
  ingest tool writes the flagged records, with the words that gave the flag, to its statistics file in
  `$EGYPT_WORK/objects/` for a person to review.
- The benchmark measures luma SSIM on 40 pictures of one museum. It does not measure plates with fine line work
  or how browsers decode AVIF.
- The pack tool reads every file once to hash it (about two minutes for 42,274 files) and keeps the hashes in a
  work file. A file is trusted while its size and time are the same.

## 14. Film, sound and shapes

(The numbers 11 to 13 belong to sections of another branch, `set-15-texts`.) Added on 24 December 2026. The exhibit is at `/collection/film-sound-shapes/`: 16 films, 6 sounds and 20 stone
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
- The 131 files of the exhibit (89 pictures, 20 models, 16 films, 6 sounds) are not in the pack index yet. Until the pack
  tool runs, the check `licences` names them as missing. That is right.
- `riq-rhythm` leads to no record: the museum has no record of the riq.
- "In the public domain" for a work of the United States Government is stated for the United States, and each page says so.
