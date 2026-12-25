# 19 · The short account of a record

By Claude Opus 5.6, 24 December 2026. More than 2,300 records have a short text of our own on their page: a king, a mosque, a war, a
dish, a film. This page is the guide for the writer of one more. The rules of style of `12-chapters.md` and the rules of citation of
`10-library-and-citations.md` hold here too; this page has what is special about the short form, and what went wrong with it.

## 1. The form

- The file is `content/en/<class>/<slug>.md`, and the record must exist. Front matter: `by:` with the name of the writer (for a model its
  full name) and `written:` with the day. Whoever changes a text of another writer later adds `revised: <name>, <day>`.
- **60 to 180 words** in two to four paragraphs. Where our sources have only a name in a list, two or three sentences are enough, and they say so. A hard
  subject (a war, a massacre, slavery) may have 250.
- The first sentence gives the reader a reason to go on: a thing done, seen or found. It does not begin with "X was a".
- Plain English for a visitor of fourteen who is not a native speaker: short sentences, active verbs, one thought in each, no idiom, no words of praise,
  no "not only … but also", no dash as punctuation. A term that a visitor cannot know is explained in the same sentence.
- A link the first time that a record of ours is named: `[Name](/class/slug/)`. No link stands inside a quotation.

## 2. The facts

- Every sentence with a fact has its marker right behind it: `{cite:<source> v.<volume> p.<page> "words of the page|more words"}`. The words
  in the marker stand on that page, so that the tool can find them.
- **Read the page, not the hit.** Then read the page before and the page after, because sentences run on. A sentence of ours says what the page says
  and nothing more.
- **Then ask what else the page says.** Who was killed, enslaved, driven out or robbed, and by whom? If the page tells it and the text does not, the
  text is not true yet. `tools/cite/hard-facts.py --deep <file>` lists such words of the cited pages, in English and Arabic, that a text passes over. Run it over every
  new text and read what it gives.
- **The tool reads books, not web pages, unless you bring the pages to it.** `python3 -I tools/cite/fetch-cited.py --out <folder outside git> --since origin/main` saves the words of every cited page once, after it has
  read the `robots.txt` of the site, and `hard-facts.py --deep --web <folder> <files>` lays them beside the texts. Of the new texts of Set 38, 395 cite a web page. A helper who opened 60 such pages by hand found nine more silences; the tool then read 510 pages and found three.
- **Look twice at every passive.** "Was killed", "confessed", "the plan failed", "the town was taken": the page often names who did it, and how. Say it.
- What one page of the museum tells of a town, the page of the town tells too, in one sentence with a link.
- Two sources that differ: give both, with who says what. A tie, a motive or a "first" that no page states is not written.
- Old books call names and people in ways that we do not take over: we write "enslaved people", and we quote no scornful word.
- `{cite:wikidata Q…}` is good for dates and plain statements of the record, with the identifier copied from the record and never typed from memory.
  A text that rests on it alone is short and says no more.
- A web page is a source only after the site's `robots.txt` was read in a request of its own, comment lines included (D336, D343, D344), and
  `schema/closed-sites.json` was looked at. A site that answers 403 or 429 has said no: one refusal is enough.
- What nobody knows is said plainly: "Our sources do not say how he died."

## 3. People, faith and politics

- A person who may be living is told by work and office only (D273). Of the dead, nothing about faith, health, family or body that the story does not need.
- Contested matters: each view with its holder, in the order of time, without a verdict. Both sides' dead, or a sentence that the
  pages do not count them.
- No listed organisation and none of its media is named (content safety, exactly as at islam.museum). Tell it as "an armed group", or leave it out.
- No verse of the Qur'an is typed. No honorific is typed. A prophet or a Companion is never described as a figure to look at.
- For the scholars of Islam begin with Sunni sources, and label another view.
- Rulers: the building and the bill, the victory and the captives.

## 4. After the text

```
EGYPT_INDEX=… EGYPT_RAW=… uv run --quiet python tools/cite/verify.py content/en/<class>/<slug>.md
npx tsc --noEmit -p . ; npm run -s check:data ; npm test
```

The first command writes `<slug>.cites.json`, which is committed with the text. It has to run again after every change of a sentence, also
after a new link. It proves that the words stand on the page. It does not prove that the text is fair, so a fresh reader with no part in
the writing reads the texts of each set beside their pages (`lessons/true-to-the-page-is-not-the-whole-page.md`).

## 5. What gets a text first

Rulers of Egypt of every age, then the people, places and things that most languages write about (`nsl`, the number of languages in the compact harvest), then
what our own texts name and cannot link to a text. On 24 December 2026 a count by languages found a gap that a list made
from memory had hidden: Seti II, Setnakhte, Shirkuh and Nubar Pasha had a page without a text. Count, before you believe that a list is complete.
