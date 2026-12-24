import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';

// tools/ingest/library-matches.py is written in Python because it reads the SQLite index of the library.
// Its unit tests build a small index of their own; they need Python 3 with SQLite FTS5 and nothing else.
test('the library matcher passes its unit tests', () => {
  const root = resolve(import.meta.dirname, '..');
  const run = spawnSync('python3', ['tests/library/test_matches.py'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 must be on the path');
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});
