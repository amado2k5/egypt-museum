// People who are tied to each other, or to an event, and who did not live at that time (decision D261). A father who died before the
// birth of his child by more than a year, a wife born after the death of her husband, a pupil born after his teacher had died, a
// general who fell before the war began: one of the statements of the source is wrong. The weaker one is left out by a row of
// schema/record-fixes.json (`leftOut`), with the reason. Dates that are known to the year are compared to the year.
//
// Most people of ancient Egypt have only a rough date, and there a second rule looks: two people with a tie are widely apart when
// more than 60 years lie between the longest lives that their dates allow. Wikidata had made one sister of two princesses called
// Sitamun, so Amenhotep I stood among the brothers of a girl who lived 150 years after him, and every statement had its source.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DateV, Rec } from '../ingest/lib/types.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

type Life = Pick<Rec, 'id' | 'start' | 'end'>;
const SHARP = new Set(['day', 'month', 'year']);
const year = (d: DateV | undefined): number | undefined => (d && SHARP.has(d.p ?? 'year') ? d.y : undefined);

/** Ties between people who must have met, and the years that a rough date can be wrong. */
const MET = new Set(['child_of', 'sibling_of', 'spouse_of', 'student_of']);
const SLACK: Record<string, number> = { millennium: 500, century: 50, decade: 5, circa: 15 };
const APART = 60;

/** The first and the last year in which a person can have lived; 80 years stand for the end that is not known. */
export function longestLife({ start, end }: Pick<Life, 'start' | 'end'>): [number, number] | undefined {
  const slack = (d: DateV): number => SLACK[d.p ?? ''] ?? 0;
  if (!start && !end) return undefined;
  return [start ? start.y - slack(start) : end!.y - slack(end!) - 80, end ? end.y + slack(end) : start!.y + slack(start!) + 80];
}

/** Why two records cannot have the tie, or nothing. `a` has the relation, `b` is its target. */
export function notAtOneTime(pred: string, a: Life, b: Life): string | undefined {
  const [born, died, from, to] = [year(a.start), year(a.end), year(b.start), year(b.end)];
  const after = (x: number | undefined, y: number | undefined, by = 0) => x !== undefined && y !== undefined && x > y + by;
  if (pred === 'child_of' && after(born, to, 1)) return `was born in ${born}, and the parent died in ${to}`;
  if (pred === 'spouse_of' || pred === 'student_of') {
    if (after(born, to)) return `was born in ${born}, and the other died in ${to}`;
    if (after(from, died)) return `died in ${died}, and the other was born in ${from}`;
  }
  if (pred === 'participated_in' || pred === 'died_in') {
    if (!b.id.startsWith('event/')) return undefined;
    if (after(born, to ?? from)) return `was born in ${born}, after the event (${to ?? from})`;
    if (after(from, died)) return `died in ${died}, before the event (${from})`;
  }
  const [x, y] = [longestLife(a), longestLife(b)];
  if (MET.has(pred) && x && y) {
    const gap = Math.max(x[0] - y[1], y[0] - x[1]);
    if (gap > APART) return `and the other lived at least ${gap} years apart`;
  }
  return undefined;
}

export const livesCheck: Check = {
  name: 'lives',
  about: 'people who are tied to each other or to an event lived at one time',
  run() {
    const problems: Problem[] = [];
    const life = new Map<string, Life>();
    const people: { file: string; line: number; rec: Rec }[] = [];
    for (const cls of ['event', 'person']) {
      const dir = join(ROOT, 'data', cls);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir).sort()) {
        if (!f.endsWith('.jsonl')) continue;
        readFileSync(join(dir, f), 'utf8').split('\n').forEach((text, i) => {
          if (!text) return;
          const rec = JSON.parse(text) as Rec;
          life.set(rec.id, { id: rec.id, start: rec.start, end: rec.end });
          if (cls === 'person') people.push({ file: `data/${cls}/${f}`, line: i + 1, rec });
        });
      }
    }
    for (const { file, line, rec } of people) for (const [pred, to] of rec.rel ?? []) {
      const other = life.get(to);
      const why = other && notAtOneTime(pred, rec, other);
      if (why) problems.push({ file, line, message: `${rec.id} ${pred} ${to}: ${rec.label} ${why}` });
    }
    return problems;
  },
};
