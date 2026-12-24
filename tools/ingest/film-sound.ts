// The films and sounds of the exhibit "Film, sound and shapes".
//   node tools/ingest/film-sound.ts
//
// It reads the choice of the museum (schema/film-sound-shapes.json, `pieces`), the numbers of the finished files
// ($EGYPT_WORK/media-work/<kind>/<slug>.json, written by tools/media/av.ts) and the captions
// (content/en/av/<slug>.<language>.vtt), and writes data/media/film-sound-00.jsonl. A piece stands on the page of
// each record that it names in `rel`.
//
// The tool stops when a piece has no words for a visitor who does not see or hear it, when speech or sound of a
// film has no captions, or when it does not say why the museum may show it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clock, readVtt, secondsOf, vttFaults } from '../media/lib/vtt.ts';
import { playFaults } from '../check/media.ts';
import type { Piece } from '../media/av.ts';
import { writeShards } from './lib/jsonl.ts';
import { ROOT, WORK } from './lib/paths.ts';
import type { DateV, Rec, Rel, Src } from './lib/types.ts';

export type Told = Piece & {
  /** The title that the piece has at its source, and its language. */
  title?: string; title_lang?: string;
  date: DateV;
  desc: string;
  /** Who made it, as the source says it. */
  maker: string;
  credit: string;
  lic: string; licence: string; licence_url?: string;
  page: string;
  /** Why the museum may show it. */
  ground: string;
  /** What part of the original this is, when it is a part. */
  part?: string;
  /** What is seen and what is heard: [time, words]. */
  seen?: [string, string][]; heard?: [string, string][];
  /** What the words rest on, when it is more than the frames, the sound and the page of the source. */
  basis?: string;
  speech?: { lang: string; how: string };
  /** The languages of the caption files; the first is the language of the sound. */
  captions?: string[];
  rel: [string, string][];
  src: Src[];
};
export type FileNote = { key: string; n: number; dur: number; w?: number; h?: number; still?: { w: number[]; ow: number; oh: number } };

const ORDERED = (list: [string, string][], dur: number, what: string) => {
  let last = -1;
  for (const [at, text] of list) {
    const s = secondsOf(at);
    if (s <= last && last >= 0) throw new Error(`${what}: the time ${at} is not after the time before it`);
    if (s >= dur) throw new Error(`${what}: the time ${at} is after the end (${clock(dur)})`);
    if (!/[.!?”]$/.test(text)) throw new Error(`${what}: the text at ${at} does not end like a sentence`);
    last = s;
  }
};

/** The media record of one film or sound. */
export function pieceRecord(p: Told, n: FileNote, written: { by: string; on: DateV }): Rec {
  const rec: Rec = {
    id: `media/${p.slug}`, kind: p.kind, label: p.label,
    ...(p.title ? { names: [{ t: p.title, lang: p.title_lang ?? 'en', type: 'title', s: 0 }] } : {}),
    desc: p.desc, start: p.date,
    rel: p.rel.map(([pred, id]): Rel => [pred, id, { s: 0 }]),
    facts: [
      { k: 'licence', v: p.licence, s: 0 },
      { k: 'maker', v: p.maker, s: 0 },
    ],
    ...(n.still ? { file: { base: `${p.kind}/${p.slug}`, ...n.still, fmt: 'avif' } } : {}),
    play: { key: n.key, n: n.n, ...(n.w ? { w: n.w, h: n.h } : {}), dur: n.dur, ...(p.captions ? { captions: p.captions } : {}) },
    lic: p.lic, credit: p.credit, page: p.page,
    x: {
      ...(p.licence_url ? { licence_url: p.licence_url } : {}),
      ground: p.ground, ...(p.part ? { part: p.part } : {}), ...(p.silent ? { silent: true } : {}),
      ...(p.seen ? { seen: p.seen } : {}), ...(p.heard ? { heard: p.heard } : {}),
      ...(p.basis ? { basis: p.basis } : {}), ...(p.speech ? { speech: p.speech } : {}), written,
    },
    src: p.src, prov: { by: 'ingest/film-sound', v: 1, model: 'claude-opus-5-6' },
  };
  return rec;
}

function main(): void {
  const { pieces, written } = JSON.parse(readFileSync(join(ROOT, 'schema', 'film-sound-shapes.json'), 'utf8')) as { pieces: Told[]; written: { by: string; on: DateV } };
  const known = new Set<string>();
  for (const cls of readdirSync(join(ROOT, 'data'))) {
    if (cls === 'media') continue;
    for (const f of readdirSync(join(ROOT, 'data', cls)).filter((x) => x.endsWith('.jsonl'))) {
      for (const m of readFileSync(join(ROOT, 'data', cls, f), 'utf8').matchAll(/^\{"id":"([^"]+)"/gm)) known.add(m[1]);
    }
  }
  const out: Rec[] = [];
  const seen = new Set<string>();
  for (const p of pieces) {
    const where = `schema/film-sound-shapes.json, ${p.slug}`;
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(p.slug) || /-\d+$/.test(p.slug) || seen.has(p.slug)) throw new Error(`${where}: the slug must be new, in small letters, and must not end with a number`);
    seen.add(p.slug);
    const file = join(WORK, 'media-work', p.kind, `${p.slug}.json`);
    if (!existsSync(file)) throw new Error(`${where}: no finished file; run node tools/media/av.ts ${p.slug}`);
    const n = JSON.parse(readFileSync(file, 'utf8')) as FileNote;
    for (const [what, list] of [['seen', p.seen], ['heard', p.heard]] as const) if (list) ORDERED(list, n.dur, `${where}, ${what}`);
    for (const [, id] of p.rel) if (!known.has(id)) throw new Error(`${where}: there is no record ${id}`);
    for (const s of p.src) if (!known.has(s.id)) throw new Error(`${where}: there is no source ${s.id}`);
    for (const lang of p.captions ?? []) {
      const vtt = `content/en/av/${p.slug}.${lang}.vtt`;
      const faults = vttFaults(readVtt(readFileSync(join(ROOT, vtt), 'utf8'), vtt), n.dur);
      if (faults.length) throw new Error(`${vtt}:\n  ${faults.join('\n  ')}`);
    }
    const rec = pieceRecord(p, n, written);
    const faults = playFaults(rec);
    if (faults.length) throw new Error(`${where}: ${faults.join('; ')}`);
    out.push(rec);
  }
  writeShards('media', 'film-sound', out);
  console.log(`film and sound: ${out.filter((r) => r.kind === 'film').length} films and ${out.filter((r) => r.kind === 'sound').length} sounds, ${Math.round(out.reduce((a, r) => a + r.play!.dur!, 0) / 60)} minutes, ${out.reduce((a, r) => a + r.play!.n, 0)} bytes`);
}

if (import.meta.main) main();
