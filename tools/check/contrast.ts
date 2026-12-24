// Contrast of the colour tokens (WCAG 2.2, 1.4.3 and 1.4.11), in both themes, read from site/styles/tokens.css.
// Text on its background needs 4.5:1. Borders of controls, the focus ring and the chapter colours need 3:1.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, type Check, type Problem } from './lib.ts';

type Rgb = [number, number, number];

export function hex(s: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new Error(`not a six-digit colour: ${s}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** OKLCH to linear sRGB, clipped to the sRGB range. */
export function oklch(l: number, c: number, hDeg: number): Rgb {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: Rgb = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lin.map((x) => Math.min(1, Math.max(0, x))) as Rgb;
}

const lum = (lin: Rgb) => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
export function ratio(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}
const lumHex = (s: string) => lum(hex(s).map(toLinear) as Rgb);

/** Reads `--name: light-dark(#light, #dark)` pairs. */
export function readTokens(css: string): Record<string, { light: string; dark: string }> {
  const out: Record<string, { light: string; dark: string }> = {};
  for (const m of css.matchAll(/--([a-z-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi)) {
    out[m[1]] = { light: m[2], dark: m[3] };
  }
  return out;
}

const BACKGROUNDS = ['bg', 'bg-raised', 'bg-sunken'];
const TEXT = ['text', 'text-muted', 'heading', 'link', 'link-hover', 'ok', 'warn'];
const GRAPHIC = ['line-strong', 'focus', 'accent-lapis', 'accent-carnelian'];
/** Pairs that the design promises above 7:1 on the page background. */
const STRONG = ['text', 'heading'];

export const contrastCheck: Check = {
  name: 'contrast',
  about: 'every colour pair of both themes meets WCAG 2.2 AA, the thirty chapter colours included',
  run: () => {
    const file = 'site/styles/tokens.css';
    const css = readFileSync(join(ROOT, file), 'utf8');
    const tokens = readTokens(css);
    const problems: Problem[] = [];
    const need = (name: string) => {
      if (!tokens[name]) problems.push({ file, message: `the token --${name} is missing or is not light-dark(#, #)` });
      return tokens[name];
    };
    for (const theme of ['light', 'dark'] as const) {
      const themeName = theme === 'light' ? 'Papyrus' : 'Black Land';
      for (const bgName of BACKGROUNDS) {
        const bg = need(bgName);
        if (!bg) continue;
        const bgL = lumHex(bg[theme]);
        const test = (name: string, min: number) => {
          const t = need(name);
          if (!t) return;
          const r = ratio(lumHex(t[theme]), bgL);
          if (r < min) problems.push({ file, message: `${themeName}: --${name} on --${bgName} is ${r.toFixed(2)}:1; it needs ${min}:1` });
        };
        for (const name of TEXT) test(name, 4.5);
        for (const name of GRAPHIC) test(name, 3);
        if (bgName === 'bg') for (const name of STRONG) test(name, 7);
        // The chapter colours: the same formula as in tokens.css, for the hue of every chapter.
        const m = /--chapter:\s*light-dark\(\s*oklch\(([\d.]+)%\s+([\d.]+)\s+var\(--hue[^)]*\)\)\s*,\s*oklch\(([\d.]+)%\s+([\d.]+)\s+var\(--hue[^)]*\)\)\s*\)/.exec(css);
        if (!m) { problems.push({ file, message: 'the --chapter formula was not found' }); continue; }
        const [l, c] = theme === 'light' ? [Number(m[1]) / 100, Number(m[2])] : [Number(m[3]) / 100, Number(m[4])];
        const periods = JSON.parse(readFileSync(join(ROOT, 'schema', 'periods.json'), 'utf8')).chapters;
        const hues = new Set<number>([85, ...(periods as { hue: number }[]).map((p) => p.hue)]);
        for (const hue of hues) {
          const r = ratio(lum(oklch(l, c, hue)), bgL);
          if (r < 3) problems.push({ file, message: `${themeName}: the chapter colour of hue ${hue} on --${bgName} is ${r.toFixed(2)}:1; it needs 3:1` });
        }
      }
    }
    return problems;
  },
};
