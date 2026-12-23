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

The surveys in `docs/kickoff/` say what exists and what others do (`islam-museum-survey.md` is done: 29 classes,
101 predicates, 96,121 records, 96 registered browsers; read its section 5 for what to reuse, adapt or add). Use them as evidence, not as templates. Where they
list data, engineering and rules from islam.museum that can be reused, reuse them if they serve your design.

### 2. Scope

All of Egypt's history, with full weight given to each era:

- Prehistory and the Predynastic period;
- the Early Dynastic period, the Old, Middle and New Kingdoms and the Intermediate Periods;
- the Late Period and the Persian dominations;
- Ptolemaic and Roman Egypt; Coptic and Byzantine Egypt;
- the Arab conquest; the Rashidun, Umayyads and Abbasids; the Tulunids and Ikhshidids;
- the Fatimids, Ayyubids, and Bahri and Burji Mamluks;
- Ottoman Egypt, the French expedition, Muhammad Ali's dynasty, the khedivate, the British occupation and the
  kingdom;
- the republic and today.

Cover the places, objects, events, people, religions, languages and scripts, wars, rulers, states and dynasties, and
feature exhibits on unique topics. Version 1 is in **English**. Arabic names must be given correctly, and the design
must allow more languages, Arabic first among them, later.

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

### 5. What to deliver, in order

1. **A design brief:** the concept, the visitor journeys, the information architecture, the visual language, and
   mock-ups or prototypes of the key screens, for the founder's approval.
2. **An architecture document:** data model, repository layout, build, hosting, search, maps, media pipeline, the
   checks, and how it shares the graph with islam.museum.
3. **A phased build plan,** with a first release that is small but complete and alive.
4. **The build,** in small, validated commits. You present the deploy to the founder, who decides how it runs.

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

### 7. The last step: linking from islam.museum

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

### 8. Open questions for the founder, before the build

- Same repository and graph as islam.museum, or a new repository sharing the schema?
- Hosting for egypt.islam.museum: the same Cloudflare account and R2 bucket, or its own?
- Who starts the deploys: the founder alone, as in islam.museum, or the agent for this site?
- Is the English-only first version a recorded exception to islam.museum's seven-language rule?
- Which concept direction the founder prefers, if any, before Fable designs its own.
- **Modern Egypt and the extremism block.** The block names Egyptian Islamic Jihad, Al-Jama'a al-Islamiyya and Ansar
  Bayt al-Maqdis, whose acts fall inside modern Egyptian history (for example 1981 and the 1990s), and it lists only
  the Lebanese and Sudanese chapters of the Muslim Brotherhood. Under the rule as it stands, such events are told
  neutrally ("an armed group") or left out, and nothing by or about the named groups is cited. Does the founder want
  a ruling specific to this museum?
- The survey `islam-museum-survey.md` (section 6) lists ten more open questions.
