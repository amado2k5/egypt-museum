// The captions of the films and sounds (WebVTT). One file has three uses: the browser shows it as captions, the
// page prints it as the transcript, and a check reads it. The files are content/en/av/<slug>.<language>.vtt.
export type Cue = { from: number; to: number; text: string[]; /** Who speaks, when the file says it: <v Name>. */ who?: string };

const TIME = /^(?:(\d+):)?([0-5]\d):([0-5]\d)\.(\d{3})$/;

function seconds(s: string, where: string): number {
  const m = TIME.exec(s);
  if (!m) throw new Error(`${where}: "${s}" is not a time of WebVTT`);
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

/** The cues of a WebVTT file. It throws on a file that a browser would read in another way than the museum. */
export function readVtt(text: string, where = 'captions'): Cue[] {
  if (!/^WEBVTT(?:[ \t][^\n]*)?\n/.test(text)) throw new Error(`${where}: the first line is not WEBVTT`);
  const out: Cue[] = [];
  for (const block of text.replace(/\n+$/, '').split(/\n{2,}/).slice(1)) {
    if (/^NOTE\b/.test(block)) continue;
    const lines = block.split('\n');
    const at = /^(\S+) --> (\S+)$/.exec(lines[0]);
    if (!at || lines.length < 2) throw new Error(`${where}: "${lines[0]}" does not start a cue`);
    const cue: Cue = { from: seconds(at[1], where), to: seconds(at[2], where), text: lines.slice(1) };
    const voice = /^<v ([^<>]+)>/.exec(cue.text[0]);
    if (voice) { cue.who = voice[1]; cue.text[0] = cue.text[0].slice(voice[0].length); }
    if (cue.text.some((l) => /[<>&]/.test(l))) throw new Error(`${where}: a cue at ${at[1]} has a mark that the museum does not use`);
    out.push(cue);
  }
  return out;
}

/** The most letters of a line and the most lines of a caption, so that it can be read on a small screen. */
export const LINE_MAX = 42, LINES_MAX = 2;

/** What is wrong with the captions of a piece that is `dur` seconds long. */
export function vttFaults(cues: Cue[], dur: number): string[] {
  const out: string[] = [];
  if (!cues.length) out.push('there is no caption');
  let last = 0;
  for (const c of cues) {
    const at = clock(c.from);
    if (c.to <= c.from) out.push(`${at}: the caption ends before it starts`);
    if (c.from < last) out.push(`${at}: the caption starts before the last one ends`);
    if (c.to > dur + 0.5) out.push(`${at}: the caption ends after the piece`);
    if (c.text.length > LINES_MAX) out.push(`${at}: more than ${LINES_MAX} lines`);
    for (const l of c.text) if ([...l].length > LINE_MAX) out.push(`${at}: a line has ${[...l].length} letters: ${l}`);
    last = c.to;
  }
  return out;
}

/** 75 → "1:15". The page writes a time as a player shows it. */
export function clock(s: number): string {
  const n = Math.floor(s);
  const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, sec = String(n % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "1:15" → 75. */
export function secondsOf(at: string): number {
  if (!/^(?:\d+:)?\d{1,2}:[0-5]\d$/.test(at)) throw new Error(`"${at}" is not a time such as 1:15`);
  return at.split(':').reduce((n, x) => n * 60 + Number(x), 0);
}

export type Passage = { from: number; who?: string; text: string };

/**
 * The transcript: the cues as passages to read. A passage ends at the end of a sentence, when another person
 * speaks, or at a silence of more than two seconds, and it goes on until it has about 200 letters.
 */
export function passages(cues: Cue[], long = 200): Passage[] {
  const out: Passage[] = [];
  let who: string | undefined, to = 0;
  for (const c of cues) {
    const text = c.text.join(' ');
    const last = out[out.length - 1];
    const whole = !last || /[.!?…\])]["”»]?$/.test(last.text);
    const other = c.who !== undefined && c.who !== who;
    if (!last || other || c.from - to > 2 || (whole && last.text.length + text.length > long)) out.push({ from: c.from, ...(c.who ? { who: c.who } : {}), text });
    else last.text += ` ${text}`;
    if (c.who !== undefined) who = c.who;
    to = c.to;
  }
  return out;
}

const stamp = (s: number) => {
  const ms = Math.round(s * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

/**
 * What is seen, as a WebVTT file for a track of the kind "descriptions": each line stands from its time to the
 * next. A player or a screen reader that knows this kind of track reads the lines; the page prints the same list.
 */
export function descriptionsVtt(seen: [string, string][], dur: number): string {
  const at = seen.map(([t]) => secondsOf(t));
  return `WEBVTT\n${seen.map(([, text], i) => `\n${stamp(at[i])} --> ${stamp(Math.min(at[i + 1] ?? dur, dur))}\n${text.replace(/[<>&]/g, '')}\n`).join('')}`;
}
