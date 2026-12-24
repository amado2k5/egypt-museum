// The rulers of Egypt one after the other, laid over the neighbours in time: the page of Nasser leads back to Naguib and
// on to Sadat, and not to the politicians who were born in the years beside his own. The offices of rule and the years
// come from the same table and the same reading as the page /time/rulers/ (schema/rulers.json, calendar.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reignsOf, ruleYears, type Item, type RulerRules } from './calendar.ts';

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

/** Beyond this many years the ruler before is no neighbour. */
const FAR = 100;

/** What the order of the rulers needs of one rule: who, the years, and the number of the dynasty where there is one. */
export type Place = { person: string; a: number; b: number; dynasty?: number };

/** For each ruler, the people whom the source names as the one before in an office of rule. */
export function namedBefore(people: Iterable<Person>, rules: RulerRules): Map<string, Set<string>> {
  const offices = new Set(rules.offices.map((o) => o.id));
  const said = new Map<string, Set<string>>();
  for (const p of people) {
    const before = (p.rel ?? []).filter((e) => e[0] === 'successor_of' && offices.has(String(e[2]?.office ?? ''))).map((e) => e[1]);
    if (before.length) said.set(p.id, new Set(before));
  }
  return said;
}

/**
 * The order of the rulers, on the page of the rulers and in the steps from one ruler to the next: by the first year,
 * then the dynasty, then the last year. Four emperors of the year 238 began in the same year: among those the source
 * itself says who came after whom.
 */
export function inOrder<T>(list: T[], at: (x: T) => Place, said: Map<string, Set<string>>): T[] {
  const sorted = list.map((x) => ({ x, y: at(x) })).sort((p, q) => p.y.a - q.y.a || (p.y.dynasty ?? 99) - (q.y.dynasty ?? 99) || p.y.b - q.y.b || (p.y.person < q.y.person ? -1 : p.y.person > q.y.person ? 1 : 0));
  const out: typeof sorted = [];
  // One whom somebody follows stands after one whom nobody follows: Pupienus comes straight before Gordian III.
  const leads = new Set([...said.values()].flatMap((before) => [...before]));
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j < sorted.length && sorted[j]!.y.a === sorted[i]!.y.a) j++;
    const open = sorted.slice(i, j);
    // The first of the group whom nobody else of the group comes before; in a ring the first one.
    while (open.length) {
      const free = open.filter((p) => !open.some((q) => q !== p && q.y.person !== p.y.person && said.get(p.y.person)?.has(q.y.person)));
      const next = free.find((p) => !leads.has(p.y.person)) ?? free[0] ?? open[0]!;
      open.splice(open.indexOf(next), 1);
      out.push(next);
    }
    i = j;
  }
  return out.map((o) => o.x);
}

/**
 * The ruler before and the ruler after each ruler whose years are known, by the id of the person. The rulers stand in
 * one line, in the order of the page of the rulers, and each stands in it once, at the first rule: so a step "Later"
 * and a step "Earlier" lead back to the same page. A governor under an emperor or a sultan is no neighbour of the
 * emperor: such governors have a line of their own. Where the country had no ruler above the governor for most of
 * these years, as under the caliphs of Damascus and Baghdad, the governors are the line.
 */
export function succession(people: Iterable<Person>, rules: RulerRules, isHouse: (id: string) => boolean, dynastyOf: (house: string) => number | undefined = () => undefined): Map<string, { e?: string; l?: string }> {
  const all = [...people];
  const under = new Set(rules.offices.filter((o) => o.under).map((o) => o.id));
  const list: (Place & { under: boolean })[] = [];
  for (const p of all) {
    for (const x of reignsOf(p, rules, isHouse)) {
      const y = x.kind === 'office' ? ruleYears(x) : undefined;
      if (y) list.push({ person: p.id, a: y[0], b: y[1], under: under.has(x.officeId ?? ''), dynasty: x.house ? dynastyOf(x.house) : undefined });
    }
  }
  const held = new Set<number>();
  for (const r of list) if (!r.under) for (let y = r.a; y <= r.b; y++) held.add(y);
  const alone = (r: Place) => { let n = 0; for (let y = r.a; y <= r.b; y++) if (!held.has(y)) n++; return n * 2 > r.b - r.a + 1; };
  const first = [new Map<string, Place>(), new Map<string, Place>()] as const;
  // The last year of all rules of a person: a second reign can reach nearer to the next ruler.
  const last = new Map<string, number>();
  for (const r of list) {
    const line = first[r.under && !alone(r) ? 1 : 0];
    last.set(r.person, Math.max(last.get(r.person) ?? r.b, r.b));
    const had = line.get(r.person);
    if (!had || r.a < had.a) line.set(r.person, r);
  }
  // A governor who later ruled alone stands in the first line only.
  for (const id of first[0].keys()) first[1].delete(id);
  const said = namedBefore(all, rules);
  const out = new Map<string, { e?: string; l?: string }>();
  for (const line of first) {
    const order = inOrder([...line.values()], (x) => x, said);
    for (let i = 1; i < order.length; i++) {
      const [p, q] = [order[i - 1]!, order[i]!];
      if (q.a - last.get(p.person)! > FAR) continue;
      out.set(p.person, { ...out.get(p.person), l: q.person });
      out.set(q.person, { ...out.get(q.person), e: p.person });
    }
  }
  return out;
}
