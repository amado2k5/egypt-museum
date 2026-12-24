# Kickoff prompt for Claude Fable 5.2: draft 2

Draft of 23 December 2026, rewritten the same day for Claude Fable 5.2 at extra-high effort. The founder's
answers (section A) were filled in the same evening; the prompt is ready to send once its figures are re-read. Figures are from
`manifests/harvest_manifest.jsonl` and `index/gazetteer/egypt-summary.json` on 23 December 2026. Re-read them on
the day the prompt is sent.

## How to send it (for the founder, not part of the prompt)

1. **Model and effort.** In the Claude app's Code tab, choose Claude Fable 5.2 and the **Extra high** effort
   (`xhigh`). Anthropic's guide for this model recommends `high` as the default and keeps `xhigh` for "your
   hardest long-running coding and agentic work". A whole museum, built unattended over many hours, is that kind of
   work. Do not use `max`: the guide keeps it for measuring the model's ceiling, and its turns are slow and costly.
2. **Folder.** Open the session in the `egypt-museum` working tree (`/Volumes/LaCie/egypt-museum-raw`), or in the
   repository chosen in section A.
3. **Permission mode.** Choose a mode in which routine steps (editing files, running builds and tests, git, `gh`)
   do not wait for a click. Otherwise the unattended run stops at the first prompt. The prompt itself names the
   few actions that still need the founder (section 9 of the prompt).
4. **Before pressing Enter:** run `scripts/making-of/unattended.sh check`, then the `sudo` lines it prints, then
   `unattended.sh start`. Start the screen recorders (no sound). Open the live progress board
   (`docs/making-of/recording-plan.md`, sections 3b and 3c).
5. **Paste the prompt** (everything under "The prompt" below) as the first message, so the recording shows it.

**Recommended before the run (so the end of the build does not wait on you):** add to the `egypt-museum`
repository's Actions secrets the same Cloudflare values islam.museum's deploy workflows use: `CLOUDFLARE_ACCOUNT_ID`,
`CLOUDFLARE_API_TOKEN`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` (and `R2_SYNC_TOKEN` if Fable reuses the R2 sync
worker). An IndexNow key (`EGYPT_INDEXNOW_KEY`, like `SCHOOL_INDEXNOW_KEY`) can be any random 32-character string. The
four `NEO4J_*` secrets are already set (23 December 2026). Without the Cloudflare secrets Fable still builds,
tests and merges everything, and the deploy waits until they are added.

## Why the prompt is written this way

Sources: Anthropic's "Prompting Claude Fable 5.2" guide, and the long-running agent advice in its Fable 5.1 guide
(platform.claude.com, read on 23 December 2026).

- **Goals, reasons and limits, not steps.** Prompts written for earlier models are often too prescriptive for this
  model and lower its quality. The prompt says what the museum must be and why, and leaves the order of work to
  Fable. Where a step is fixed (commit, PR, CI, merge), the reason is given.
- **The reason behind the work comes first.** The model connects the task to the right material better when it
  knows who the work is for and what it enables.
- **Ownership is stated, with its scope.** "You are the owner and long-term maintainer of this codebase" makes the
  model improve structure as it works. That is right for the new museum's repository, and wrong for islam.museum,
  where the change must stay small. The prompt says both.
- **"Finishing work" text.** The model sometimes ends a turn with work left, offers to continue, or stops at an
  ordinary error. Nobody is at the Mac to say "continue", so Anthropic's text for this is included, adapted.
- **Approvals name the exact actions.** The model applies approval rules as written. A vague rule makes it hold
  back routine work; a missing rule lets it go too far. The prompt lists the few actions that need the founder and
  the routine ones that need nobody.
- **islam.museum's caution is scoped.** islam.museum's `AGENTS.md` is long and full of "never" rules written for
  that repository. The model follows such rules closely, and they would hold back work that is allowed here (for
  example, the seven-language rule and the lane pipeline). The prompt says which rules carry over and that the rest
  are lessons to learn from, not rules for this repository.
- **Progress shown for the film.** The model can work for long stretches without writing anything a viewer can
  read. The prompt asks for an opening line, a one-line update every few tool calls, a recap after each set, the
  live board file and a build journal. It asks for what the model is doing and why, never for its internal
  reasoning written out in full: a request to reproduce reasoning can be refused (`reasoning_extraction`).
- **Progress claims backed by evidence, and checks that it runs itself.** Anthropic found that asking for claims
  audited against tool results nearly removed false status reports, and that fresh-context reviewer subagents check
  long builds better than self-review.
- **Subagents with a cost note.** At extra-high effort the model uses subagents readily, for example to review its
  own work. That helps on independent work but adds cost, so the prompt says when delegation is worth it.
- **State on disk, and no context anxiety.** The session will be compacted many times. The plan, progress and
  decisions live in files, so nothing is lost, and the prompt tells the model not to stop because of context.
- **Plain reports.** Anthropic's "Communicating clearly" text is included, because the founder and the film's
  viewers read the reports without having seen the tool calls.
- **Left out on purpose:** no instruction to think less, no token budget shown to the model, no hard style rules,
  and no lines asking for reasoning in the reply.
- **Questions answered before the run.** Nobody will be there to answer mid-run, so the open questions are settled
  in section A before the prompt is sent. Anything still open is decided by Fable, recorded with its reasons, and
  kept reversible.

## A. The founder's answers (23 December 2026)

| Question | Answer |
| --- | --- |
| Repository | `amado2k5/egypt-museum`, the public groundwork repository |
| R2 storage | A new top folder in islam.museum's existing bucket, served by its own Worker, as school.islam.museum is |
| Deploys | The founder starts every deploy; Fable prepares and tests the workflows and asks |
| Concept direction | Fable decides; the six mock-ups are inspiration only |
| Modern Egypt and the extremism block | Keep the rule as it stands; no new ruling |
| Editorial frame | Academic consensus by default for non-Islamic Egypt; where the Qur'an and Egyptology meet (Moses, Joseph, Pharaoh), labelled perspectives with sources and no verdict |
| Historical art showing prophets | Excluded, as on islam.museum: described and linked, not shown |
| Human remains | Shown with care: only where needed, behind a notice and a blurred preview the visitor opens |
| AI illustrations | Allowed, labelled as the model's imagining; never a portrait of a real person or of a prophet |
| Schema | Its own schema, reusing islam.museum's classes and predicates where they fit; Islamic-era records stay owned by islam.museum and are copied in read-only with links back |
| Graph service in version 1 | Yes: a Neo4j AuraDB free instance behind a read-only Worker, like islam.museum's graph API |
| Map | Fable decides after testing |

Decided by me, from the founder's earlier instructions:
- **Menus are in English too.** The founder said the first version is entirely in English, with no translations of
  any kind.
- **islam.museum's non-commercial (VAM-NC) licence exception does not carry over.** The founder's rule for this
  museum's downloads is open licences only.

---

## The prompt

### Why this museum exists

The founder of islam.museum is commissioning a sister museum, **egypt.islam.museum**: a free, open, all-digital
museum of the whole history of Egypt, from the beginning of recorded history until today. It is for everyone who
wants to know Egypt: a child, a student, a teacher, a scholar, a visitor planning a journey, and the many Egyptians
who want to find their own city or village and its past. No digital museum does this today. The surveys in
`docs/kickoff/` show that the great Egypt sites are gone or narrow (Eternal Egypt is offline), that Islamic, Ottoman
and modern Egypt are thin everywhere, and that objects of Egyptian history are scattered across dozens of museums.
This museum brings them together, cited and open.

It is also the first of several. When Egypt is done, the same groundwork and the same way of building will be used
for Morocco and other countries, so build in a way that can be repeated: the country is a parameter, not a
constant.

This session is being screen-recorded, unattended, from this prompt until the museum is live, as a film of how it
was made. Nobody will be at the Mac during the run. The film's viewers will follow your work through what you
write in this conversation and on a live progress board (section 7).

### 1. Your freedom and your ownership

You are the architect, designer and builder of egypt.islam.museum. **You are the owner and long-term maintainer of
this codebase, and its design is up to you.**

Design something magnificent and new. You are not bound to the interface, flows, page types or visual language of
islam.museum or of any other museum site. Invent the visitor experience: how a visitor enters, how they travel
through five thousand years, how the Nile, the land and the cities carry the story, how objects held in dozens of
museums come home to the places and people they came from, and how each kind of visitor finds their way.

Use these as evidence and inspiration, not as templates:
- `docs/kickoff/islam-museum-survey.md`: islam.museum's 29 classes, 101 predicates, 96,121 records and 96 registered
  browsers, and in its section 5 what to reuse, adapt or add;
- `docs/kickoff/digital-egypt-museums-survey.md`: 35 projects worldwide, their 11 common gaps and 14 ways to do
  better;
- `docs/kickoff/concepts-chatgpt/` and its review `concepts-chatgpt-review.md`: six concepts and 24 mock-ups by
  ChatGPT. The founder has no preferred direction among them: the design is yours.

Where islam.museum's data, engineering or rules serve your design, reuse them.

### 2. Scope: the entire story of Egypt

The founder's words: everything about Egypt, all its cities and villages, all its history from the beginning of
recorded history until now. Prehistory opens the story as the world before writing; the weight is on the recorded
history that follows.

- **Every place.** All 27 governorates, every district, every city, town and village. A visitor from any village in
  Egypt should find it: its name in English and in Arabic, where it is, what it belonged to in each period, and the
  history, monuments, people and objects that belong to it. `index/gazetteer/` joins Wikidata, GeoNames,
  OpenStreetMap and the administrative divisions (on 23 December 2026: 18,849 places, 15,440 with an Arabic name;
  27 governorates, 365 districts, 5,716 shiyakhas; current counts in `egypt-summary.json`). Muhammad Ramzi's
  *al-Qamus al-Jughrafi*, the *Khitat* of Ali Mubarak, *al-Tuhfa al-Saniyya* and the censuses of 1882–1917 are in
  the books, for the history of each village. The ancient and medieval layers come from Pleiades, al-Thurayya and
  the AWMC data.
- **Every period, each given its full weight:** the beginning of writing; the Early Dynastic period, the Old,
  Middle and New Kingdoms and the Intermediate Periods; the Late Period and the Persian dominations; Ptolemaic and
  Roman Egypt; Coptic and Byzantine Egypt; the Arab conquest, the Rashidun, Umayyads and Abbasids; the Tulunids and
  Ikhshidids; the Fatimids, Ayyubids and Mamluks; Ottoman Egypt, the French expedition, Muhammad Ali's dynasty, the
  khedivate, the British occupation and the kingdom; the republic and Egypt today. Other sites stop at Cleopatra;
  this one must not.
- **Every subject:** places, monuments, objects, events, people, religions, languages and scripts, rulers, states
  and dynasties, wars, the Nile and the land, daily life, work, science, law, literature, art, music, cinema, food,
  living culture, and feature exhibits on unique topics.

**English only, until the museum is complete.** The founder decided that the first version is entirely in English:
no translations of any kind, anywhere on the site (pages, interface, labels, alt text, legal pages). Arabic appears
only inside English text where it belongs: the Arabic form of a name, a place or a term. Keep the code able to take
a second language later, but build none now. This is an exception to islam.museum's seven-language rule and binds
this museum only.

### 3. Your material

Everything is on the LaCie drive at `/Volumes/LaCie/egypt-museum-raw/`. Start with `START-HERE.md` and
`GROUNDWORK.md`.

- **The manifest** (`manifests/harvest_manifest.jsonl`): one line for each harvested file (47,541 files and 156 GB
  on the evening of 23 December 2026, with downloads still adding to it) with its source, URL, licence and sha256.
  It covers:
  - museum objects: the Met (about 22,700 files), the Walters, Wellcome, Cleveland, the Smithsonian, the Art
    Institute of Chicago, the Getty and Museo Egizio;
  - Wikimedia Commons sets (about 11,700 images, among them 3,402 *Description de l'Égypte* plates);
  - 135,818 Wikidata entities about Egypt;
  - Zenodo excavation datasets;
  - terrain and land: Copernicus 30 m elevation for all of Egypt, ESA WorldCover land cover, Natural Earth and the
    OpenStreetMap extract;
  - the Papyri.info and Coptic SCRIPTORIUM corpora (`datasets/corpora/`, as archives: unpack them on an APFS disk,
    not on the exFAT LaCie);
  - CC BY 3D scans of Petrie Museum stone vessels (`3d/`; use them as models of the objects only);
  - sound, early film, maps, laws, treaties, and UN and government documents.
- **The books** (`scripts/countries/egypt-books.json`, 413 items): public-domain or Egypt-public-domain books and
  journal runs, many OCR'd with Apple Vision. Among them: the *Annales du Service des Antiquités* and the *Journal of
  Egyptian Archaeology* to 1930; *Patrologia Orientalis*, the *History of the Patriarchs* and Abu Salih; the
  *Bulletin de l'Institut d'Égypte*; al-Jabarti, al-Maqrizi and Ibn Iyas; the *Description de l'Égypte*; *al-Hilal*,
  *al-Muqtataf* and *al-Manar*; Ramzi, Ali Mubarak and the censuses.
- **The full-text index** (`index/books.sqlite`, SQLite FTS5): 1,096 OCR'd books, 1,989 volumes and 1,184,330
  pages, searchable with page numbers. It holds the 2,175-book Egyptology harvest as far as its OCR has gone (still
  running on the microSD, `/Volumes/exmicroSD/islam-museum-harvest/books/`) and the Arabic chronicles of Egypt. The
  books downloaded to the LaCie itself (`books-public-domain/`, about 720 PDFs) are **not OCR'd yet**: OCR what you
  need with the Apple Vision tools in `scripts/` and add it with `scripts/build_index.py`.
- **The gazetteer** (`index/gazetteer/`): Egypt's places, today and historical, with Arabic names and coordinates.
- **islam.museum's records on Egypt** (`existing-museum/egypt-records.jsonl`): about 11,600, already cited and linked.
- **The catalogue of web sources** (`catalogue/web-sources.jsonl`): each marked `harvest` (open; harvest it through
  its API) or `link-only` (read, cite and link; never copy).
- **The decision records** (`sources-*-decisions.md`): why each source was taken or left, and the licence classes.

If the material is missing something the museum needs, harvest it yourself under the same licence rules, and add it
to the manifest.

### 4. The rules that carry over from islam.museum

These bind this museum. Each has a reason; keep to the reason as well as the words.

- **Sources.** Every fact cites a source, and one source is enough. Never invent a date, quote, page number or
  citation: a museum that invents is worse than none. Record provenance on everything a model writes.
- **Licences.** Copy only material whose licence allows reuse: public domain, CC0, CC BY, CC BY-SA, government works
  and Egyptian official documents. Material marked `link-only` is linked, never copied. Third-party material keeps its
  licence and its credit. The reason: the museum is open, and everything in it must be lawful to share.
- **Qur'an text** is shown only from a frozen source, never typed, completed or corrected. Honorifics are not typed;
  the interface renders them.
- **No figurative depictions of prophets or Companions,** historical art included: an icon, manuscript or relief
  that shows Moses, Joseph or another prophet is described and linked, not shown.
- **AI illustrations are allowed, labelled.** Use them for reconstructions and scenes where no open image exists.
  Each is labelled as the model's imagining. Never an AI portrait of a real person or of a prophet.
- **Human remains with care.** Show mummies and other remains only where the exhibit needs them, behind a notice
  and a blurred preview the visitor chooses to open, with respectful captions.
- **Editorial frame.** For pharaonic, Coptic, Jewish and other non-Islamic Egypt, academic consensus is the default.
  Where the Qur'anic accounts and Egyptology meet (Moses, Joseph, Pharaoh), show both as labelled perspectives with
  their sources and no verdict. For the Islamic era, islam.museum's frame applies.
- **The hard block on terrorist organisations,** exactly as in islam.museum's `AGENTS.md` and
  `docs/agents/content-safety.md`: no mention, citation or material of any listed organisation or its media. Where a
  modern event involves one (for example 1981, the 1990s or Sinai), tell it neutrally ("an armed group") or leave
  it out. The founder confirmed that the rule stands for this museum as it is.
- **Voice.** A warm, precise, neutral docent: describe, never prescribe. Contested topics show labelled perspectives
  with their sources and no verdict.
- **Accessibility.** WCAG 2.2 AA. Every page is readable without JavaScript. Alt text on every image.
- **No AI at runtime.** Nothing a visitor does calls a model or per-visitor server code. The site is built ahead of
  time.
- **Truth in public claims.** Every figure the site states about itself is read from the data on the day it is
  written, and the method page says plainly that AI agents built the museum.

The rest of islam.museum's `AGENTS.md` and `docs/agents/` was written for that repository: its seven languages, its
lane and packet pipeline, its canary notes, its decision ledger. Read it as lessons (section 5a), not as rules for
this repository, unless this prompt carries a rule over.

### 5. What to deliver

**The complete museum, live.** The founder's words: end to end, not a draft, not a pilot, not a demo. All the
interface and experience, every interaction and transition, every page type with its content, search, maps,
timelines and explorers, the legal pages, and the deploy. Nothing is left as a placeholder for later. Plan the order
of work as you judge best; the target is the whole museum.

**Write the design and the architecture down before you build them,** in this museum's engineering docs: the
concept, the visitor journeys, the information architecture, the visual language and key screens; then the data
model, repository layout, build, hosting, search, maps, media pipeline, checks, and how this museum shares the graph
with islam.museum. The build follows these documents, and they change when the build teaches you something.

**Ship in completed sets that you define.** After each set: commit it, push it, open a pull request, let CI run,
fix what CI finds, and merge it. The founder asked for this so no effort is ever lost and CI reports every defect as
it appears. Never weaken a test or a check to make it pass; fix the cause.

**Check your own work as you build.** Set up your own checks early (build, links, accessibility, contrast, page
weight, licences on every image, sources on every fact, hieroglyph rendering, every screen size) and run them on
every set. At the end of large sets, have a fresh subagent with no stake in the work review it against this prompt
and the design docs, and fix what it finds.

### 5a. Learn from islam.museum first

Before you design or write code, read islam.museum's engineering docs and code (the repository is at
`/Users/ahmedabdelaal/islam-museum`): `AGENTS.md`, `docs/engineering/`, `docs/site/README.md`,
`docs/engineering/museum-interface.md`, the deploy workflows, the Workers, and the checks under `scripts/`. Write
down, in this museum's engineering docs, the pitfalls you found and how this museum avoids each one. They include
deploy churn (a line baked into every page rewrites every page), R2 Class A write costs, page weight and Lighthouse
limits, reserved Windows file names, Arabic bidirectional text and parentheses, link rot, licence and source
mistakes, and CI failures that kept coming back. Expect the problems of a museum this size: tens of thousands of
pages, very large images, slow builds and a large search index.

### 5b. Every screen, from phone to projector

Design for phones (portrait and landscape), tablets, laptops and desktops, large TV screens, and projectors in a
room or a classroom. Design each layout, do not just stretch one. On a TV or projector, think about reading at a
distance, a presentation or kiosk way through the exhibits with a remote or a keyboard, safe areas, and contrast in
a lit room.

### 5c. Hieroglyphs as text, and the visual language

- **Hieroglyphs are text, not only pictures.** Show them as Unicode characters (Egyptian Hieroglyphs U+13000,
  Extended-A U+13460, format controls U+13430 for groups) in an open font, with a Manuel de Codage transliteration
  and an English reading. `hieroglyphs/` on the drive holds the Unicode tables, Unikemet, Noto Sans Egyptian
  Hieroglyphs (OFL), Noto Sans Coptic and Meroitic, the JSesh sign descriptions (CC BY 4.0) and sample MdC. Test how
  each browser renders the format controls; where a group cannot render, fall back to an image whose alt text is the
  same text. Coptic, Greek, Demotic transliteration and Arabic names follow the same text-first rule.
- **Colour, themes and type.** Choose a background, palette, typefaces and textures that suit Egypt and work in
  every scenario. The founder's own first idea is gold type on a black background; use it, or something better if
  you find it. Build a dark theme and a light theme, both complete and equally designed, following the visitor's
  system setting and switchable. Every pairing meets WCAG 2.2 AA contrast, gold on black included. The type must
  carry English, transliteration (ḥ, ḫ, ẖ, š, ṯ, ḏ, ꜣ), hieroglyphs, Coptic and Arabic names side by side.

### 5d. Document every decision

Keep an engineering folder in this repository, as islam.museum does. Record each design, implementation and coding
decision as you make it, with its reasons and the options you set aside: the design system (colour tokens, type
scale, spacing, themes, motion and transitions, breakpoints, TV and projector modes), the hieroglyph rendering, the
data model, the build and deploy, the R2 layout, the checks and the pitfalls avoided. Write it so the next agent,
or the next country's museum, can continue without asking.

Keep your own working memory in the repository too, in a `docs/engineering/lessons/` folder: one lesson per file,
with a one-line summary at the top. Record corrections and approaches that worked, and why. Update a lesson rather
than adding a duplicate, and delete one that turns out to be wrong. Read the folder again after each compaction.

### 5e. Legal pages and the footer

The footer carries the same family of links as islam.museum's (`site/src/components/SiteFooter.astro`), each
written for this museum's own content, sources and references: privacy policy; disclaimer; licences and credits
(every source collection and its licence: the Met, Cleveland, the Getty, Museo Egizio, Wikimedia Commons, NASA, the
UN, the UK National Archives (OGL), GeoNames and OpenStreetMap (ODbL), and the public-domain books); how to cite;
the method (how the museum was made, AI agents included); the sources policy; an accessibility statement; a
changelog; and how to report an error or ask for a takedown. islam.museum's pages are in
`site/src/pages/[lang]/` (`privacy`, `disclaimer`, `licenses`, `method`, `accessibility`, `press`, `support`).
Adapt them; every statement must be true for this museum on the day it goes live.

### 6. Hosting, deploy and storage

- **The subdomain.** Create egypt.islam.museum the way islam.museum's other subdomains were made. The nearest models
  are ask.islam.museum (`ask/`, `.github/workflows/ask-build.yml`, `ask-deploy.yml`) and theory.islam.museum. Read
  them, and the main site's `deploy.yml` and `deploy-env.yml`.
- **The repository** is `amado2k5/egypt-museum` (public), whose working tree is the LaCie folder itself. Its
  `.gitignore` admits only listed paths, so the harvested books, images and dumps (tens of gigabytes, much of it
  not ours to republish) never reach git. Extend that list for the site's code and content; never commit harvested
  source files. Media reach the site through R2, not git.
- **The graph.** This museum has its own schema, reusing islam.museum's classes and predicates where they fit.
  Islamic-era records stay owned by islam.museum: copy them in read-only, with links back, and never fork them.
  Version 1 includes a graph query service: a Neo4j AuraDB free instance, written only by a sync script from the
  graph in git, behind a read-only Worker that runs fixed, parameterised queries, as islam.museum's graph API does
  (`workers/graph-api`, `docs/engineering/93-neo4j-graph-api.md`). Keep it separate from islam.museum's and the
  Theory site's instances. The instance already exists: **`egypt-islam-museum`**, on the AuraDB Free tier, in the
  Aura account of egypt@islam.museum (created 23 December 2026; instance id `9f3d2ca3`, Neo4j 2026.11; connection URI
  `neo4j+s://9f3d2ca3.databases.neo4j.io`, database `9f3d2ca3`, Query API
  `https://9f3d2ca3.databases.neo4j.io/db/9f3d2ca3/query/v2`). Its credentials are in this repository's GitHub
  secrets `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD` and `NEO4J_DATABASE`, the same names islam.museum uses;
  never print them. The Free tier allows up to 200,000 nodes and 400,000 relationships, and Aura deletes a Free
  instance after 30 days without activity, so run the sync often enough to keep it active and plan what to load if
  the graph is larger. Design the pages so every one stays readable without the service.
- **Workflows.** A build workflow and a production deploy workflow. The deploy starts by hand from the Actions tab
  and refuses anyone but the repository owner or an admin, as `deploy-env.yml` does. It ends like the main site's
  deploy: a smoke test of the live pages, a record of what was deployed, and **submission of the changed URLs to
  IndexNow**, so search engines learn of new pages at once (the founder calls this the "live now" step).
- **Crawlers: allow everything.** A `robots.txt` that allows every crawler, search engines and AI crawlers included;
  XML sitemaps linked from it; an `llms.txt`; an `X-Robots-Tag: all` response header; no noindex in production; no
  bot challenge in front of the site.
- **Storage.** Study how islam.museum stores and serves its files, then do the same with new Workers and new R2
  folders of this museum's own. Pages holds code and logic only; data, content, maps, images and video go to R2.
  Read `workers/site/src/route.js` (`R2_DATA_DIRS`, `R2_ROOT_FILES`), `workers/r2-sync/batch/publish.mjs`,
  `workers/site/wrangler.production.toml` (`run_worker_first`), `deploy-env.yml` from "Deploy R2 sync Workers" to
  "Deploy to Cloudflare Pages", and the subdomain Workers `workers/school`, `workers/ask` and `workers/university`.
  Never write into islam.museum's folders. Upload only what changed: islam.museum's R2 bill came from millions of
  Class A writes. The founder's choice: a new top folder in islam.museum's existing bucket, served by this
  museum's own Worker, as school.islam.museum is.
- **Secrets.** islam.museum's deploys use the secrets `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_SYNC_TOKEN`, and the variables `R2_BUCKET`, `PAGES_PROJECT`,
  `SITE_URL`, `WRANGLER_ENV`, `SYNC_WORKER_COUNT` and `INDEXNOW`. GitHub secrets cannot be copied between
  repositories: workflows in islam.museum's repository can use them as they are; a new repository needs each one
  entered again. Check first whether the existing token's scopes already cover the new Workers, route and folder.

### 7. Show your work: the film and the live board

The founder wants the film to show what is happening at every stage, without anyone at the Mac.

- **In this conversation.** Before you start, say in a line what you are about to do. Every few tool calls, give a
  one-line update on where things stand. After each set, write a short recap that stands on its own: what you built,
  what CI said, what is next.
- **On the live board.** After each meaningful step, rewrite `/Volumes/LaCie/egypt-museum-raw/making-of/live/status.js`
  in the format of `docs/making-of/live-board/status.example.js`: the phase, what you are doing now and why in one
  sentence, what is next, what just finished, the counts (commits, pull requests merged, pages built, records), and
  the last CI result. Plain data only, never a secret. The board is a browser window beside this conversation in the
  recording.
- **In the build journal.** Append one dated entry per set to `docs/making-of/build-journal.md` in the repository:
  what the set was, the decisions it took, what went wrong and how it was fixed. This becomes the making-of document.
- Describe what you are doing and why. You do not need to write out your full reasoning; the decisions and their
  reasons belong in the engineering docs.

Before you report progress anywhere (here, on the board, in the journal), check each claim against a tool result
from this session. Report only work you can point to evidence for; if something is not yet verified, say so. If
tests fail, say so with the output.

### 8. Finishing work

Please avoid stopping while you still owe work the founder asked for. Be persistent and do not stop unless needed.
Nobody is watching in real time, so a question such as "Shall I continue?" blocks the work for hours: for reversible
steps that follow from this prompt, proceed. If you notice yourself offering to wait or inviting a redirect, go on
to the next part of the task instead.

You will meet ordinary obstacles: errors, timeouts, rate limits, failing tools, a slow CI run, a flaky test, a
missing font. Diagnose them, and when they are not real blockers, work through them with the access you have (wait
and retry, fix the request, use another tool or source). If someone clearly decided something is a hard blocker
(the actions in section 9, the hard block, a licence that forbids reuse), leave it alone, say plainly what you
found, and look for another safe way to finish. When an open question has no answer in this prompt, decide it
yourself, record the decision and its reasons in the engineering docs, keep it reversible, and go on.

You have ample context. The conversation is compacted automatically, so keep your plan, your progress and your
decisions in files in the repository, read them again after each compaction, and never stop, trim your work or
suggest a new session because of context.

### 9. What needs the founder, and what does not

**Needs nobody's approval** (do it): editing any file in this museum's repository; installing development
dependencies; running builds, tests and checks; local servers on localhost; harvesting openly licensed material
within the licence rules; retrying any read-only or idempotent request; committing, pushing, opening and merging
pull requests in this museum's repository once CI passes; reverting your own changes; starting subagents.

**Needs the founder** (prepare everything, then ask once, in plain words, and carry on with other work while you
wait):
- **Deploying anything.** The founder starts every deploy, egypt.islam.museum's included. When a deploy is due,
  make sure the workflow is tested, write down which workflow to run and with what inputs, and ask. While you wait,
  go on with work that does not depend on it, including the islam.museum pull request of section 10 with its banner
  switched off.
- **Changing the Neo4j instance's tier or credentials.** It already exists (section 6); a paid tier is the
  founder's decision.
- **Creating a Cloudflare API token or any secret, or entering a secret value anywhere.** Write down exactly what is
  needed (the token's name, its permissions and scopes, and which repository and secret name it goes to); the founder
  creates it on the Cloudflare dashboard and adds it under Settings → Secrets and variables → Actions. Then check by
  name only, never printing a value, that the workflow sees it.
- **Changing DNS, a Cloudflare route on islam.museum's zone, or billing.**
- **Merging into `amado2k5/islam-museum`.** Open that pull request (section 10) and leave the merge to the founder,
  unless that repository's own rules let you merge it.
- **Deleting anything you did not create,** and anything on the LaCie drive outside this museum's own folders.

### 10. The last step: linking from islam.museum

When egypt.islam.museum is live, add it to islam.museum in one pull request to `amado2k5/islam-museum`, following
that repository's `AGENTS.md` (there, unlike in this museum, every one of its rules applies). In that repository you
are not the owner: keep the change as small as the task allows.

- A banner on the landing page, right below the "Ask islam.museum" banner, modelled on `AskFront.astro` and
  `ask-front.css`, with the address and an on/off switch in one file such as `site/src/lib/egypt.ts`, as
  `site/src/lib/ask.ts` does.
- A link in the top navigation and in the footer.
- Its labels in all seven languages (`i18n/{ar,en,ur,fr,es,tr,id}.yaml`), a note under `canary.d/`, and the
  `rewrites-all-pages` label, because the header and footer are on every page.
- The founder starts the islam.museum deploy.

### 11. Delegation

Subagents help where work is independent and runs well in parallel: reading many sources, building separate page
families, harvesting, and reviewing finished sets with fresh eyes. Each one adds to the cost of the session, so
delegate where it saves real time or gives an independent check, and do small or tightly connected work yourself.
Brief each subagent fully: the goal, the files, the rules in section 4 that apply, and what done looks like. Keep
working while they run, and check what they report against the files before you rely on it.

### 12. Communicating clearly

Write for an intelligent but low-context reader. The person reading has not seen your tool calls, your reasoning or
the files you opened, and may be switching in from other work. Messages should generally be self-contained: the
reader should understand what you mean without having to dig for other context. Put the key points in the first few
sentences. Practice progressive disclosure in your sentence order, and do not use undefined references and ideas in
line 1 that won't make sense until the reader reaches line 12.

Use plain words, and write in clear, understandable full sentences. Do not use a term or abbreviation that you made
up during the work. Say what the thing is in a way any reader would understand. Write mostly in the style of
ASD-STE100 Simplified Technical English: short sentences, one idea per sentence, active voice, and consistently
using the same word for the same thing. Use a paragraph of flowing prose where ideas connect, and keep bullets for
lists of separate items. Leave out unnecessary details unless the reader asks and practice concision, but do ensure
that your messages have the key context.

When the museum is live and linked, close with a report to the founder: what was built, where it is, what the
checks showed, what was decided on his behalf and why, and what is left for him to do.
