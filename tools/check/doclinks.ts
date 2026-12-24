// check:doclinks. Every relative link in this museum's Markdown documents points to a file that exists.
// The prose of the site (content/) is not a document of the repository: its links are addresses of the site, and
// the check `links` tests each of them on the built pages.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ROOT, isOwn, read, trackedFiles, type Check, type Problem } from './lib.ts';

const LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/**
 * The links of one line of Markdown. Text between backticks is code: Markdown shows it as it is written and
 * makes no link of it, so a link there is an example and is not tested.
 */
export function linksOfLine(line: string): string[] {
  const text = line.replace(/`[^`]*`/g, '');
  return [...text.matchAll(LINK)].map((m) => m[1]);
}

export const doclinks: Check = {
  name: 'doclinks',
  about: 'relative links in the engineering documents resolve',
  run() {
    const problems: Problem[] = [];
    for (const file of trackedFiles()) {
      if (!file.endsWith('.md') || file.startsWith('content/') || !(isOwn(file) || !file.includes('/'))) continue;
      const lines = read(file).toString('utf8').split('\n');
      let fenced = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trimStart().startsWith('```')) fenced = !fenced;
        if (fenced) continue;
        for (const target of linksOfLine(lines[i])) {
          if (/^(https?:|mailto:|#)/.test(target)) continue;
          const path = decodeURIComponent(target.split('#')[0]);
          if (!path) continue;
          const abs = path.startsWith('/') ? resolve(ROOT, '.' + path) : resolve(ROOT, dirname(file), path);
          if (!existsSync(abs)) problems.push({ file, line: i + 1, message: `links to ${target}, which does not exist` });
        }
      }
    }
    return problems;
  },
};
