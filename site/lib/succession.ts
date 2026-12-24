// The rulers of Egypt one after the other, laid over the neighbours in time: the page of Nasser leads back to Naguib and
// on to Sadat, and not to the politicians who were born in the years beside his own. The offices of rule and the years
// come from the same table and the same reading as the page /time/rulers/ (schema/rulers.json, calendar.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reignsOf, ruleYears, type Item, type Reign, type RulerRules } from './calendar.ts';

export type Person = Item & { nb?: Partial<Record<string, string>> };
export type Office = { id: string; under?: boolean };

/** The rules of the page of the rulers. `chapters` gives the years of an office that is rule in the years of one chapter. */
export function rulerRules(root: string, chapters: { id: string; start: number; end: number | null }[]): RulerRules {
  const rules = JSON.parse(readFileSync(join(root, 'schema', 'rulers.json'), 'utf8')) as RulerRules;
  for (const o of rules.offices) {
    if (!o.within) continue;
    const c = chapters.find((x) => x.id === o.within);
    if (!c) throw new Error(`schema/rulers.json names the chapter ${o.within} for ${o.id}; there is no such chapter`);
    // A chapter holds its first year and not its last.
    o.years = [c.start, c.end === null ? new Date().getUTCFullYear() : c.end - 1];
  }
  return rules;
}

/** Two rules that lie this many years apart still follow each other: the sources differ by a year or two. */
const BESIDE = 3;
/** Beyond this the ruler before is no neighbour. */
const FAR = 100;

type Rule = { p: Person; x: Reign; a: number; b: number };

/** The ruler before and the ruler after each ruler whose years are known, by the id of the person. */
export function succession(people: Iterable<Person>, rules: RulerRules, isHouse: (id: string) => boolean): Map<string, { e?: string; l?: string }> {
  const list: Rule[] = [];
  for (const p of people) {
    for (const x of reignsOf(p, rules, isHouse)) {
      const y = x.kind === 'office' ? ruleYears(x) : undefined;
      if (y) list.push({ p, x, a: y[0], b: y[1] });
    }
  }
  const under = new Set(rules.offices.filter((o) => o.under).map((o) => o.id));
  const offices = new Set(rules.offices.map((o) => o.id));
  // The source itself says who came before in an office of rule.
  const said = new Map<string, Set<string>>();
  for (const { p } of list) {
    const before = (p.rel ?? []).filter((e) => e[0] === 'successor_of' && offices.has(String(e[2]?.office ?? ''))).map((e) => e[1]);
    if (before.length) said.set(p.id, new Set(before));
  }
  const rank = (me: Rule, o: Rule, before: boolean): number => {
    if (before ? said.get(me.p.id)?.has(o.p.id) : said.get(o.p.id)?.has(me.p.id)) return 0;
    if (me.x.officeId === o.x.officeId) return me.x.house === o.x.house ? 1 : 2;
    return under.has(me.x.officeId ?? '') === under.has(o.x.officeId ?? '') ? 3 : 4;
  };
  const best = (me: Rule, before: boolean): string | undefined => {
    let found: { id: string; key: number[] } | undefined;
    for (const o of list) {
      if (o.p.id === me.p.id) continue;
      const gap = before ? me.a - o.b : o.a - me.b;
      const late = before ? o.a < me.a || (o.a === me.a && o.b <= me.a) : o.b > me.b || (o.b === me.b && o.a >= me.b);
      if (!late || gap < -BESIDE || gap > FAR) continue;
      const k = rank(me, o, before);
      // A ruler of another office is a neighbour only where the years touch.
      if (gap > BESIDE && k > 2) continue;
      const key = [k === 0 ? 0 : gap > BESIDE ? 2 : 1, k, Math.abs(gap), before ? -o.a : o.b];
      const less = !found || key.some((v, i) => v < found!.key[i] && key.slice(0, i).every((w, j) => w === found!.key[j]));
      if (less) found = { id: o.p.id, key };
    }
    return found?.id;
  };
  const mine = new Map<string, Rule[]>();
  for (const r of list) { const l = mine.get(r.p.id); if (l) l.push(r); else mine.set(r.p.id, [r]); }
  const out = new Map<string, { e?: string; l?: string }>();
  for (const [id, own] of mine) {
    const first = own.reduce((p, q) => (q.a < p.a ? q : p));
    const last = own.reduce((p, q) => (q.b > p.b ? q : p));
    const e = best(first, true);
    const l = best(last, false);
    if (e || l) out.set(id, { ...(e ? { e } : {}), ...(l ? { l } : {}) });
  }
  return out;
}
