# islam.museum survey: what egypt.islam.museum can reuse

_Written 23 December 2026 for Claude Fable 5.2. I read the repository at `/Users/ahmedabdelaal/islam-museum/.claude/worktrees/theory-islam-research-547472` without changing anything. Its HEAD is `0ea4c2e0266` (21 December 2026, 06:55 −0500), 63 commits behind `origin/main` (`81fbca05a93`, 23 December 2026). I counted every figure below from the files myself. Live-site figures come from four pages read on 23 December 2026. Paths are relative to the repository unless marked LaCie._

## 1. What islam.museum is

islam.museum is an open, all-digital museum of Islam. It is a knowledge graph kept in git and published as a static site (`AGENTS.md`; `docs/plan/01-vision.md`):

- **Facts and prose are separate.** Language-neutral facts live in `data/<class>/<slug>.yaml` (CC0). Prose lives in `content/<lang>/<class>/<slug>.md` (CC BY-SA). Ids are immutable and renames go through `aliases` (`docs/plan/02-content-model.md` §1).
- **Build.** TypeScript scripts compile the graph (`scripts/build-graph.ts`, `derive`, `export-api`). Astro 5 with Svelte 5 islands and Tailwind 4 renders it (`site/package.json`), and Pagefind indexes it.
- **Hosting.** Cloudflare Pages holds code only. HTML, data, media, search indexes and the static API sit on R2 behind the site Worker (`workers/site/src/route.js`, the AGENTS.md hosting split).
- **Graph query service.** A read-only Worker (`workers/graph-api`) answers `api.islam.museum/v1/graph/*` from a Neo4j AuraDB projection. Only `scripts/graph/sync-to-neo4j.ts` writes to it (ADR 0003; `docs/engineering/93-neo4j-graph-api.md`).
- **Packet pipeline.** Workers draft and verify packets; one lander merges them in trains (`docs/agents/pipeline.md`).
- **Publication bar.** A record is published when it has citations to defined `source` records and a `provenance` block. No review is needed, and one source is enough (`docs/agents/publication-standard.md`).
- **Seven languages.** Arabic comes first; English, Urdu, French, Spanish, Turkish and Indonesian always follow. File counts under `content/`: ar 68,230 · en 64,948 · id 64,870 · fr 64,860 · es 64,855 · tr 64,598 · ur 63,928.
- **No AI at runtime** (ADR 0002).

Two libraries in the plan are not what ships:

- **MapLibre and PMTiles** are planned in `docs/plan/03-architecture.md` §2 but not used. The Place map is an SVG with a 52 KB plain script over a Natural Earth basemap (`site/public/shell/place-map.js`; `docs/site/place-map-review.md` PM-27).
- **Sigma.js** is vendored for only one view, the "galaxy" view (`site/src/lib/graph-views.ts`).

## 2. Inventory of features

`docs/site/browsers.md` §2 has 96 feature rows, and `site/src/pages/[lang]/` has 151 route folders. I grouped them by structure:

| Feature | Path | What it does | Classes and data |
|---|---|---|---|
| Nine wings (halls) | `/[lang]/[hall]/`, `/[hall]/all/` | A landing page per wing (Time, Place, People, Ideas, Objects, Words, Living, Today, Made), with cornerstones and an A–Z or by-century index | every class, by its `wings` field (`schema/enums/wings.yaml`) |
| Entity page | `/[lang]/<class>/<slug>/` | Hero, "at a glance", identifiers, timeline and map panel, citations, perspectives, reading levels | `EntityLayout.astro`; all 29 classes |
| Viewpoints (nine doors) | `/[lang]/for/<key>/` | Entrances by persona | curated sets |
| Museum Without Walls home | `/[lang]/` | Arrival screen, ten doors, scenes, a discovery for each visit, continuing rooms | `Landing.astro`, `MuseumArrival.astro`, `MuseumJourney.astro` (`docs/engineering/museum-interface.md`) |
| Place map | `/[lang]/place/` | Pan and zoom, a year bar, the people and events around a place, an index of 3,987 places | `place-map.ts`, `place-map/*.json`; place, building, event, person |
| Timeline Explorer | `/[lang]/time-browser/s/<class>/<slug>/` | Guided journeys of 4–16 stops for a person, era or place | `scripts/time-browser-explorer.ts` |
| Time Machine, Hijri calendar, Today | `/time-machine/`, `/calendar/`, `/today/`, `/time/` | Converts any date between calendars; "on this day" | `scripts/hijri/convert.ts`, `site/src/lib/dates.ts` |
| Living Archive and graph views | `/graph/workbench/`, `/graph/views/{3d,timeline,matrix,shape,galaxy}` | Path, neighbourhood and lineage queries | the Neo4j API |
| Exhibits | `/[lang]/exhibits/`, `/exhibit/<slug>/` | Curated narratives with `rooms[]` or stations | `exhibit`: 305 trails, 13 lessons, 1 tour |
| Journeys | `/journeys/`, `/journey/<slug>/` | Routes with dated legs | `journey` (51) |
| Objects and Artifacts | `/[lang]/collection/`, `/collection/gallery/` | 556 objects in 8 material sections, with holder and accession number | `object`; `/api/v1/collection.json` |
| Sacred Architecture, Tombs, Institutions | `/imara/`, `/mawt/`, `/maahid/` | Building lenses | `building` (5,792) |
| Khulafa, Companions, Battles, Ulama, Messengers/Ansab trees | `/khulafa/`, `/companions/`, `/battles/`, `/ulama/`, `/messengers/`, `/ansab/` | Succession chains, family and lineage trees, conflict pages with `sides[]` | person, polity, event, group |
| Modern Islam | `/modern/`, `/modern/year/<yyyy>/`, `/modern/country/<cc>/` | Nineteen sections, plus pages by year and by country | event, work, group, listing |
| Screening Room, Words readers, Tafsir, Fatwa, Khutab | `/screen/`, `/words/*`, `/tafsir/`, `/fatwa/`, `/khutab/` | Film index; Qur'an, hadith and poetry readers; text browsers | screen, work, passage |
| Jobs, Inventions, Sport | `/jobs/`, `/inventions/`, `/sport/` | Typed lenses over the graph | job, invention, sport |
| About 60 corpus "subject browsers" | `/ghayb/`, `/dua/`, `/tibb/`, `/trade/`, `/cosmos/`, `/nisa/`, `/funun/`, `/ulum/` … (`browsers.md` rows 27–96) | A shared template: signature view, filter, five corpus sections, topic chips, paging | mostly passage and concept |
| Education | `/learn/`, `/tour/`, `/sighar/`, Grand Tour | 300 pathways; course trees | `course` (645) |
| Questions, Themes, Festivities, World, Wander | `/questions/`, `/themes/`, `/festivities/`, `/world/`, `/wander/` | Newcomer Q&A; 132 themes (`schema/enums/themes.yaml`) | question, concept, `site/src/data/*.json` |
| Open data | `/api/v1/…`, `site/public/openapi/v1.json` (121 paths), `llms.txt`, `/developers/` | Static JSON per class and per feature, plus 13 graph-service endpoints | all classes |
| Sister products | `school.islam.museum`, `university.islam.museum`, `dive.`, `games.` | Separate workspaces, each with its own Worker and R2 prefix | `school/`, `university/`, `workers/*` |

## 3. Content model

- **Classes.** `schema/` has 29 class schemas. Records per folder under `data/`: passage 35,852 · person 14,205 · source 13,330 · work 5,979 · building 5,792 · event 5,671 · concept 5,335 · place 4,116 · media 961 · course 645 · group 639 · quote 586 · object 556 · question 334 · exhibit 319 · screen 315 · figure 315 (sourced number cards) · polity 233 · job 209 · invention 201 · practice 197 · listing 187 · journey 51 · award 33 · sport 17 · dataset 16 · language 15 · period 13. That totals **96,121**, which matches the live home page.
- **Predicates.** There are 101 predicates in `schema/predicates.yaml`. Each has an inverse, a domain, a range, labels and a `temporal` flag. Each edge is written once and inverses are computed at build. Examples: `ruler_of`, `successor_of`, `capital_of`, `built`, `commissioned`, `held_by`, `made_in`, `depicts`, `located_in`, `part_of`, `occurred_at`, `fought`, `allied_with`, `translation_of`, `wrote_in`, `spoke`.
- **Kinds.** `schema/enums/kinds.yaml` defines kinds per class. Object kinds have no stela, statue, papyrus or coffin.
- **Dates.** Each date is EDTF plus a Hijri string, with `calendar`, `precision`, `status` (scriptural, tradition, historical, debated, legend) and `derived` for conversions (`02-content-model.md` §5). `dates.ts` renders BCE and "BH" (before Hijra) in seven languages. The Place map's year bar counts Hijri years (`place-map-review.md`, R3.1).
- **Regions and periods.** Regions form a controlled list that already has `egypt-nile` (`schema/enums/regions.yaml`). There are only 13 periods, all from the Islamic era (`data/period/`).
- **Sources and provenance.** A `source` record holds CSL fields. Prose cites with `{cite:id p.N}`. The provenance block records `generated_by`, `model`, `run` and `source`. Wikipedia and Wikidata may be cited for entity facts only, and each use is logged in the authenticity ledger (AGENTS.md).
- **Perspectives and tension cards.** A `perspectives[]` entry carries `tradition`, `stance`, `holders`, `evidence` and `sources`. Sunni positions come first, then the academic view, then any other (`02` §8). `tension` kinds are textual, between-schools, ideal-and-history and tradition-and-modernity (`kinds.yaml`). In Neo4j a position becomes a `(:Perspective)` node (`93` §2).
- **story_roles.** There are 54 time-scoped roles, grouped into carriers, power, opposition, protection, crossing, pen, culture and victims (`schema/enums/story-roles.yaml`; `docs/plan/13-figures.md` §2.1).
- **Importance and canon.** `importance` is 1 for a cornerstone and 2 for a major subject. It is ranked from graph degree, appearances in pathways and Wikipedia sitelinks, with a floor of one cornerstone per Hijri century (`docs/canon.md`, `scripts/report/canon.py`).
- **Reading levels.** Records carry `kids`, `education.did_you_know` and `levels` (see `data/place/cairo.yaml`).

## 4. Engineering and process

- **Gates.** `npm run validate` chains filename, canary, YAML, schema, encoding, authenticity, extremism, harvest-register and decision checks (`package.json`). `npm test` runs vitest. `npm run build` compiles the graph, timeline, derive, API and Astro, then runs `check:site` and `check:weight`. Two builds of the same commit must be byte-identical (`docs/site/README.md`).
- **Deploys.** No agent ever deploys. The founder starts every deploy by hand (74 workflows in `.github/workflows/`, with a UAT twin for each). `.claude/settings.json` denies deploy commands to agents.
- **Deploy churn.** Nothing that changes often goes in a layout. The stylesheet is inlined into every page. Files that touch every page are listed in `tools/deploy/shell-paths.list`, and PRs that change them are labelled `rewrites-all-pages` (`docs/engineering/16-deploy-churn-proposal.md`).
- **Canary notes.** Each change adds one file under `canary.d/`. Only the fold writes `CANARY.md`, and the footer version is read from it (`docs/engineering/15-release-notes-and-versioning.md`).
- **Accessibility.** WCAG 2.2 AA; every page is readable without JavaScript; alt text is required; axe checks run (`place-map-review.md`).
- **Hard rules** (AGENTS.md):
  - Qur'an text comes only from the frozen Tanzil files.
  - No typed honorifics.
  - Arabic parentheses are isolated.
  - The terrorist-organisation block is enforced by `scripts/check-extremism.ts`.
  - Media licences come from a whitelist: CC0, CC BY, CC BY-SA, PD, VAM-NC and AI-GENERATED (`schema/enums/licenses.yaml`).
  - No figurative depictions of prophets and no AI portraits. The `human-remains` sensitivity flag exists (`schema/enums/sensitivity.yaml`).
  - Quotations are capped at 40 words, printed addresses are permanent, and file names must be Windows-safe.

## 5. For egypt.islam.museum

| Item | Verdict | Reason |
|---|---|---|
| Graph in git, data/prose split, ids and aliases | Reuse as-is | The pattern is domain-neutral (`docs/engineering/13-clone-as-template.md` §1). |
| `_base` schema, provenance, publication bar, cite-check | Reuse as-is | One standard across the sister sites. |
| Predicate registry | Adapt | Keep the 101 predicates and add Egypt-specific ones, e.g. `worshipped_at`, `excavated_by`, `inscribed_on`, `found_at`, `co-regent_with`, `held_in_nome`. |
| Kinds | Adapt | Polity needs dynasty-numbered houses and nomes. Object needs stela, statue, papyrus, ostracon, amulet, coffin, scarab, mummy-portrait, icon. Building needs temple, pyramid, mastaba, monastery, church, synagogue. |
| Dates (EDTF, Hijri, BCE) | Adapt | Make Hijri optional before 622 CE. Add regnal-year dating and labelled high/low chronologies as `perspectives`. |
| Periods (13, all Islamic) | New for Egypt | Build from LaCie `periods/periodo/egypt-periods.json` (827 definitions). |
| Regions enum | Adapt | Within Egypt, use nomes, Upper and Lower Egypt, the oases, Sinai and Nubia. |
| Perspectives, tension cards | Adapt | The default frame becomes academic Egyptology. Islamic, Coptic and Jewish traditions are each labelled. The "Sunni first" order holds only for Islamic topics; this is a founder decision. |
| story_roles | Adapt | Add pharaoh, priest, scribe, vizier, excavator, Egyptologist, patriarch, nationalist. |
| Canon and importance | Adapt | Replace the Hijri-century floor with a floor per period or dynasty. |
| Nine wings, entity page, halls | Adapt | Same layout, Egyptian wings. |
| Museum Without Walls home | Adapt | Reuse the composition rules and change the art and the doors. |
| Place map | Adapt | Change the year bar to CE/BCE and add the Nile axis and nome layers. Decide whether MapLibre is still wanted. |
| Timeline Explorer, Time Machine | Adapt | Needs a 7,000-year axis; Hijri is shown only for 622+. |
| Graph workbench and views | Reuse | Parameterised. |
| Exhibits, journeys, pathways | Reuse as-is | Domain-neutral. |
| Objects browser | Adapt and extend | Heart of the site (see below). |
| Khulafa, Battles, Ansab trees, Modern Islam by country | Adapt | Become the ruler chains, conflict pages and modern archive. |
| About 60 devotional subject browsers, Tafsir, Fatwa, Khutab, Qudsi, Asma | Not needed | Devotional scope. The Egypt site links to islam.museum instead. |
| Screening Room | Adapt | Egyptian cinema is a major subject. |
| Static API, OpenAPI, llms.txt | Reuse as-is | New base URL. |
| Neo4j service | Not needed in v1 | Production sits at about 48% of the Free tier (`93` §2, 7 Dec 2026), and LaCie `wikidata/` holds 135,818 items. Revisit later. |
| Packet pipeline, harvest register | Reuse as-is | The harvest register is already used: the Egyptology books are registered (PR 11982, per LaCie `GROUNDWORK.md`). |
| Validator domain rules | Adapt | Keep the Qur'an, honorific and extremism checks wherever Islamic content appears. Add Egypt checks (chronology label, BCE sanity). |
| Gates, canary, deploy and churn rules | Reuse as-is | Founder deploys. |
| Seven-language rule | Not in v1 | English only by founder decision. Keep the `content/en/` layout so other languages can be added. |

### New browsers and exhibits Egypt needs

1. **Dynasty and ruler browser.** Covers Narmer to the present over about 5,000 years: dynasties, co-regencies, rival lines in the Intermediate Periods, and regnal names (Horus, nebty, golden Horus, prenomen, nomen) as `names[]`.
2. **Script and language explorer.** Covers hieroglyphic, hieratic, demotic, Greek, Coptic and Arabic. Draws on LaCie `hieroglyphs/` (Unicode U+13000–U+1345F, Unikemet, JSesh) and `texts/coptic-dictionary/`.
3. **Nile and nome atlas.** Covers the 42 nomes, the inundation and the calendar, with historic maps (LaCie `maps/jacotin-1828/`, `places/pleiades/` with 1,821 places, `places/al-thurayya/`).
4. **Monument and site gazetteer.** Temples, tombs, pyramids, monasteries, mosques and excavations, with a dig history.
5. **Object browser across collections.** Joins open collections by accession number and IIIF: the Met, Cleveland (1,069 records), Walters (1,352 selected), the Smithsonian, Penn, the Fitzwilliam and others (LaCie `START-HERE.md`).
6. **Gods and religions browser.** Ancient religion, Judaism, Coptic Christianity and Islam, each in its own frame.
7. **Modern-history archive.** Constitutions, treaties, FRUS volumes, Hansard and Manshurat (LaCie `modern/law/`, `modern/frus/`).
8. **History of Egyptology.** Who dug what, and where finds went.
9. **Papyri and archives browser.** papyri.info and the Cairo Geniza (LaCie `texts/archives/`, `datasets/zenodo/`).

### What islam.museum already holds on Egypt

LaCie `existing-museum/egypt-records.jsonl` lists **11,608** records that touch Egypt, 5,402 of them flagged `strong`:

| Class | Records |
|---|---|
| person | 3,434 |
| event | 1,688 |
| source | 1,258 |
| building | 1,119 |
| place | 1,117 |
| work | 1,103 |
| passage | 646 |
| concept | 229 |
| polity | 91 |
| object | 75 |
| exhibit | 62 |

Of these, 1,755 data files carry the `egypt-nile` region (my grep). The graph already has `place/cairo` (importance 1, with Pleiades, GeoNames and Wikidata ids), `fustat`, `alexandria`, `building/al-azhar`, and the Tulunid, Ikhshidid, Fatimid, Ayyubid, Mamluk and Muhammad Ali polities.

**Share these records; don't copy them.** Copies would fork ids, sources and fixes. Three ways to share:

- **(a) Same repository and graph, Egypt as a view.** Add an `egypt` scope or tag and build a second site target from the one graph. This follows the school and university precedent, where a workspace reads from `data/` read-only (`university/README.md`).
- **(b) Separate repository.** Reference `islam.museum` ids as `same_as` or external ids and pull them at build through `/api/v1/<class>/<slug>.json`.
- **(c) A shared core repository.** Both sites use it as a submodule.

Option (a) keeps one truth but adds about 135k records to a heavy build. Option (b) fits `amado2k5/egypt-museum`.

## 6. Open questions for the founder

1. **Where it lives.** Same repository and graph, or a separate one? The `amado2k5/egypt-museum` repository exists. The Theory of Islam project already runs from its own repository.
2. **Shared schema.** Fork it, or extend one schema with Egypt kinds and predicates? Who owns changes that both sites use?
3. **Records about the Islamic era.** Are Egypt's Islamic-era records owned by islam.museum and only shown on the Egypt site?
4. **Hosting.** A Worker plus R2 prefix like `school.islam.museum` (custom domain, `islam-museum-search` bucket; `workers/school/wrangler*.toml`), or a separate Pages project and bucket? It has its own UAT either way, and the founder alone deploys.
5. **English-only exception.** Record it in AGENTS.md or in the new repository's rules. The school sets a precedent: English content with menus in seven languages (`school/README.md`). Are menus English only too?
6. **Editorial frame.** islam.museum is "Sunni first". For pharaonic, Coptic and Jewish Egypt, is academic consensus the default? How are Qur'anic narratives about Moses, Joseph and Pharaoh set beside Egyptology?
7. **Extremism block and modern Egypt.** The block names Egyptian Islamic Jihad, Al-Jama'a al-Islamiyya and Ansar Bayt al-Maqdis. How are 1981, the 1990s and Sinai to be told without naming them? Does the block extend to the Egyptian Muslim Brotherhood? Today only its Lebanese and Sudanese chapters are listed.
8. **Images.** Does the prophet-image rule cover Egyptian or Christian art showing Moses or Joseph? What policy for human remains and mummies?
9. **Licences.** Does the VAM-NC and AI-GENERATED whitelist carry over? Should the Egypt site have AI illustrations at all?
10. **Graph service.** Will the Egypt site have a graph service in v1? If yes, which database tier?
11. **Map.** MapLibre and PMTiles as planned, or the shipped SVG map?
