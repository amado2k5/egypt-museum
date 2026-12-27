# 20 · Handover: building the next country museum

For the agent that builds any new country museum. Written on 26 December 2026 from the build of egypt.islam.museum, with what the Morocco build learned when it copied Egypt's engine. "Example" marks what holds for one country only: find the same thing for yours.

This note is a summary. The full record is in the public repository `amado2k5/egypt-museum`: `docs/engineering/README.md` (start there), `docs/engineering/decisions.md` (why each choice was made and what was set aside), and `docs/engineering/lessons/` (one lesson per file). In `amado2k5/morocco-museum`, read `docs/engineering/01-pitfalls.md` and its lessons.

## 1. The ten mistakes that cost the most

1. **The second deploy served old files.** Cloudflare's edge kept stylesheets and scripts for more than 50 minutes, although the copies said 5. New pages ran old scripts, and the live atlas showed filters named "undefined". The Worker must write the time into each edge copy and judge its age itself (`workers/site/src/handler.js`, `EDGE_TIME`). Copy Egypt's engine from commit `a4127757` or later.
2. **A green or red check speaks only for what it asks.** The smoke test compared one of 26 stylesheets and scripts, and seven more were old. An earlier green deploy had an atlas without land. List everything the site promises a visitor and test each item.
3. **A first deploy proves nothing about "after a deploy".** Nothing can be old on the first evening. Plan a small second deploy before you call the deploy path proved.
4. **Work was lost in a crash.** The Mac panicked and restarted while heavy builds ran, and every memory disk was wiped. Commit and push small pieces often. Never keep the only copy of anything on a memory disk.
5. **A tool proves that a sentence stands on its page, not that the page was read fairly.** Of 132 new texts checked by a fresh reader, 11 left out something serious: torture before a confession, a fire that destroyed a city. A second reader must read the whole page on every sensitive subject.
6. **A name is not a person.** Links went to namesakes: a bishop born in 1935 in place of a saint of the 4th century. Compare years and description before each link.
7. **Wikidata holds errors and malice.** We found insults and obscene words among Arabic aliases of living people, "politician" on 462 ancient people, a dead minister in office again, and citizenship with no reference. Guard names in every ingest tool, and check offices against the years of the life.
8. **Changes to the page head rewrite the whole site.** Preview cards, font preloads and layout repairs came after launch, and one deploy then wrote 146,803 files in 37 minutes. Do them before the first deploy.
9. **Rules for single pages were forgotten.** `robots.txt` was respected for harvests but not for single pages opened to be cited. Read it first, for every site, with the right client name. Tell each helper agent the same, word for word.
10. **Statements of state went stale.** "The release is still a draft" was said after it was public. Read each time, count and status from a tool in the same minute you state it.

## 2. Before the first commit

- Read the founder's brief again after every compaction, and the lessons folder too.
- Copying the engine also copies what no search for the old country's name finds: workflow timers, example queries, start lists, minimum counts, decision numbers in comments, search rules tuned for another romanisation. Look for each kind by name.
- Before you reverse a choice of the engine, read the document that gives its reason. Example: file names carry no fingerprint, because a changed name rewrites every page.
- Change these together, and let a test compare them: the bucket folder (`PREFIX` in `workers/site/src/route.js`), Worker names, host, workflows, IndexNow key, database id, rate-limit namespace.
- Decide the hard words early and write them down: borders and disputed land, groups in conflict, the names of peoples and languages. The museum's own voice takes no side; a machine check cannot judge that, so a reader must.
- Decide what each script needs (example: hieroglyphs for Egypt, Tifinagh for Morocco): font, transliteration, search keys, and a layout that does not move when the font arrives.

## 3. Records and facts

- Run ingest tools in a fixed order. The first tool to ask gets the plain address.
- Addresses are permanent. After each rule change, compare all ids with the published version. A joined or dropped record needs a redirect.
- After each rule change, read the full list of changed records, not a sample. Our first rule for "no office after death" also cut the last year from eight pharaohs.
- When a check fails on harvested data, repair the ingest, never the check. Before you loosen a check, find out why it exists.
- Carry the unit with the number, the calendar with the date and the order with the coordinates. Draw all positions once and look at the picture.
- Count what is missing. Lay lists of all rulers, regions and periods beside your texts. Wikidata is heavy on modern people and thin before 1800, so the old periods must come from books.
- Never write an identifier, page number or date from memory.
- Harvest a museum by the place of the object, not by the department. We first missed 6,474 objects at the Met. Compare a museum's API with its full dump, and check whether search results have a ceiling.
- A book scan can hold several works, and its text layer can be poor. Look at the title page, and test the text before you index it.

## 4. Texts and care

- Writers who do not see each other's pages contradict each other. Read the museum against itself, subject by subject, before each launch.
- Flags that protect (human remains, no depiction of prophets, hidden pictures) need a check that does not use the same data as the flag. A dropped statement once removed two of them.
- A preview card carries a picture to places without its notice. Review pictures for human remains and holy figures before the cards are made. Word rules miss cases: a braid of real hair passed as a wig.
- Take the list of blocked organisations from islam.museum, and ask the founder for its known gap. Ask also about any movement whose legal status changed lately.
- Say on the method page that AI agents built the museum and what no person has checked.

## 5. The site

- Test with a slow network and late pictures. Our atlas pushed its list away while loading, and no check on the fast machine saw it.
- For every page that a script fills, test three states: an answer, an empty answer, and the service away. Example: Morocco found that a search with no result makes the page jump, in code copied from Egypt.
- Test low, wide screens (740 × 360, 844 × 390), and at least one real phone or simulator.
- Preview cards are JPEG, 1200 × 630. Many chat apps do not show AVIF.
- The zone adds one script to every HTML page and removes its ETag. The smoke test must know exactly that change, and the privacy page must name the script.
- A Worker's entry file exports only its handlers. Run each Worker once in the local Workers runtime before its pull request.

## 6. Deploys

- The founder starts every deploy. Give a table with the workflow, the branch and the exact value of each field, taken from a plan-only run on `main`.
- The order of a first launch is Media, then the graph sync, then the site. Egypt's first two tries were refused: once the pictures were missing, once `max_writes` was too low. Nothing was written, as intended.
- If a deploy fails at the smoke test, its pages are live but IndexNow was not told. Tick `announce_all` in the next deploy.
- The publisher never deletes media. If a picture is hidden after upload, its files must be removed by hand and purged. Review first.
- Weekly jobs do not keep the free graph database awake: it pauses after 72 hours. The graph Worker asks it once a day.

## 7. What all the museums share

- **One bucket** (`islam-museum-search`), with one folder for each country. A wrong folder name would overwrite another museum. Keep the guard that refuses every key outside your own folder, and test it.
- **islam.museum's old clean-up script** can delete a country's folder that is not on its list of protected folders. Every new folder must be added there first.
- **One allowance of free R2 writes**, a million a month. One rewrite of all pages of a museum of Egypt's size takes about 147,000.
- **One zone.** A DNS, cache or script setting changes every museum at once. These belong to the founder.
- **Copied engines drift apart.** A repair in one museum does not reach the others. Tell the founder which museums need each engine repair, and note the commit you copied from.

## 8. The machine and the way of working

- The Mac runs other sessions too. Read load, memory and swap before a heavy step. Run at most one full build at a time and about four heavy processes. Before the crash, too many readers ran beside a build and the system ran out of open files.
- The LaCie is one slow, turning disk. Keep the clone and `node_modules` on an APFS image, not on exFAT, and build output on a faster disk. A command that takes 0.4 seconds can take 40 there; that is the disk, not your code.
- Set the harvest path in the same command that starts a writing tool. One of our tools wrote to another drive without it.
- Commit only after the checks in one chain (`test && typecheck && commit`), and run them again after any step that generates files. A pipe hides a failed build.
- Other sessions may use a disk or a folder that you made. Look inside in one command, and eject or delete in a later one.
- Give helper agents a scratch folder of their own. One of ours emptied a file in `/tmp` that was not its own.
- `npx playwright install` removes browsers of other projects. Set `PLAYWRIGHT_SKIP_BROWSER_GC=1`.
- Before each large merge, let a fresh agent with no part in the work review it against the brief. In both museums this found faults that every green check had passed.
- Measure before you tell the founder that something "takes days". We once said that of a copy job; in memory it took 26 seconds.
- Never write a security risk or a founder's private matter into the public repository. Put it in the report to the founder.

## 9. Repairs of the engine to take over

Eight museums (Turkey, Iraq, Syria, Indonesia, Pakistan, Yemen, Sudan, Algeria) share one engine, `amado2k5/museum-engine`. Morocco has a copy of its own. Since 26 December 2026 every repair of Egypt's engine gets a line here, in the pull request that brings the repair or in the next one: the commit, and what it fixes. The newest stands on top. Whoever keeps another engine reads from the top down to the last line taken over.

| Commit | Date | What it fixes | Files |
|---|---|---|---|
| `64c22cbf` | 26 December 2026 | The button beside the search field covered one side of the focus ring | `site/styles/shell.css` (`.find :focus-visible`) |
| `bfd4edb4` | 25 December 2026 | Cloudflare's edge served old styles and scripts for more than 50 minutes after a deploy. The Worker now judges the age of each copy itself, and the check after a deploy compares every stylesheet and script | `workers/site/src/handler.js`, `tools/deploy/smoke.mjs`, `tools/deploy/publish.mjs`, `.github/workflows/deploy.yml` |
| Set 48, D360 | 26 December 2026 | A failed load no longer closes the graph service: the Worker answers while the mark `loading` stands, and lets nobody store the answer (the engine lets the service rest) | `workers/graph/src/service.js`, `workers/graph/src/statements.js`, `tools/graph/sync.ts` |
| Set 48, D359 | 26 December 2026 | Harmless strings that the hard block finds stand word for word in a reviewed list, never as an exception for a file | `tools/safety/blocked.ts`, `schema/blocked-reviewed.json` |
| Set 48, D364 | 26 December 2026 | The search box of the header asks from the search page too, and an old address with `?q=` is moved behind the `#` | `site/scripts/search.js`, `site/scripts/site.js` |
| D367 | 26 December 2026 | The content-safety screen reads the links "allegiance" and "affiliation" too, and a private list outside the repository; the import stops without it. Never publish such a list, not as hashes either. Screen the openings of the articles on modern people as well | `tools/ingest/lib/leftout.ts`, `tools/ingest/wikidata-compact.ts` |
| Set 52, D376 | 27 December 2026 | `Content-Signal` says yes to AI (training, search, answers) in `robots.txt` and in a response header; the check of the build and the check after a deploy ask for both | `workers/site/src/route.js`, `site/lib/meta.ts`, `tools/check/built.ts`, `tools/deploy/smoke.mjs` |
| Set 53, D377 | 27 December 2026 | Volunteer, Shop and Donate in the menu and the footer; an emblem in the header, the footer, the icons and the share card; a web manifest; links to the sitemap and `llms.txt` on every page; JSON-LD of the museum on the home page. The emblem and the texts of the pages belong to Egypt: each museum makes its own, and has its own address, `<museum>@islam.museum` (D378) | `site/templates/shell.ts`, `site/templates/home.ts`, `site/templates/about.ts`, `site/styles/shell.css`, `site/static/site.webmanifest`, `tools/dev/share-card.ts` |
| Set 55 | 27 December 2026 | On a wide screen the rail of the river lay over the first column of the footer at the end of a page | `site/styles/shell.css` (`.site-foot`) |
| Set 55, D379 | 27 December 2026 | An open API with the addresses of islam.museum, an MCP server for AI assistants at `/v1/graph/mcp`, and both named in the footer, the head, the `Link` header, `llms.txt` and `robots.txt`. The records lie in packs, not in one file each. The guide is `21-open-api.md`, section 8 | `site/lib/api.ts`, `site/lib/openapi.ts`, `workers/site/src/mcp.js`, `route.js`, `handler.js`, `workers/graph/src/route.js`, `site/templates/shell.ts`, `site/lib/meta.ts`, `tools/check/built.ts`, `tools/deploy/smoke.mjs` |
| Set 56 | 27 December 2026 | In the bar of the halls the outline of the focused link was cut off by the link beside it | `site/styles/shell.css` (`.halls a:focus-visible`) |
| Set 57 | 27 December 2026 | On a phone on its side the emblem of the header (D377) pushed the heading of a page below the middle of the screen; it is smaller there | `site/styles/locator.css` (`.mark-e` in the last block) |

A change of Egypt's records, texts or pictures is not an engine repair and does not stand here.
