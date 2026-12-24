// Compares the signs that this engine writes for each royal name with the signs that Wikipedia itself shows.
//
// Wikipedia's WikiHiero extension draws a <hiero> tag as Unicode characters, each in an element whose `title`
// is the code that the editor typed (a few signs are pictures; they carry the code too). This tool sends every
// name of tests/fixtures/hiero/wikipedia-royal-names.jsonl to the MediaWiki API (action=parse), reads the signs
// of the answer in order, and compares them with the signs of mdcToUnicode() for the same code.
// It answers one question: does this engine read a code as the same sign as Wikipedia does? It asks the same
// for each phonetic code and each WikiHiero code of the tables.
//
// Run by hand; it uses the network:   node tools/hiero/compare-wikihiero.ts
// The answers are kept in .cache/hiero/ (not in git). The text of Wikipedia is CC BY-SA 4.0.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isLostSign, isSign } from '../../site/lib/hiero/chars.ts';
import { MdcError, mdcToUnicode, signForCode } from '../../site/lib/hiero/mdc.ts';
import { tables } from '../../site/lib/hiero/data.ts';
import { readCorpus } from '../check/hiero-set.ts';
import { ROOT } from '../check/lib.ts';

const API = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT = 'islam.museum research (https://islam.museum)';
const CACHE = resolve(ROOT, '.cache/hiero/wikihiero-parse.json');
const CODES_CACHE = resolve(ROOT, '.cache/hiero/wikihiero-codes.json');
const BATCH = 50;
// The signs of the rings. WikiHiero draws a ring with borders, so they are not in its answer.
const RING = new Set([0x13258, 0x13259, 0x1325a, 0x1325b, 0x1325c, 0x1325d, 0x13282, 0x13286, 0x13287, 0x13379, 0x1337a, 0x1337b, 0x1342f]);
const LOST: Record<string, number> = { HASH: 0x13443, hatching: 0x13443, Q_HASH: 0x13444, V_HASH: 0x13445, H_HASH: 0x13446 };

type Shown = { code: string; cp: number | null };

/** The signs of one answer of WikiHiero, in the order of the document. */
function shownSigns(html: string): Shown[] {
  const out: Shown[] = [];
  const pattern = /<span class="mw-hiero-sign[^"]*"[^>]*title="([^"]*)"[^>]*><span[^>]*>([^<]*)<\/span>|<img[^>]*title="([^"]*)"[^>]*>/g;
  for (const match of html.matchAll(pattern)) {
    // A ready-made group ("D&t&N17") can be one composite character at Wikipedia. It is compared by its code.
    if (match[1] !== undefined) out.push({ code: match[1], cp: match[1].includes('&amp;') ? null : (match[2].codePointAt(0) ?? null) });
    else out.push({ code: match[3], cp: null });
  }
  return out;
}

async function parseBatch(codes: string[]): Promise<string[]> {
  const text = codes.map((mdc, i) => `<div id="n${i}"><hiero>${mdc}</hiero></div>`).join('\n');
  const body = new URLSearchParams({
    action: 'parse', format: 'json', formatversion: '2', contentmodel: 'wikitext', prop: 'text',
    disablelimitreport: '1', text,
  });
  const response = await fetch(API, { method: 'POST', body, headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`the API answered ${response.status}`);
  const html = ((await response.json()) as { parse: { text: string } }).parse.text;
  const parts = html.split(/<div id="n\d+">/).slice(1);
  if (parts.length !== codes.length) throw new Error('the answer does not have one part for each name');
  return parts;
}

const corpus = [...new Set(readCorpus().map((row) => row.mdc))];
const readable: { mdc: string; text: string }[] = [];
// WikiHiero prints a number as digits. This engine writes it with numeral signs, so such a name cannot agree.
const withNumber = corpus.filter((mdc) => /(^|[\s\-:*(<])[0-9]+($|[\s\-:*)>])/.test(mdc));
for (const mdc of corpus) {
  if (withNumber.includes(mdc)) continue;
  try {
    readable.push({ mdc, text: mdcToUnicode(mdc).text });
  } catch (error) {
    if (!(error instanceof MdcError)) throw error;
  }
}

const cache: Record<string, string> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const missing = readable.filter((name) => cache[name.mdc] === undefined);
for (let from = 0; from < missing.length; from += BATCH) {
  const batch = missing.slice(from, from + BATCH);
  const parts = await parseBatch(batch.map((name) => name.mdc));
  for (const [i, name] of batch.entries()) cache[name.mdc] = parts[i];
  mkdirSync(resolve(ROOT, '.cache/hiero'), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cache));
  console.error(`asked Wikipedia for ${Math.min(from + BATCH, missing.length)} of ${missing.length} names`);
  await new Promise((done) => setTimeout(done, 1000));
}

// What Wikipedia shows for one name, as the code points this engine expects. A picture is compared by its
// code: one sign, a lost sign, a blank (not counted), or a ready-made group such as "n&t&f".
function expectedSigns(shown: Shown[], pictures: Map<string, number>): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  for (const { code, cp } of shown) {
    if (cp !== null) {
      out.push(cp);
      continue;
    }
    const first = code.replace(/&amp;/g, '&').split(' ')[0]; // a title such as "R8A [nTrw]" or "n&t&f"
    pictures.set(first, (pictures.get(first) ?? 0) + 1);
    if (/SPACE$/.test(first)) continue;
    if (LOST[first]) out.push(LOST[first]);
    else if (first.includes('&')) {
      // A ready-made group: one picture for several signs.
      out.push(...first.split('&').map((part) => signForCode(part)));
    } else out.push(signForCode(first));
  }
  return out;
}

const show = (cp: number | undefined): string => (cp === undefined ? 'a code that this engine does not know' : `U+${cp.toString(16).toUpperCase()}`);
let same = 0;
let signsCompared = 0;
const asPicture = new Map<string, number>();
const differences: string[] = [];
for (const { mdc, text } of readable) {
  const mine = Array.from(text, (ch) => ch.codePointAt(0)!).filter((cp) => (isSign(cp) && !RING.has(cp)) || isLostSign(cp));
  const theirs = expectedSigns(shownSigns(cache[mdc]), asPicture);
  let fault = mine.length === theirs.length ? '' : `${mine.length} signs here, ${theirs.length} at Wikipedia`;
  for (let i = 0; !fault && i < mine.length; i++) {
    signsCompared++;
    if (theirs[i] !== mine[i]) fault = `sign ${i + 1}: here ${show(mine[i])}, Wikipedia ${show(theirs[i])}`;
  }
  if (fault) differences.push(`${mdc}  ->  ${fault}`);
  else same++;
}
console.log(`${corpus.length} different codes in the corpus; ${withNumber.length} hold a number and are left out; this engine reads ${readable.length} of the others.`);
console.log(`Same signs in the same order as Wikipedia: ${same} of ${readable.length} (${signsCompared} signs compared).`);
console.log(`Wikipedia draws these as pictures; they are compared by their code: ${[...asPicture].map(([code, n]) => `${code} (${n})`).join(', ') || 'none'}`);
if (differences.length) console.log(`Different:\n${differences.join('\n')}`);

// The second question: does each phonetic code and each WikiHiero code of the tables mean the same sign there?
const table = [...tables().phonemes.keys(), ...tables().wikihiero.keys()];
const single: Record<string, string> = existsSync(CODES_CACHE) ? JSON.parse(readFileSync(CODES_CACHE, 'utf8')) : {};
const unasked = table.filter((code) => single[code] === undefined);
for (let from = 0; from < unasked.length; from += 200) {
  const batch = unasked.slice(from, from + 200);
  const parts = await parseBatch(batch);
  for (const [i, code] of batch.entries()) single[code] = parts[i];
  writeFileSync(CODES_CACHE, JSON.stringify(single));
  await new Promise((done) => setTimeout(done, 1000));
}
let codesSame = 0;
const codeDifferences: string[] = [];
for (const code of table) {
  const theirs = expectedSigns(shownSigns(single[code]), new Map());
  if (theirs.length === 1 && theirs[0] === signForCode(code)) codesSame++;
  else codeDifferences.push(`${code}: here ${show(signForCode(code))}, Wikipedia ${theirs.map(show).join(' ') || 'nothing'}`);
}
console.log(`Phonetic and WikiHiero codes of the tables that Wikipedia reads as the same sign: ${codesSame} of ${table.length}.`);
if (codeDifferences.length) console.log(`Different:\n${codeDifferences.join('\n')}`);
process.exit(differences.length || codeDifferences.length ? 1 : 0);
