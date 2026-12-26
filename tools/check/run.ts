// Runs the checks. `node tools/check/run.ts` runs all; `node tools/check/run.ts encoding hygiene` runs those named.
// A check passes when it reports no problem. Checks are never weakened to pass: fix the cause.
import { accounts, textlinks } from './accounts.ts';
import { addressesCheck, lockCheck } from './addresses.ts';
import { BUILT } from './built.ts';
import { cites } from './cites.ts';
import { closedCheck } from './closed-sites.ts';
import { contrastCheck } from './contrast.ts';
import { doclinks } from './doclinks.ts';
import { encoding } from './encoding.ts';
import { gapsCheck } from './gaps.ts';
import { hiero } from './hiero.ts';
import { honorificsCheck } from './honorifics.ts';
import { hygiene } from './hygiene.ts';
import type { Check } from './lib.ts';
import { licences } from './media.ts';
import { reviewed } from './media-review.ts';
import { quranCheck } from './quran.ts';
import { safetyCheck } from './hard-block.ts';
import { idsCheck, schemaCheck, sourcesCheck } from './records.ts';
import { searchCheck, textCheck } from './search.ts';
import { livesCheck } from './lives.ts';
import { rawCheck, valuesCheck } from './words.ts';

// Fast checks first, so a defect is reported in seconds. The checks of the built site come last; they need
// `npm run build` first.
export const CHECKS: Check[] = [hygiene, encoding, safetyCheck, honorificsCheck, quranCheck, idsCheck, addressesCheck, gapsCheck, schemaCheck, sourcesCheck, closedCheck, valuesCheck, rawCheck, livesCheck, licences, reviewed, cites, accounts, textlinks, hiero, doclinks,
  contrastCheck, ...BUILT, lockCheck, searchCheck, textCheck];

const wanted = process.argv.slice(2);
const unknown = wanted.filter((w) => !CHECKS.some((c) => c.name === w));
if (unknown.length) {
  console.error(`Unknown check: ${unknown.join(', ')}. Known: ${CHECKS.map((c) => c.name).join(', ')}`);
  process.exit(2);
}
const todo = wanted.length ? CHECKS.filter((c) => wanted.includes(c.name)) : CHECKS;
const MAX_SHOWN = 40;
let failed = 0;
for (const check of todo) {
  const start = performance.now();
  const problems = await check.run();
  const ms = Math.round(performance.now() - start);
  if (problems.length === 0) {
    console.log(`ok    ${check.name.padEnd(14)} ${check.about}${check.note ? `; ${check.note}` : ''} (${ms} ms)`);
    continue;
  }
  failed++;
  console.log(`FAIL  ${check.name.padEnd(14)} ${problems.length} problem(s) (${ms} ms)`);
  for (const p of problems.slice(0, MAX_SHOWN)) {
    console.log(`      ${p.file}${p.line ? ':' + p.line : ''}: ${p.message}`);
  }
  if (problems.length > MAX_SHOWN) console.log(`      … and ${problems.length - MAX_SHOWN} more`);
}
console.log(failed ? `\n${failed} of ${todo.length} checks failed.` : `\nAll ${todo.length} checks passed.`);
process.exit(failed ? 1 : 0);
