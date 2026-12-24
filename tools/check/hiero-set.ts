// Reads the test set of the hieroglyph engine and the corpus of royal names.
//
// tests/fixtures/hiero/test-set.json holds the strings of docs/engineering/05-hieroglyphs.md, section 6.
// No string is typed from memory: each one is a line of the Wikipedia corpus, a character sequence of the
// Unicode Standard, or the wordmark of the specification. This module turns each entry into Unicode text.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isSign } from '../../site/lib/hiero/chars.ts';
import { MdcError, mdcToUnicode, signForCode } from '../../site/lib/hiero/mdc.ts';
import { ROOT } from './lib.ts';

export const TEST_SET = 'tests/fixtures/hiero/test-set.json';
export const CORPUS = 'tests/fixtures/hiero/wikipedia-royal-names.jsonl';

export type CorpusRow = { article: string; revision: number; timestamp: string; parameter: string; mdc: string };

type Entry = {
  id: string;
  what: string;
  source: 'wikipedia' | 'unicode' | 'specification' | 'frame-test';
  article?: string;
  parameter?: string;
  mdc?: string;
  ring?: 'cartouche' | 'serekh';
  frame?: string;
  damageFirst?: boolean;
  rtl?: boolean;
  codes?: string;
  codePoints?: string;
  figure?: string;
  /** How many groups of the string the engine draws as SVG. Left out when it is none. */
  fallbacks?: number;
};

export type TestString = {
  id: string;
  /** What the string is, in plain words. It is also the label that a screen reader reads in the test page. */
  what: string;
  source: Entry['source'];
  /** Where the string comes from, for a person to check. */
  cite: string;
  /** The Manuel de Codage that the engine converted, when the entry has one. */
  mdc: string | null;
  text: string;
  warnings: string[];
  rtl: boolean;
  /** How many groups the engine must draw as SVG: a lost sign, a damage mark or a rotated sign. */
  fallbacks: number;
};

export function readCorpus(): CorpusRow[] {
  return readFileSync(resolve(ROOT, CORPUS), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as CorpusRow);
}

const DAMAGED = 0x13455;
const RING_SIGNS = new Set([0x13258, 0x13259, 0x1325a, 0x13286, 0x13288, 0x13379, 0x1342f]);

/** The Manuel de Codage of an entry with its ring or frame around it. */
function framed(entry: Entry): string {
  const mdc = entry.mdc!;
  if (entry.ring === 'cartouche') return `<-${mdc}->`;
  if (entry.ring === 'serekh') return `<S-${mdc}->`;
  if (entry.frame) {
    const [open, close] = entry.frame.split(' ');
    return open + mdc.replace(/^<-/, '').replace(/->$/, '') + close;
  }
  return mdc;
}

/** Every string of the test set as Unicode text. `problems` lists the entries that could not be read. */
export function readTestSet(): { strings: TestString[]; problems: string[] } {
  const file = JSON.parse(readFileSync(resolve(ROOT, TEST_SET), 'utf8')) as { strings: Entry[] };
  const corpus = readCorpus();
  const strings: TestString[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const entry of file.strings) {
    if (seen.has(entry.id)) problems.push(`${entry.id}: the id is used twice`);
    seen.add(entry.id);
    let text = '';
    let cite = '';
    let mdc: string | null = null;
    let warnings: string[] = [];
    if (entry.source === 'wikipedia' || entry.source === 'frame-test') {
      const row = corpus.find(
        (r) => r.article === entry.article && r.parameter === entry.parameter && r.mdc === entry.mdc,
      );
      if (!row) {
        problems.push(`${entry.id}: no line of ${CORPUS} has this article, parameter and code`);
        continue;
      }
      cite = `English Wikipedia, "${row.article}", revision ${row.revision}, parameter ${row.parameter}`;
      mdc = framed(entry);
      try {
        ({ text, warnings } = mdcToUnicode(mdc));
      } catch (error) {
        if (!(error instanceof MdcError)) throw error;
        problems.push(`${entry.id}: ${error.message}`);
        continue;
      }
      if (entry.damageFirst) {
        const cps = Array.from(text, (ch) => ch.codePointAt(0)!);
        const first = cps.findIndex((cp) => isSign(cp) && !RING_SIGNS.has(cp));
        cps.splice(first + 1, 0, DAMAGED);
        text = String.fromCodePoint(...cps);
      }
    } else if (entry.source === 'unicode') {
      cite = `The Unicode Standard 17.0, chapter 11, ${/^\d+-\d+$/.test(entry.figure!) ? 'Figure ' : 'section '}${entry.figure}`;
      text = String.fromCodePoint(...entry.codePoints!.split(' ').map((hexCp) => parseInt(hexCp, 16)));
    } else {
      cite = 'docs/engineering/05-hieroglyphs.md, section 5';
      const cps = entry.codes!.split(' ').map((code) => signForCode(code));
      if (cps.includes(undefined)) {
        problems.push(`${entry.id}: a code of "${entry.codes}" is not a known sign`);
        continue;
      }
      text = String.fromCodePoint(...(cps as number[]));
    }
    strings.push({ id: entry.id, what: entry.what, source: entry.source, cite, mdc, text, warnings, rtl: entry.rtl === true, fallbacks: entry.fallbacks ?? 0 });
  }
  return { strings, problems };
}
