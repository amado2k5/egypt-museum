# 12 · The written chapters

This is the guide for the writer of an account: the prose that a record page shows under "The account". The
first accounts are the thirty chapters of the Time hall (`period` records). The same rules hold for every
account that comes later (a person, a place, a monument, a story).

Read before you write: section 4 of the kickoff prompt (`docs/kickoff/fable-kickoff-draft.md`, the part "What
carries over from islam.museum"), `10-library-and-citations.md` sections 3 to 6, and the lessons
`identifiers-from-tools` and `index-page-is-the-scan-leaf`.

## 1. The file

`content/en/<class>/<slug>.md`, for a chapter `content/en/period/<slug>.md`. The slug is the slug of the record
(`period/old-kingdom` gives `old-kingdom.md`). The file starts with a front part:

```
---
by: Claude Fable 5.2
written: 2026-12-24
---
```

`by` is the name of the model that wrote the text. `written` is the day. When another model changes the text
later, it adds a line `revised: <its name>, <the day>`. The page prints all of it under the account, because the
museum says who wrote each text. A prose file without this front part stops the build
(`splitFront` in `site/lib/prose.ts`).

After the front part comes Markdown. The title of the page is the label of the record, so the file has no `#`
heading. Its headings are `##`. The picture that opens the chapter is not in the file but in
`site/config/openings.json`, with its caption. No other pictures, no tables of dates, no raw HTML.

## 2. The shape of a chapter

- **Length:** 800 to 1,200 words. A chapter in which a story has two sides may have up to 1,350: the other side is
  never what is cut to stay inside the length.
- **An opening paragraph without a heading:** what this chapter of Egypt's history is, in three to five
  sentences. A visitor who reads only this paragraph knows when it was, who ruled and what changed.
- **Four to six sections.** Give each a heading in plain words that fits the chapter. Together they answer, in
  this order: what happened; how the country was ruled; how people lived and worked (the land, the Nile,
  trade); what people believed and learned; what was built and made, and what of it a visitor can still see.
- **A last section "How we know":** one to three short paragraphs on the kinds of evidence for this chapter (king
  lists, papyri, chronicles, travellers, state papers, excavation) and on what is not certain.
- **Links.** The first time a ruler, a place, a monument or a state is named, link it to its record when the
  museum has one: `[Saladin](/person/salah-al-din-yusuf-ibn-ayyub/)`. The address is the id of the record
  between two slashes.
  Find the id with a search in `data/`, never from memory:
  `grep -h -i -o '"id":"person/[^"]*","kind":"[^"]*","label":"[^"]*saladin[^"]*"' data/person/*.jsonl`
  gives `person/salah-al-din-yusuf-ibn-ayyub`, so the address is `/person/salah-al-din-yusuf-ibn-ayyub/`.
  Several records can have one name: read the dates of each before you choose. Use the name of the record
  ("Thutmose III", not "Thothmes"). Do not link a name twice. The check `links` reports a link to a page
  that does not exist.

## 3. Every fact has a source, and the page was read

1. **Every sentence that states a fact ends with a citation marker**: a date, a name, a number, an event, a
   cause. One marker is enough. A sentence that only joins two others needs none.
2. **Find the page** with `tools/cite/find.py` (section 5 of `10-library-and-citations.md`).
3. **Read the page** with `tools/cite/page.py <source-slug> [v.<volume>] p.<page>` before you cite it. Write
   only what the page says. When the page does not say it, find another page or leave the sentence out.
   **Never write a date, a quotation, a page number or a citation from memory.** A museum that invents is
   worse than none.
4. **Write in your own words.** Do not copy a sentence of a source, whatever its licence. A book whose licence
   class is `read-only` or `nc` may be cited; it may never be copied.
5. **Run the checker:** `uv run python tools/cite/verify.py --verbose content/en/period/<slug>.md`. Every
   marker on a book must come back `verified`. `unverifiable-by-index` is accepted only for a source that is
   not a book (a Wikidata statement, a museum record). Do not cite a book whose text is not in the index: the
   citation could not be checked. Commit the file `<slug>.cites.json` that the checker writes.
6. **A hint is for a sentence without a name or a number**, and for a book in another language. A hint is not
   a way to make a wrong page pass: the words of the hint must be the fact itself.

The environment for the tools:
`export EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw EGYPT_WORK=/Volumes/egypt-build/out`.

## 4. Old books, read with care

Most books in the library were printed before 1931. They are good witnesses for events, names, places,
buildings and texts. They are poor witnesses for three things:

- **Dates before 664 BCE.** The dates of Breasted, Petrie and Budge are not the dates of today. For the
  chapters before the Late Period, take every date from the museum's own records (the `start` and `end` of the
  period, state and ruler records) and cite the source that the record names, for the periods
  `{cite:uee-chronology}`. Take the event from the book and the date from the record. Write "about" before a
  date that the record marks as approximate.
- **Judgements.** Do not repeat that a people was "degenerate", a ruler "weak" or "effeminate", an age a
  "decline", or any theory of race. Describe what was done and leave the verdict out.
- **Words of their time.** Write "Muslim", not "Mohammedan"; "Egyptians", not "natives"; the name of a people,
  not "Orientals" or "Saracens". Use the names of the museum's records.

Where you know that scholars today hold another view than the old book, and no source in the index says so, do
not state either view. Leave the point out, and say in your report what you left out and why.

## 5. The frame and the hard rules

- **Voice.** A warm, exact, neutral guide in a museum: describe, never prescribe. No sermon, no ruling, no
  praise and no blame in the museum's own voice. A contested matter is told as labelled views with their
  sources and no verdict.
- **Pharaonic, Coptic, Jewish and other non-Islamic Egypt:** the consensus of scholars is the default.
- **Where the Qur'anic accounts and Egyptology meet** (Moses, Joseph, the Pharaoh of the Exodus): a chapter
  does not treat this. The museum tells it in an exhibit of its own, with both views labelled. Do not name a
  "Pharaoh of the Exodus" in a chapter.
- **The Islamic era:** the frame of islam.museum. Sunni sources are the starting point; another view is
  labelled before it is stated. Never write "enemy of Islam" or a like phrase in the museum's voice. A
  person's faith is recorded only with its basis.
- **From 639 CE the Arabic histories come first** (decision D186). Read the page of Ibn Abd al-Hakam, al-Maqrizi,
  Ibn Taghribirdi, al-Dhahabi, Ibn al-Athir or al-Jabarti before the page of Lane-Poole or Butler, and cite it for
  the main events. An English history stands beside them for what they do not tell, and where it differs, the
  chapter says who says what.
- **The other half of the page.** When a cited page tells of a killing, an expulsion, a forced conversion or a
  burning, the chapter tells who did it, who suffered it and who reports it, in plain words and without a verdict:
  the same way for every side. A chapter does not say "there was unrest" when the page says who died.
- **No Qur'anic text is typed,** not in Arabic and not in translation. Name the sura and the verse if you
  must, and nothing more.
- **Honorifics are not typed.** Write "the Prophet Muhammad", "Amr ibn al-As", "Ali ibn Abi Talib", with no
  formula after the name. The builder adds them on the page (`site/lib/honorific.ts`, decision D115): the sign
  after the first mention of the Prophet Muhammad, and the formula after the first mention of each Companion.
  So write the name of a Companion as islam.museum's record writes it (the English label; the names are in
  `derived/names/honorifics.json`), or link the record. The check `honorifics` stops a typed formula.
- **The hard block.** No mention, citation or material of any listed terrorist organisation or of its media, in
  any language. The list is in `tools/safety/blocked.ts` and in islam.museum's `AGENTS.md`. Where a modern
  event involves such a group (1981, the 1990s, Sinai), write "an armed group" or "militants", or leave the
  event out. If a sentence cannot be written without the name, do not write the sentence. Run
  `node tools/check/run.ts safety` before you commit.
- **Living people and recent politics** (from 1952): state what happened, with dates and offices, from
  official and documentary sources. No forecast, no judgement of a government, a party or a movement.
- **Human remains:** a chapter may say that a mummy was found and where it is. It does not describe the body.
  How the people of an age laid out their dead ("with the knees drawn up, often under a mat") is a custom, not one
  body, and may be told in a sentence.

## 6. The language

English only. Arabic, Greek, Coptic or Egyptian appear only as the form of a name or of a term, once, in
brackets after the English.

Plain English in the manner of Simplified Technical English:

- short sentences, 25 words at most, one idea in each;
- the active voice; the past tense for the past;
- the same word for the same thing all through the chapter;
- no idiom, no figure of speech that a reader of English as a second language must decode;
- years as "about 2670 BCE", "30 BCE", "641", "the 9th century"; from the year 1000 no "CE";
- distances in kilometres.

At most one short quotation in a chapter, in the exact words of the page, with a hint that holds those words.

## 7. Before you commit

```
uv run python tools/cite/verify.py --verbose content/en/period/<slug>.md      exit 0, every book marker verified
node tools/check/run.ts cites safety encoding hygiene                          all pass
npm run build && node tools/check/run.ts links html                            every link of the chapter resolves
```

Then read the built page (`dist/period/<slug>/index.html`) once as a visitor would.

When several writers work at one time, a full build for each is too much for the machine. Then the writer runs
`node tools/dev/prose-links.mjs content/en/period/<slug>.md` in place of the third line: it checks every link
of the file against the records in `data/` and names a record that is linked twice. The full build and the
checks `links` and `html` are then run once, when the chapters are merged.

## 8. The report of a writer

For each chapter: the number of words, the number of markers and their statuses (from the checker's output,
not from memory), the sources used, every point that was left out for want of a source, and every doubt.
