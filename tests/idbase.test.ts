import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { baseCommit, idsAt, lostIds } from '../tools/check/idbase.ts';

test('an id that is neither an id nor an alias now is lost; an alias keeps it', () => {
  const before = ['object/metternich-stela', 'object/rosetta-stone', 'monument/temple-of-dendur'];
  assert.deepEqual(lostIds(before, ['object/met-546037', 'object/rosetta-stone']), ['monument/temple-of-dendur', 'object/metternich-stela']);
  assert.deepEqual(lostIds(before, ['object/met-546037', 'object/Metternich-Stela', 'object/rosetta-stone', 'monument/temple-of-dendur']), []);
});

test('the ids and the aliases of a commit are read from git, and a commit that is not there is none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'egypt-ids-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    git('init', '-q');
    mkdirSync(join(dir, 'data', 'object'), { recursive: true });
    const file = join(dir, 'data', 'object', 'x-00.jsonl');
    writeFileSync(file, '{"id":"object/a","label":"A","ext":{"id":"object/no"},"aliases":["object/old-a","object/older-a"]}\n{"id":"object/b","label":"B"}\n');
    git('add', '.'); git('commit', '-q', '-m', 'one');
    writeFileSync(file, '{"id":"object/b","label":"B"}\n');
    git('add', '.'); git('commit', '-q', '-m', 'two');
    const base = baseCommit('HEAD^1', dir)!;
    assert.match(base, /^[0-9a-f]{40}$/);
    assert.deepEqual(idsAt(base, dir).sort(), ['object/a', 'object/b', 'object/old-a', 'object/older-a']);
    assert.deepEqual(lostIds(idsAt(base, dir), idsAt('HEAD', dir)), ['object/a', 'object/old-a', 'object/older-a']);
    assert.equal(baseCommit('no-such-commit', dir), undefined);
    // No origin/main and nothing asked: there is no base, and the check says so.
    assert.equal(baseCommit('', dir), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
