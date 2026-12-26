// islam.museum's cleanup must spare the folder of this museum.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEANUP, assertProtected, protectedFolders } from '../../tools/deploy/protected-folder.mjs';

const script = (list) => `// A list: 'comment'\nconst OTHER = new Set(['egypt']);\nconst SEPARATE = new Set([${list}]);\nfor (const folder of SEPARATE) console.log(folder);\n`;
const WITH = script("'_r2-sync', 'games', // 'sudan'\n  'egypt', 'morocco'");
const WITHOUT = script("'_r2-sync', 'games', /* 'egypt', */ 'morocco'");
const serve = (text, status = 200) => { const asked = []; return { asked, pause: async () => {}, fetch: async (url, init) => { asked.push([url, init.headers['user-agent']]); return new Response(text, { status }); } }; };

test('the list is read from the script, without its comments', () => {
  assert.deepEqual(protectedFolders(WITH), ['_r2-sync', 'games', 'egypt', 'morocco']);
  assert.deepEqual(protectedFolders(WITHOUT), ['_r2-sync', 'games', 'morocco']);
});

test('the folder on the list passes; a folder that stands only in a comment or in another list does not', async () => {
  const good = serve(WITH);
  assert.equal(await assertProtected(good), 'egypt');
  assert.deepEqual(good.asked, [[CLEANUP, 'islam.museum research (https://islam.museum)']]);
  await assert.rejects(assertProtected(serve(WITHOUT)), /the folder egypt\/ is not on the list SEPARATE/);
});

test('it fails closed: no answer, another answer, or a script without a plain list', async () => {
  const gone = serve('not found', 404);
  await assert.rejects(assertProtected(gone), /could not be read \(.*HTTP 404.*it is not known whether the folder egypt\/ is safe/);
  assert.equal(gone.asked.length, 3);
  for (const text of ['', '<html>', "const KEEP = new Set(['egypt']);", `${WITH}\n${WITH}`]) await assert.rejects(assertProtected(serve(text)), /was not found/);
  for (const text of [script("...MORE, 'egypt'"), script('')]) await assert.rejects(assertProtected(serve(text)), /cannot be read/);
});
