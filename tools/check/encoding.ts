// check:encoding. Every text file is valid UTF-8. This museum's own files are also in NFC, have no control
// characters, no replacement character, no byte order mark, Unix line ends, and balanced bidirectional controls.
import { bidiProblem, controlProblem, isOwn, isText, read, trackedFiles, type Check, type Problem } from './lib.ts';

export const encoding: Check = {
  name: 'encoding',
  about: 'UTF-8, NFC, no control characters, balanced bidirectional controls',
  run() {
    const problems: Problem[] = [];
    const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    for (const file of trackedFiles()) {
      if (!isText(file)) continue;
      let text: string;
      try {
        text = strict.decode(read(file));
      } catch {
        problems.push({ file, message: 'is not valid UTF-8' });
        continue;
      }
      if (!isOwn(file)) continue;
      if (text.includes('\r')) problems.push({ file, message: 'has carriage returns; use Unix line ends' });
      if (text.length > 0 && !text.endsWith('\n')) problems.push({ file, message: 'does not end with a line end' });
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].replace(/\r$/, '');
        if (line !== line.normalize('NFC')) {
          problems.push({ file, line: i + 1, message: 'is not in Unicode normal form C (NFC)' });
        }
        const control = controlProblem(line);
        if (control) problems.push({ file, line: i + 1, message: `contains ${control}` });
        const bidi = bidiProblem(line);
        if (bidi) problems.push({ file, line: i + 1, message: bidi });
        // A source that gives its text for a web page leaves "Ka&#39;ba"; the builder escapes the "&", and the visitor sees the code.
        const left = file.startsWith('data/') ? /&(?:#\d{1,6}|#x[0-9a-f]{1,5}|amp|lt|gt|quot|apos|nbsp);/i.exec(line) : null;
        if (left) problems.push({ file, line: i + 1, message: `holds a character reference in its text: ${line.slice(Math.max(0, left.index - 20), left.index + left[0].length)}` });
      }
    }
    return problems;
  },
};
