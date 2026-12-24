import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';

// tools/library/ocr-queue.py runs the OCR script over the PDFs of library books. Its unit tests cover the rules
// that need no PDF: which files of a folder are read, when an output folder is complete, and how an argument
// becomes Internet Archive identifiers. They need Python 3 and nothing else.
test('the OCR runner passes its unit tests', () => {
  const root = resolve(import.meta.dirname, '..');
  const run = spawnSync('python3', ['tests/library/test_ocr_queue.py'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 must be on the path');
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});

// tools/library/ocr-vision.py reads scans with Apple Vision. Its unit tests cover the parts that need no PDF and
// no Mac: the resolution a page is drawn at, the merge of two readings of a page, and the order of the lines.
test('the Vision script passes its unit tests', () => {
  const root = resolve(import.meta.dirname, '..');
  const run = spawnSync('python3', ['tests/library/test_ocr_vision.py'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 must be on the path');
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});
