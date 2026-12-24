// The harvest manifest: one line for every harvested file, with its licence string and its source address.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './jsonl.ts';
import { RAW } from './paths.ts';

export type ManifestLine = {
  source: string; source_id?: string; local_path: string; source_url?: string; license?: string;
  timestamp_utc?: string; kind?: string; credit?: string; title?: string;
};

/** Manifest lines by local path, for the paths that start with one of the given prefixes. */
export function manifestFor(prefixes: string[]): Map<string, ManifestLine> {
  const out = new Map<string, ManifestLine>();
  const file = join(RAW, 'manifests', 'harvest_manifest.jsonl');
  if (!existsSync(file)) return out;
  for (const line of readJsonl<ManifestLine>(file)) {
    if (line?.local_path && prefixes.some((p) => line.local_path.startsWith(p))) out.set(line.local_path, line);
  }
  return out;
}

/** The month of the harvest ("2026-12") from the earliest line, for the `at` of a source reference. */
export function harvestMonth(lines: Iterable<ManifestLine>): string | undefined {
  let min: string | undefined;
  for (const l of lines) if (l.timestamp_utc && (!min || l.timestamp_utc < min)) min = l.timestamp_utc;
  return min?.slice(0, 7);
}
