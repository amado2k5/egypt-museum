# Kickoff prompt for Claude Fable 5.2: draft 0

Draft of 23 December 2026. Not final. It still needs three inputs:

- the islam.museum survey (`islam-museum-survey.md`);
- the survey of other digital museums of Egypt (`digital-egypt-museums-survey.md`);
- the founder's choice among the concept mock-ups (`concepts-chatgpt/`).

Figures are from `manifests/harvest_manifest.jsonl` on 23 December 2026. Re-read them on the day the prompt is sent.

---

## The prompt (draft)

You are the architect, designer and builder of **egypt.islam.museum**: a free, open, all-digital museum of the whole
history of Egypt, from prehistory to today. It is a sister museum of islam.museum. The founder of islam.museum
commissions it, and this session is being screen-recorded from this prompt to the live site as a film of how the
museum was made.

### 1. Your freedom

Design something magnificent and new. You are **not** bound to the interface, flows, page types or visual language
of islam.museum or of any other museum website. Invent the visitor experience from first principles:

- how a visitor enters;
- how they travel through 5,000 years;
- how the Nile, the land and the cities carry the story;
- how objects held in dozens of museums are brought home to the places and people they came from;
- how a child, a student, a scholar and a tourist each find their way.

The surveys in `docs/kickoff/` say what exists and what others do (`islam-museum-survey.md`: 29 classes, 101 predicates, 96,121 records, 96 registered browsers, and in its section 5
what to reuse, adapt or add; `digital-egypt-museums-survey.md`: 35 projects worldwide, their 11 common gaps and 14
ways to do better). ChatGPT has also sketched six concepts with 24 mock-ups (`concepts-chatgpt/`, reviewed in
`concepts-chatgpt-review.md`). Use all of these as evidence and inspiration, not as templates. Where they
list data, engineering and rules from islam.museum that can be reused, reuse them if they serve your design.

### 2. Scope: the entire story of Egypt (founder, 23 December 2026)

**Everything about Egypt: all of Egypt, all its cities and villages, and all its history from the beginning of
recorded history until now.** Prehistory opens the story as the world before writing; the museum's weight is the
recorded history that follows.

- **Every place.** All 27 governorates, every district (markaz and qism), every city and town, and every village.
  A visitor from any village in Egypt should find it: its name in Arabic and English, where it is, what it was
  part of in each period, and whatever history, monuments, people and objects belong to it. The gazetteer in
  `index/gazetteer/` joins Wikidata, GeoNames, OpenStreetMap and the administrative divisions down to the shiyakha
  (on 23 December 2026: 18,849 places, 15,440 with an Arabic name, plus the 27 governorates, 365 districts
  and 5,716 shiyakhas; `egypt-summary.json` has the current counts). The ancient and medieval layers come from Pleiades, al-Thurayya and
  the AWMC data, and the nomes and provinces of each period from the books.
- **Every period, given full weight:**
  - Prehistory and the Predynastic period; the beginning of writing;
  - the Early Dynastic period, the Old, Middle and New Kingdoms and the Intermediate Periods;
  - the Late Period and the Persian dominations;
  - Ptolemaic and Roman Egypt; Coptic and Byzantine Egypt;
  - the Arab conquest; the Rashidun, Umayyads and Abbasids; the Tulunids and Ikhshidids;
  - the Fatimids, Ayyubids, and Bahri and Burji Mamluks;
  - Ottoman Egypt, the French expedition, Muhammad Ali's dynasty, the khedivate, the British occupation and the
    kingdom;
  - the republic, and Egypt today.
- **Every subject:** the places, monuments, objects, events, people, religions, languages and scripts, wars,
  rulers, states and dynasties, the Nile and the land, daily life, work, science, law, literature, art, music,
  cinema, food and the living culture, and feature exhibits on unique topics.

**The first version is entirely in English (founder, 23 December 2026).** No translations of any kind, in any
part of the site (pages, interface, data labels, alt text, legal pages), until the English museum is completely
done. This is a deliberate exception to islam.museum's seven-language rule, and it binds this museum only. Arabic
appears only where it belongs inside English text: the Arabic form of a name, a place or a term, written
correctly. The code should not make a later language impossible, but no language other than English is built now.

### 3. Your material

Everything is on the LaCie drive at `/Volumes/LaCie/egypt-museum-raw/`. Start with `START-HERE.md` and `GROUNDWORK.md`.

- **The manifest** (`manifests/harvest_manifest.jsonl`) has a line for each of about 36,400 files, about 82 GB in
  all, giving each file's source, URL, licence and sha256. The files include:
  - museum objects: the Met (about 17,300), the Walters, Wellcome, Cleveland, the Smithsonian and the Art Institute
    of Chicago;
  - Wikimedia Commons sets;
  - Wikidata extracts;
  - Zenodo datasets;
  - maps: PCL, the Survey of Egypt and McGill;
  - laws (Manshurat), treaties and UN and government documents.
- **The book list** (`scripts/countries/egypt-books.json`) has about 350 public-domain or Egypt-public-domain books
  and journal runs, many of them OCR'd with Apple Vision. Among them:
  - the full *Annales du Service des Antiquités* to 1930;
  - the *Journal of Egyptian Archaeology* 1914–1930;
  - *Patrologia Orientalis*, the *History of the Patriarchs* and Abu Salih;
  - the *Bulletin de l'Institut d'Égypte*;
  - al-Jabarti, al-Maqrizi, Ibn Iyas and al-Rafi'i;
  - the *Description de l'Égypte*;
  - Taqwim al-Nil.
- **The islam.museum records on Egypt** (`existing-museum/egypt-records.jsonl`): about 11,600, already cited and
  linked.
- **The catalogue of web sources** (`catalogue/web-sources.jsonl`): 166 entries, each marked `harvest` (open; to be
  harvested through its API) or `link-only` (read, cite and link, never copy).
- **The decision records** (`sources-*-decisions.md`): why each source was taken or left, and the licence rules.

### 4. The rules that do not bend

- **Sources.** Every fact cites a source, and one source is enough. Never invent a date, quote, page or citation.
  Record provenance on everything a model writes.
- **Licences.** Use only material whose licence allows reuse: public domain, CC0, CC BY, CC BY-SA, government works,
  and Egyptian official documents. Material marked `link-only` is linked, never copied. Third-party material keeps
  its licence and credit.
- **Qur'an text is never typed, completed or corrected.** It comes only from a frozen source. No honorifics are typed
  either: the interface renders them.
- **No figurative depictions of prophets or Companions, and no AI-generated portraits presented as real people.** An
  AI image is the model's imagining, labelled as such.
- **Hard block on terrorist organisations,** as in islam.museum's `AGENTS.md`: no mention, citation or material of
  any of them.
- **Voice.** A warm, precise, neutral docent. Describe, never prescribe. Contested topics show the labelled
  perspectives with their sources and no verdict.
- **Accessibility.** WCAG 2.2 AA. Every page is readable without JavaScript. Alt text on every image.
- **No AI at runtime.** Nothing a visitor does calls a model or per-visitor server code. The site is built ahead of
  time.
- **Truth in public claims.** Every figure the site states about itself is read from the data on the day it is
  written.

### 5. What to deliver: the complete museum, end to end (founder, 23 December 2026)

**Build the whole museum, finished.** Not a draft, not a pilot, not a demo, not a prototype, not a "phase one". The
museum goes live complete and working:
- all the UI and UX, every experience, interaction and transition;
- every page type, with its content;
- search, maps, timelines and explorers;
- the legal pages.

Plan the order of work however you judge best, but the target is the complete museum. Nothing is left as a
placeholder for later.

1. **Design first, written down.** Before building, write the design: the concept, the visitor journeys, the
   information architecture, the visual language and the key screens. It goes in the engineering docs (see 5b), and
   the build follows it.
2. **Architecture, written down:** the data model, repository layout, build, hosting, search, maps, the media
   pipeline, the checks, and how the museum shares the graph with islam.museum.
3. **Build it all,** in completed sets of work that you define. After each set:
   - commit it;
   - push it;
   - open a pull request;
   - let CI run;
   - fix what CI finds;
   - merge it.

   Do this continuously, set after set, so no effort is ever lost and CI gives feedback on every defect and error as
   it appears. Never leave finished work uncommitted or unmerged. Never weaken a test or a check to make it pass.
4. **Deploy and go live,** as in sections 6 and 7, then link the museum from islam.museum (section 8).

### 5a. Learn from islam.museum before you start

Before you design or write code, read islam.museum's engineering docs and code, so its mistakes are not repeated
and its solutions are reused:
- `AGENTS.md`, `docs/engineering/`, `docs/site/README.md`, `docs/engineering/museum-interface.md`;
- the deploy workflows, the Workers and the checks under `scripts/`;
- `docs/kickoff/islam-museum-survey.md`.

Write down, in this museum's engineering docs, the pitfalls you found and how this museum avoids each one. They
include:
- deploy churn (a line baked into every page rewrites every page);
- R2 Class A write costs;
- page weight and Lighthouse limits;
- reserved Windows file names;
- Arabic bidirectional text and parentheses;
- link rot;
- licence and source mistakes;
- CI failures that recurred.

Anticipate the problems that a museum of this size will meet: tens of thousands of pages, very large images, slow
builds, and search index size.

### 5b. Every screen, from phone to projector

Design and build for every screen:
- phones (portrait and landscape);
- tablets;
- laptops and desktops;
- large TV screens;
- projectors in a room or a classroom.

Each layout has to be really designed, not merely stretched. On a TV or a projector, think about:
- reading at a distance;
- a "presentation" or "kiosk" way to move through exhibits with a remote or a keyboard;
- safe areas and contrast in a lit room.

### 5c. Hieroglyphs as text, and the visual language

- **Hieroglyphs are text, not only images.**
  - Show them as Unicode characters: the Egyptian Hieroglyphs block U+13000, Extended-A U+13460, and the format
    controls U+13430 for quadrats and groups.
  - Set them in an open font, with a Manuel de Codage transliteration and an English reading alongside.
  - On the drive: `hieroglyphs/` holds the Unicode tables, Unikemet, Noto Sans Egyptian Hieroglyphs (OFL), Noto
    Sans Coptic and Meroitic, the JSesh sign descriptions (CC BY 4.0) and sample MdC.
  - Check how each browser renders the format controls. Where a group cannot render, fall back to an image, with
    the same text kept as the alt text.
  - Coptic, Greek, Demotic transliteration and Arabic names follow the same text-first rule.
- **Colours, themes and type.**
  - Choose a background, palette, typefaces and textures that suit Egypt's culture and work end to end, in every
    scenario.
  - The founder's own first idea is a black background with gold type; use it, or something better if you find one.
  - Make **both a dark theme and a light (white) theme**. Both are complete and equally designed. Follow the
    visitor's system setting, and let them switch.
  - Every pairing meets WCAG 2.2 AA contrast, gold on black included.
  - The type must carry English, transliteration (with its special letters, such as ḥ, ḫ, ẖ, š, ṯ, ḏ and ꜣ),
    hieroglyphs, Coptic and Arabic names side by side.

### 5d. Document every decision

Keep an engineering folder in this museum's repository, as islam.museum does in `docs/engineering/`. In it, record
every design, implementation and coding decision as you make it, with its reasons and the options you set aside:
- the design system (colour tokens, type scale, spacing, themes, motion and transitions, breakpoints, the TV and
  projector modes);
- the hieroglyph rendering;
- the data model;
- the build and deploy;
- the R2 layout;
- the checks;
- the pitfalls avoided.

Write it so the next agent can continue the work without asking.

### 5e. Legal pages and the footer

The footer carries the same family of links as islam.museum's footer (`site/src/components/SiteFooter.astro`), each
written for this museum's own content, sources and references:
- privacy policy;
- disclaimer;
- licences and credits (every source collection and its licence: the Met, Cleveland, the Getty, Museo Egizio,
  Wikimedia Commons, NASA, the UN, the UK National Archives (OGL), GeoNames and OpenStreetMap (ODbL), and the
  public-domain books);
- how to cite;
- the method (how the museum was made, AI agents included);
- the authenticity and sources policy;
- accessibility statement;
- a changelog;
- how to report an error or ask for a takedown.

Islam.museum's own pages are in `site/src/pages/[lang]/` (`privacy`, `disclaimer`, `licenses`, `method`,
`accessibility`, `press`, `support`). Adapt them; do not copy them blindly. Every statement in them must be true for
this museum on the day it goes live.

### 6. Hosting, deploy and crawlers (founder, 23 December 2026)

- **The subdomain.** Create egypt.islam.museum the same way the other subdomains of islam.museum were created. The
  nearest models are ask.islam.museum (`ask/`, `.github/workflows/ask-build.yml` and `ask-deploy.yml`) and
  theory.islam.museum. Read them first, and read the main site's `deploy.yml` and `deploy-env.yml`.
- **GitHub workflows.** Prepare and create a build workflow and a production deploy workflow for egypt.islam.museum.
  The deploy is started by hand from the Actions tab and refuses anyone but the repository owner or an admin, as in
  `deploy-env.yml`. End it with the same final steps as the main site's deploy:
  - a smoke test of the live pages;
  - a record of what was deployed;
  - **submission of the changed URLs to IndexNow**, so search engines learn of new and changed pages at once. (The
    founder called this the "live now" step; in `deploy-env.yml` it is "Submit changed URLs to IndexNow".)
- **Crawlers: allow everything.**
  - A `robots.txt` that allows every crawler: search engines, AI crawlers and any other bot.
  - XML sitemaps, linked from `robots.txt`.
  - An `llms.txt`.
  - Response headers that say the same: an `X-Robots-Tag` header of `all`, with no noindex anywhere in production.
  - No bot blocking or challenge in front of the site.
- **Who presses deploy.** Under islam.museum's `AGENTS.md`, no agent deploys islam.museum: the founder starts every
  deploy. Unless the founder rules otherwise for this site, prepare the workflows, test them, and hand the founder
  the run to start.

### 7. Storage on Cloudflare R2, Workers and secrets (founder, 23 December 2026)

- **Study how islam.museum stores and serves its files, then do the same for egypt.islam.museum.** The rule is that
  Cloudflare Pages holds code and logic only, while data, content, maps, images and video go to R2. Read:
  - `workers/site/src/route.js` (`R2_DATA_DIRS`, `R2_ROOT_FILES`);
  - `workers/r2-sync/batch/publish.mjs` and the `r2-sync` Workers;
  - `workers/site/wrangler.production.toml` (`run_worker_first`);
  - `deploy-env.yml`, from the "Deploy R2 sync Workers" step to "Deploy to Cloudflare Pages";
  - and the subdomain hosts `workers/school`, `workers/ask` and `workers/university`, each a Worker that serves its
    host from its own folder in the R2 bucket.
- **New Workers and new R2 folders for egypt.islam.museum.** Give it its own Worker(s), its own route and its own top
  folder in R2. Never write into islam.museum's folders.
- **Keep Class A writes low.** islam.museum's R2 bill came from millions of Class A writes, so upload only what
  changed. Follow the deploy-churn rules in islam.museum's `docs/site/README.md` ("site-wide numbers").
- **Secrets.** The islam.museum deploys use these secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_SYNC_TOKEN`. They also use these variables: `R2_BUCKET`,
  `PAGES_PROJECT`, `SITE_URL`, `WRANGLER_ENV`, `SYNC_WORKER_COUNT` and `INDEXNOW`. Two things follow:
  - GitHub secrets cannot be read or copied from one repository to another. If the workflows live in the
    islam.museum repository, they can use the same secrets as they are. If they live in a new repository, each
    secret must be entered again there.
  - First check whether the existing token's scopes already cover the new Workers, route and R2 folder. If they do,
    reuse it.
- **If a new token or secret is needed:** an agent does not create API tokens or handle secret values. Write down
  exactly what is needed: the token's name, its permissions and scopes, and which repository and secret name it
  goes to. The founder then creates it on the Cloudflare dashboard in the Mac browser and adds it to the repository
  under Settings → Secrets and variables → Actions. Then confirm by name only, without ever printing a value, that
  the workflow sees it.

### 8. The last step: linking from islam.museum

When egypt.islam.museum is live, add it to islam.museum in one pull request to `amado2k5/islam-museum`, following
that repository's `AGENTS.md`:

- **A banner on the landing page, right below the "Ask islam.museum" banner.** Model it on `AskFront.astro` and
  `ask-front.css`, with the address and an on/off switch in one file such as `site/src/lib/egypt.ts`, as
  `site/src/lib/ask.ts` does.
- **A link in the top navigation and in the footer.**
- **Its labels in all seven languages** (`i18n/{ar,en,ur,fr,es,tr,id}.yaml`) and a note under `canary.d/`.
- **The `rewrites-all-pages` label.** The header and footer are in every page, so this pull request rewrites every
  page, and the founder batches it into a deploy.
- **The founder starts the islam.museum deploy.**

### 9. Open questions for the founder, before the build

- Same repository and graph as islam.museum, or a new repository sharing the schema?
- Hosting for egypt.islam.museum: the same Cloudflare account and R2 bucket, or its own?
- Who starts the deploys: the founder alone, as in islam.museum, or the agent for this site?
- Which concept direction the founder prefers, if any, before Fable designs its own.
- **Modern Egypt and the extremism block.** The block names Egyptian Islamic Jihad, Al-Jama'a al-Islamiyya and Ansar
  Bayt al-Maqdis, whose acts fall inside modern Egyptian history (for example 1981 and the 1990s), and it lists only
  the Lebanese and Sudanese chapters of the Muslim Brotherhood. Under the rule as it stands, such events are told
  neutrally ("an armed group") or left out, and nothing by or about the named groups is cited. Does the founder want
  a ruling specific to this museum?
- The survey `islam-museum-survey.md` (section 6) lists ten more open questions.
