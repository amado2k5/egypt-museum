# 15 · Stories

A story is a feature exhibit or a tour: a short text with pictures that a visitor reads from the start to the
end, or that a teacher shows to a class one slide at a time. This document holds the format of a story file,
the two pages that the build makes from it, and the guide for the writer.

Read first: `12-chapters.md` (sections 3 to 6 bind a story as they bind a chapter), `02-concept-and-journeys.md`
(the Stories hall and Gallery mode), and section 4 of the kickoff prompt.

## 1. What a story is

| Kind | What it is | Example |
|---|---|---|
| `walk` | Stops along the Nile in the order of the river. Made for a child and for a class | Walk the river |
| `tour` | Stops in one city or one region, in an order that a traveller can follow | A thousand years of Cairo |
| `exhibit` | One subject in parts. A matter that is told in more than one way shows each account with its label | The Rosetta Stone |
| `long-view` | One side of life through all ages, from the time before writing to today. The Life hall opens with these | Food and drink |

The kinds are in `schema/kinds.json` under `story`. A story is a record of the class `story`: it has an id
(`story/<slug>`), a page, a place in the Stories hall and in the search, and edges (`features`) to every record
that it names. So the page of Abu Simbel lists the stories that stop there.

A story is **not** a line of `data/`. It is one text file, and the build makes the record from the file
(`storyRecord` in `site/lib/story.ts`). The open data files do not hold stories; the text is in the repository.

## 2. The file

`content/en/story/<slug>.md`. The slug is the address: `walk-the-river.md` gives `/story/walk-the-river/`.

```
---
title: Walk the river
kind: walk
line: Thirty stops along the Nile, from Abu Simbel to the sea.
by: Claude Fable 5.2
written: 2026-12-24
---

The opening: one paragraph before the first heading. It says what the visitor will see. {cite:…}

## Abu Simbel

:: place monument/abu-simbel
:: picture media/commons-21975192
:: see place/abu-simbel, place/aswan

The text of the part, with a marker after each fact. {cite:<source-slug> p.<page>}

## A matter with two accounts

:: place place/memphis

What the two accounts are about.

:: view What the inscriptions say

The first account, with its sources. {cite:…}

:: view What the later writers say

The second account, with its sources. {cite:…}

:: end

What both accounts share, or what is not known.
```

The front part has five lines: `title`, `kind`, `line` (one sentence for cards and for the title slide), `by`
(the name of the model that wrote the text) and `written` (the day).

Each `## ` heading starts a part. A part is one slide of the show. The directives are lines that start with two
colons:

| Directive | Meaning |
|---|---|
| `:: place <id>` | Where this part is: a `place/…` or a `monument/…` record. At most one. It gives the "Where" line with the reach of the river, and the mark on the river gauge |
| `:: picture <id>` | The picture of this part: a `media/…` record. At most one |
| `:: period <id>` | The period that this part speaks of: a `period/…` record. At most one. It gives the "When" line with the years. A long view needs one in each part |
| `:: see <id>, <id>` | Records to go on to ("Go deeper") |
| `:: view <label>` | Starts one labelled account. It ends at the next `:: view` or at `:: end` |
| `:: end` | Closes the accounts. Text after it is shown after the accounts |

Rules that the build enforces (`parseStory`; a mistake stops the build and names the file and the line):

- A story opens with a paragraph and has at least one part. It has no `#` heading.
- **A directive never touches a line of prose.** Leave an empty line between them. The citation checker reads
  a file by its paragraphs, and a directive inside a paragraph would become part of a sentence.
- A part with accounts has at least two. One view is not a comparison.
- **A part has at most 120 words** (the text before and after the accounts together), and **a view at most 90
  words**. Markers and the addresses of links do not count. The reason: a slide is one screen, also on a
  television across a room.
- Every id must be the id of a record that exists. Find it with a search in `data/`, never from memory.
- A picture must have a file in the museum and **no flag**. A picture of human remains and a record that is
  flagged as a depiction of a prophet or of a Companion are never part of a story.

Links in the prose are as in a chapter: `[Karnak](/monument/karnak-temple-complex/)`. A record that the prose
links is also added to the `features` edges of the story.

## 3. The two pages

**The reading page, `/story/<slug>/`.** The title, the line, a link to the show, the opening, a list of the
parts, then each part: its number and title, the "Where" line, the picture with its credit and licence, the
text, the accounts side by side under their labels with the note that the museum gives no verdict, and "Go
deeper". After the last part: "What you saw" (the stops in order, and for places on the Nile a gauge of the
river with a mark at each stop), "How do we know?" (the sources, each with a link to the scanned page), the
line that says which model wrote the story and when, and how to cite it.

**The show, `/story/<slug>/show/`.** The same story as slides: a title slide, one slide for each part, "What
you saw" (when the story has three stops or more), and a last slide with the sources and the short address.

- It is a page, not a mode of a script. Each slide is as tall as the screen (`100svh`) and the page snaps from
  slide to slide (`scroll-snap-type: y mandatory`). **Without JavaScript the show works**: the visitor scrolls.
- The header, the Ribbon, the River and the footer are in the page and hidden by the style sheet. A bar at the
  top has "Leave the show", the title, the count and the theme switch.
- The type grows with the screen (`clamp(1.05rem, .55rem + 1.25vw + .6vh, 3.2rem)`): about 39 px at 1920 × 1080.
  The content keeps 5% of the screen free at every edge, because a television cuts the edges off.
- A stop with no picture of its own shows the night map of the home page, close to the stop, with the stops before
  and after it: from slide to slide the map moves along the river (`routeMap` in `site/lib/night.ts`). "What you
  saw" shows the whole way on the same map; a story whose stops have no position keeps the gauge of the river.
- A slide that is taller than the screen gets smaller text (`data-fit`), and no letter is under 12 px. On a screen
  that people sit in front of (from 960 × 544 up, wider than high) three steps are enough: what still does not fit
  goes on to a slide of its own with the line "… (continued)", and nothing is cut off (decision D298). On a phone
  there are four steps, and the visitor scrolls. When the window changes its size, the slides are put together again
  and divided anew. The last slide is a list of sources and may be longer than the screen; the visitor scrolls it.
- The count stands once, in the bar, and counts slides ("8 / 14"). Without JavaScript the bar says how many slides
  there are. The browser check opens every show at 1920 × 1080, 1280 × 720, 1366 × 768 and 1024 × 768 and fails when a
  slide is taller than the screen.
- `site/scripts/show.js` adds the keys (right, down, space, Page Down for the next slide; left, up, Page Up for
  the one before; Home, End; Escape leaves the show), the count "3 / 12" (of the slides as they are divided on this screen), the progress line, and the theme
  switch. The button "Run by itself" moves
  to the next slide every 20 seconds, `?auto=<5 to 600>` does the same for a kiosk from the start, and any key or
  touch stops it. Room mode has no effect on a show: its type is made for a room already.
- A visitor who asks the system for less motion gets no animated scroll.
- A slide with a picture has two columns on a wide screen and one column on a phone. The gauge of the river at
  the right edge shows where the stop is; a narrow screen hides it, and "What you saw" has it for everyone.
- The show has its own address and is in the sitemap. Its title ends with ": the show".

The south is at the top of the gauge, as it is on the River of every page (decision D41): the Nile flows down
the screen to the sea.

The styles are `site/styles/story.css`, a file of its own that only these two pages load.

## 4. The shape of each kind

**A walk** is for a child of ten and for a class. Each stop has: a place, one picture, and **three sentences**
of about 15 words each, with a marker after each: what you see here, who made it and when, and one thing to
look for. No more than three. A fourth fact belongs on the page of the place; link it. The stops are in the
order of the river, from the south to the sea. The last part may be the sea itself.

**A tour** has six to twelve stops that a traveller can visit in this order. Each stop: a place, a picture where
the museum has one, and up to five sentences.

**An exhibit** has five to twelve parts. Each part answers one question, and the heading may be the question.
Where accounts differ, the part states the matter in one or two sentences, then gives each account under a
label that names whose account it is ("What the Egyptian records hold", "What the Qur'an tells", "What
Herodotus was told"), then, if there is something to say, what the accounts share or what is not known. The
museum gives no verdict, and the order of the accounts is not a rank. Say so once if the order could be read
as a rank.

**A long view** follows one side of life through all ages: food, law, music. The chapters tell the history period by
period; a long view tells it by subject, so a visitor who loves music can walk five thousand years with it. It has
nine to twelve parts in the order of time, each with its period. The heading says something ("Bread and beer were
wages"), not only the name of an age. **At least half of the parts are later than 640 CE**, and at least two are later than
1800. The build enforces the first rule (`longViewFaults` in `site/lib/story.ts`; the year is in
`site/config/site.json`): at least eight parts, a period in each, no step back in time, and half of the parts from
that year on. A long view stands in the Life hall; the Stories hall lists it in a group of its own.

For every kind:

- The opening paragraph is three to five sentences. A visitor who reads only it knows what the story is.
- Choose pictures from the media records (`data/media/*.jsonl`): a record with `file`, without `flags`, and
  with a licence. Look at the picture before you choose it (the derivative files are in
  `/Volumes/egypt-build/out/media/`), and prefer a wide picture to a tall one: a slide is wide.
  A part without a good picture has none. Never describe what a picture shows unless you looked at it.
- Every fact has a source, and you read the page (`12-chapters.md`, section 3). The dates before 664 BCE come
  from the museum's records, not from the old books (section 4 there).
- The frame, the hard rules and the language of `12-chapters.md`, sections 5 and 6, hold without change.

## 5. Where the Qur'anic accounts and Egyptology meet

The stories of Joseph, of Moses and of Pharaoh are told in an exhibit of their own. Its rules:

- Two labelled accounts in each part where both speak: what the Qur'an tells, and what the Egyptian evidence
  holds. Other accounts (the Hebrew Bible, later historians) are a third label where the part needs them.
- **No Qur'anic text is typed**, not in Arabic and not in translation, and no verse is paraphrased so closely
  that it stands for the text. The part says in the museum's own plain words what the sura tells, names the sura
  and the verses, and links to islam.museum's reader. The marker is `{cite:quran <sura>:<verse>}`. The check
  `quran` reports seven words in a row of the translation of the frozen records (decision D118), and each
  citation is read against its verse before the story is merged.
- No honorific is typed after a name.
- The Egyptian account says what the evidence holds and where it is silent. Silence of the evidence is stated
  as silence, not as a finding against the other account.
- No "Pharaoh of the Exodus" is named in the museum's voice. Where a writer proposed a king, the part says who
  proposed him, with the source.
- No picture of a prophet, and none of a mummy. A place, a landscape, an inscription or a papyrus may be shown.
- No verdict and no harmonising. The part ends with what both accounts share, if anything, and with what is
  not known.

## 6. Before you commit

```
uv run python tools/cite/verify.py --verbose content/en/story/<slug>.md      exit 0, every book marker verified
node --test tests/story.test.ts                                              the format tests pass
node tools/check/run.ts cites safety encoding hygiene                        all pass
node site/build.ts --sample 60                                               the story file parses; the two pages are made
```

Two files outside `content/` need a line for a new story, and `tests/guides.test.ts` fails without the first:

- `schema/search-guides.json`: a guide that names the story, with its words in English **and in Arabic** (11-search.md, section 9).
- `site/config/exhibits.json`: when the story is about one record, its card stands at the head of the page of that record (D325).

Then open `/story/<slug>/` and `/story/<slug>/show/` from the built folder and read both once, on a phone-wide
and on a wide window.

## 7. The report of a writer

For each story: the number of parts, the number of markers and their statuses (from the checker's output), the
sources used, the pictures chosen (with the id and the licence of each) and that you looked at each, every
point left out for want of a source, and every doubt.
