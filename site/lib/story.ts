// Stories: feature exhibits, long views, tours and walks. A story is one Markdown file of content/en/story/. Its front part
// names the title, the kind and one line; the text before the first heading is the opening; each second-level
// heading starts one part, which is one slide of the show. Design: docs/engineering/15-stories.md.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Rec } from '../../tools/ingest/lib/types.ts';
import { splitFront, type Written } from './prose.ts';

export const STORY_DIR = join(ROOT, 'content', 'en', 'story');

/** One labelled account of a matter that is told in more than one way. */
export type View = { label: string; text: string };

/** One part of a story: a section of the page and a slide of the show. */
export type Part = {
  n: number;
  title: string;
  /** Markdown with citation markers. */
  text: string;
  /** Markdown that follows the views of this part: what the accounts share, or what is not known. */
  after: string;
  /** The id of the media record of the picture. */
  picture?: string;
  /** The id of the place or the monument where this part is. */
  place?: string;
  /** The id of the period that this part speaks of. */
  period?: string;
  /** Ids of records to go on to. */
  see: string[];
  views: View[];
};

export type Story = {
  slug: string;
  file: string;
  title: string;
  kind: string;
  /** One sentence for lists, for search and for the first slide. */
  line: string;
  front: Written;
  /** The opening, in Markdown. */
  intro: string;
  parts: Part[];
};

const DIRECTIVE = /^::\s*([a-z]+)\s*(.*?)\s*$/;
/** The most words of the text of one part, and of one view: a slide is one screen, also on a television. */
export const PART_WORDS = 120;
export const VIEW_WORDS = 90;
/** The words of a text that a visitor reads: citation markers and the addresses of links do not count. */
export function wordCount(text: string): number {
  return text.replace(/\{cite:[^}]*\}/g, ' ').replace(/\]\([^)]*\)/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
const ID = /^[a-z]+\/[a-z0-9][a-z0-9-]*$/;
/** A link of the prose to a record: the address is the id between slashes. */
// The pages about the museum itself (/about/…) are no records; the check of the built links covers them.
const RECORD_LINK = /\]\(\/((?!about\/)[a-z]+\/[a-z0-9][a-z0-9-]*)\/\)/g;

/**
 * Reads a story file. The directives are lines that start with two colons:
 * `:: picture media/<id>`, `:: place place/<id>` (or a monument), `:: period period/<id>`, `:: see <id>, <id>`, and
 * `:: view <label>`, which starts one labelled account; the account ends at the next `:: view`, at `:: end` or with
 * the part.
 * Text after `:: end` is shown after the accounts.
 * A mistake stops the build with the file and the line, so a story cannot lose a part in silence.
 */
export function parseStory(text: string, file: string, slug: string): Story {
  const { front, body, fields } = splitFront(text, file, ['title', 'kind', 'line']);
  const need = (k: string) => { const v = fields.get(k); if (!v) throw new Error(`${file}: the front part needs "${k}:"`); return v; };
  const story: Story = { slug, file, title: need('title'), kind: need('kind'), line: need('line'), front, intro: '', parts: [] };
  const offset = text.slice(0, text.length - body.length).split('\n').length - 1;
  let part: Part | undefined;
  let view: View | undefined;
  const intro: string[] = [];
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const where = `${file}:${offset + i + 1}`;
    const head = /^##\s+(.+?)\s*$/.exec(line);
    if (head) {
      part = { n: story.parts.length + 1, title: head[1], text: '', after: '', see: [], views: [] };
      story.parts.push(part);
      view = undefined;
      continue;
    }
    if (/^#\s/.test(line)) throw new Error(`${where}: a story has no first-level heading; the title is in the front part`);
    const d = DIRECTIVE.exec(line);
    if (!d) {
      if (view) view.text += line + '\n';
      else if (part?.views.length) part.after += line + '\n';
      else if (part) part.text += line + '\n';
      else intro.push(line);
      continue;
    }
    // A directive never touches a line of prose: the citation checker reads a file by its paragraphs, and a
    // directive in a paragraph would become part of a sentence.
    const beside = (l: string | undefined, above: boolean) => l === undefined || l.trim() === '' || DIRECTIVE.test(l) || (above && /^##\s/.test(l));
    if (!beside(lines[i - 1], true) || !beside(lines[i + 1], false)) throw new Error(`${where}: leave an empty line between "${line}" and the text`);
    if (!part) throw new Error(`${where}: "${line}" stands before the first heading; a directive belongs to a part`);
    const [, name, value] = d;
    if (name === 'picture' || name === 'place' || name === 'period') {
      if (!ID.test(value)) throw new Error(`${where}: "${value}" is not the id of a record`);
      if (name === 'picture' && !value.startsWith('media/')) throw new Error(`${where}: a picture is a media record ("media/…")`);
      if (name === 'place' && !/^(place|monument)\//.test(value)) throw new Error(`${where}: a place is a place or a monument record`);
      if (name === 'period' && !value.startsWith('period/')) throw new Error(`${where}: a period is a period record ("period/…")`);
      if (part[name]) throw new Error(`${where}: this part already has a ${name}`);
      part[name] = value;
    } else if (name === 'see') {
      for (const id of value.split(',').map((x) => x.trim()).filter(Boolean)) {
        if (!ID.test(id)) throw new Error(`${where}: "${id}" is not the id of a record`);
        part.see.push(id);
      }
    } else if (name === 'view') {
      if (!value) throw new Error(`${where}: a view needs its label, for example ":: view What Egyptology finds"`);
      view = { label: value, text: '' };
      part.views.push(view);
    } else if (name === 'end') {
      if (!view) throw new Error(`${where}: ":: end" closes a view, and no view is open`);
      view = undefined;
    } else {
      throw new Error(`${where}: unknown directive "${name}"`);
    }
  }
  story.intro = intro.join('\n').trim();
  if (!story.intro) throw new Error(`${file}: a story opens with a paragraph before its first heading`);
  if (!story.parts.length) throw new Error(`${file}: a story has at least one part (a line that starts with "## ")`);
  for (const p of story.parts) {
    p.text = p.text.trim();
    p.after = p.after.trim();
    for (const v of p.views) { v.text = v.text.trim(); if (!v.text) throw new Error(`${file}: the view "${v.label}" of the part "${p.title}" has no text`); }
    if (p.views.length === 1) throw new Error(`${file}: the part "${p.title}" has one view; a matter that is told in more than one way needs at least two`);
    if (!p.text && !p.views.length) throw new Error(`${file}: the part "${p.title}" has no text`);
    const words = wordCount(p.text) + wordCount(p.after);
    if (words > PART_WORDS) throw new Error(`${file}: the part "${p.title}" has ${words} words; a part has at most ${PART_WORDS}, so that its slide is one screen`);
    for (const v of p.views) {
      if (wordCount(v.text) > VIEW_WORDS) throw new Error(`${file}: the view "${v.label}" of the part "${p.title}" has ${wordCount(v.text)} words; a view has at most ${VIEW_WORDS}`);
    }
  }
  return story;
}

/** The kind of a story that follows one subject through all ages. The Life hall opens with these stories. */
export const LONG_VIEW = 'long-view';
/** The least number of parts of a long view. */
export const LONG_VIEW_PARTS = 8;

/**
 * What a long view must hold beyond the form of a story: a period for each part, in the order of time, and at least
 * half of its parts in the time from the year `halfFrom` on (site/config/site.json, `long_view`). `startOf` gives the
 * first year of a period. Returns the faults, in words.
 */
export function longViewFaults(story: Story, startOf: (period: string) => number | undefined, halfFrom: number): string[] {
  if (story.kind !== LONG_VIEW) return [];
  const faults: string[] = [];
  if (story.parts.length < LONG_VIEW_PARTS) faults.push(`${story.file}: a long view has at least ${LONG_VIEW_PARTS} parts; this one has ${story.parts.length}`);
  let before = -Infinity;
  let later = 0;
  for (const p of story.parts) {
    if (!p.period) { faults.push(`${story.file}: the part "${p.title}" of a long view needs its period (":: period period/…")`); continue; }
    const start = startOf(p.period);
    if (start === undefined) { faults.push(`${story.file}: ${p.period} of the part "${p.title}" is not a period with a first year`); continue; }
    if (start < before) faults.push(`${story.file}: the part "${p.title}" goes back in time; a long view follows the order of time`);
    before = start;
    if (start >= halfFrom) later++;
  }
  if (later * 2 < story.parts.length) faults.push(`${story.file}: ${later} of ${story.parts.length} parts are later than the year ${halfFrom}; at least half must be`);
  return faults;
}

/** Every story of the museum, in the order of the file names. */
export function loadStories(dir = STORY_DIR): Story[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) =>
    parseStory(readFileSync(join(dir, f), 'utf8'), `content/en/story/${f}`, f.slice(0, -3)));
}

/** The ids of the records that a story names: its places, its "see" lists, its pictures and the links of its prose. */
export function recordsOf(story: Story): { records: string[]; pictures: string[] } {
  const records = new Set<string>();
  const pictures: string[] = [];
  const scan = (text: string) => { for (const m of text.matchAll(RECORD_LINK)) records.add(m[1]); };
  scan(story.intro);
  for (const p of story.parts) {
    if (p.place) records.add(p.place);
    if (p.period) records.add(p.period);
    for (const id of p.see) records.add(id);
    if (p.picture) pictures.push(p.picture);
    scan(p.text);
    scan(p.after);
    for (const v of p.views) scan(v.text);
  }
  return { records: [...records], pictures };
}

/**
 * The record of a story, for the lists, the search and the pages of the records that it names (they show
 * "Appears in"). `known` says whether a record exists: a story must not name a record that the museum has not.
 */
export function storyRecord(story: Story, known: (id: string) => boolean): Rec {
  const { records, pictures } = recordsOf(story);
  for (const id of [...records, ...pictures]) if (!known(id)) throw new Error(`${story.file}: the story names ${id}, and the museum has no such record`);
  return {
    id: `story/${story.slug}`, kind: story.kind, label: story.title, desc: story.line,
    rel: records.sort().map((id) => ['features', id, {}]),
    src: [], prov: { by: story.front.by, v: 1 }, imp: 1,
    ...(pictures.length ? { img: [pictures[0]] } : {}),
    x: { parts: story.parts.length },
  } as unknown as Rec;
}
