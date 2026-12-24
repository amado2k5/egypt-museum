// Prose: Markdown with citation markers. A marker `{cite:<source-slug> <locator>}` becomes a numbered note that
// points to the list of sources at the end of the page.
import MarkdownIt from 'markdown-it';
import { esc, raw, type Raw, markScripts } from './html.ts';
import type { Src } from '../../tools/ingest/lib/types.ts';

const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
// A wide table scrolls inside its own frame, and not the page.
md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
// Words in other scripts inside prose get their language, as everywhere else (site/lib/html.ts).
md.renderer.rules.text = (tokens, idx) => markText(md.utils.escapeHtml(tokens[idx].content));
md.renderer.rules.table_close = () => '</table></div>\n';

const CITE = /\s*\{cite:([a-z0-9-]+)(?:\s+([^}]*))?\}/g;

/** The sources of one page, in the order they are first used. */
export class Notes {
  readonly list: Src[] = [];
  private index = new Map<string, number>();

  /** Returns the number (from 1) of a source, adding it when it is new. */
  add(s: Src): number {
    const key = `${s.id}|${s.loc ?? ''}`;
    let n = this.index.get(key);
    if (n === undefined) {
      this.list.push(s);
      n = this.list.length;
      this.index.set(key, n);
    }
    return n;
  }

  mark(s: Src): Raw {
    const n = this.add(s);
    return raw(`<sup class="cite"><a href="#src-${n}" aria-label="Source ${n}">${n}</a></sup>`);
  }
}

/** Marks the words in other scripts, and leaves the citation markers as they are (a locator can be in Arabic). */
function markText(escaped: string): string {
  let out = '', last = 0;
  for (const m of escaped.matchAll(CITE)) {
    out += markScripts(escaped.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + markScripts(escaped.slice(last));
}

function withCites(html: string, notes: Notes): string {
  return html.replace(CITE, (_m, slug: string, loc?: string) => {
    const locator = loc?.replace(/"[^"]*"/g, '').trim();
    return notes.mark({ id: `source/${slug}`, ...(locator ? { loc: locator } : {}) }).s;
  });
}

/**
 * Markdown prose to HTML. The files of content/ use `##` for their first level of headings, because the title of
 * the page is the h1. `down` moves every heading that many levels down, for prose that sits under an h2 of the page.
 */
export function prose(text: string, notes: Notes, down = 0): Raw {
  let html = md.render(text);
  if (/<h1>/.test(html)) throw new Error('Prose must not hold a first-level heading (#); the page title is the h1.');
  if (down > 0) {
    html = html.replace(/<(\/?)h([1-6])>/g, (_m, slash: string, n: string) => `<${slash}h${Math.min(6, Number(n) + down)}>`);
  }
  return raw(withCites(html, notes));
}

/** Plain text with citation markers (a summary copied from islam.museum) to paragraphs. */
export function plain(text: string, notes: Notes): Raw {
  const paras = text.split(/\n{1,}/).map((p) => p.trim()).filter(Boolean);
  return raw(paras.map((p) => `<p>${withCites(markText(esc(p)), notes)}</p>`).join('\n'));
}

/** The text without citation markers, for descriptions and search. */
export function stripCites(text: string): string {
  return text.replace(CITE, '');
}
