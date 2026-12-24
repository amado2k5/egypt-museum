// Prints the hash of a word for schema/names-guard.json, so that the word itself does not stand in the repository.
//   node tools/ingest/names-guard.ts <word or two words> [...]
import { wordHash } from './lib/names-guard.ts';
for (const w of process.argv.slice(2)) console.log(wordHash(w));
