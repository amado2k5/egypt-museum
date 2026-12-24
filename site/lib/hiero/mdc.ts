// Manuel de Codage (MdC), the plain-letter code that Egyptologists type, to Unicode hieroglyphic text and back.
//
// The dialect is the one of Wikipedia's <hiero> tags (the WikiHiero extension) with the common parts of the
// Manuel de Codage standard that JSesh writes:
//
//   A1  G43  Aa1          a sign by its Gardiner code
//   ra  mn  xpr  nTr      a sign by a phonetic code (site/lib/hiero/phonemes.json)
//   1  20  300  1245      a numeral; a number that is not one sign is written as its parts
//   -  space  _           the next group
//   :                     below (U+13430)
//   *                     beside, inside one group (U+13431)
//   ( )                   a nested group (U+13437, U+13438)
//   &                     ligature: an insertion where the base sign has a known free corner, else beside
//   &[ts] &[bs] &[te] &[be] &[t] &[b] &[m]
//                         an insertion at a named place: top start, bottom start, top end, bottom end, top,
//                         bottom, middle (U+13432 to U+13435, U+1343A, U+1343B, U+13439). This form is an
//                         addition of this engine. The inverse writes it where "&" alone gives another place.
//   ##                    overlay (U+13436)
//   \                     mirror the sign before it (U+13440); other \modifiers are dropped with a warning
//   < >  <1 2>  <2 1>     cartouche; <S > serekh; <H > or <h1 h2> the Hwt enclosure; <F > walled enclosure
//   !  !!                 end of line
//   ..  .                 a full and a half blank (U+13441, U+13442)
//   //  /  h/  v/         lost signs (U+13443 to U+13446)
//   #b #e #1234           shading; dropped with a warning
//   HASH  H_HASH  V_HASH  Q_HASH   WikiHiero's hatched blocks: the same four lost signs
//
// An unknown code is an error. Nothing is guessed.
import {
  BEGIN_ENCLOSURE, BEGIN_SEGMENT, BEGIN_WALLED_ENCLOSURE, CONTROL_OF, END_ENCLOSURE, END_SEGMENT,
  END_WALLED_ENCLOSURE, FULL_BLANK, HALF_BLANK, HALF_LOST_SIGN, HORIZONTAL_JOINER, LOST_SIGN, MIRROR,
  OVERLAY_MIDDLE, TALL_LOST_SIGN, VERTICAL_JOINER, WIDE_LOST_SIGN, isBlank, isLostSign, isSign,
  type EnclosureKind, type Position,
} from './chars.ts';
import { tables } from './data.ts';
import { fitInsertion, naturalSize, rotationAngle } from './layout.ts';
import { parseHiero, type Group, type Item } from './parse.ts';

export type MdcResult = { text: string; warnings: string[] };

export class MdcError extends Error {
  /** The place of the fault in the MdC string, counted from 1. */
  readonly column: number;
  constructor(message: string, column: number) {
    super(`${message} (column ${column})`);
    this.name = 'MdcError';
    this.column = column;
  }
}

type Node =
  | { type: 'sign'; cp: number; mirror: boolean }
  | { type: 'blank'; cp: number }
  | { type: 'vertical' | 'horizontal' | 'overlay' | 'ligature'; items: Node[]; source: string }
  | { type: 'insertion'; base: Node; slots: { position: Position; node: Node }[] };

type Token =
  | { type: 'code'; value: string; at: number }
  | { type: 'op'; value: ':' | '*' | '&' | '##' | '(' | ')'; at: number }
  | { type: 'insert'; position: Position; at: number }
  | { type: 'separator'; at: number }
  | { type: 'open'; value: string; at: number }
  | { type: 'close'; value: string; at: number }
  | { type: 'break'; at: number }
  | { type: 'blank'; cp: number; at: number }
  | { type: 'modifier'; value: string; at: number }
  | { type: 'shade'; value: string; at: number };

const SEPARATOR = /^[\s\-_]+/;
const VARIANT = '(?:[SsHhFf][0-9]?|[0-9])';

function tokenize(mdc: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const rest = (): string => mdc.slice(at);
  const take = (pattern: RegExp): string | null => {
    const match = pattern.exec(rest());
    if (!match) return null;
    at += match[0].length;
    return match[0];
  };
  while (at < mdc.length) {
    const start = at;
    let text: string | null;
    if (take(SEPARATOR) !== null) tokens.push({ type: 'separator', at: start });
    else if (take(/^!+/) !== null) tokens.push({ type: 'break', at: start });
    else if (rest().startsWith('<')) {
      // "<S-", "<h1-", "<1-": the letters and the digit belong to the bracket only when a separator follows.
      const variant = new RegExp(`^<(${VARIANT})(?=[\\s\\-_]|$)`).exec(rest());
      at += variant ? variant[0].length : 1;
      tokens.push({ type: 'open', value: variant ? variant[1] : '', at: start });
    } else if ((text = take(new RegExp(`^${VARIANT}?>`))) !== null) {
      tokens.push({ type: 'close', value: text.slice(0, -1), at: start });
    } else if (take(/^\.\./) !== null) tokens.push({ type: 'blank', cp: FULL_BLANK, at: start });
    else if (take(/^\./) !== null) tokens.push({ type: 'blank', cp: HALF_BLANK, at: start });
    else if (take(/^\/\//) !== null) tokens.push({ type: 'blank', cp: LOST_SIGN, at: start });
    else if (take(/^h\//) !== null) tokens.push({ type: 'blank', cp: WIDE_LOST_SIGN, at: start });
    else if (take(/^v\//) !== null) tokens.push({ type: 'blank', cp: TALL_LOST_SIGN, at: start });
    else if (take(/^\//) !== null) tokens.push({ type: 'blank', cp: HALF_LOST_SIGN, at: start });
    else if (take(/^##/) !== null) tokens.push({ type: 'op', value: '##', at: start });
    else if ((text = take(/^#(?:[be]|[1-4]+)?/)) !== null) tokens.push({ type: 'shade', value: text, at: start });
    else if ((text = take(/^&\[(?:ts|bs|te|be|t|b|m)\]/)) !== null) {
      tokens.push({ type: 'insert', position: text.slice(2, -1) as Position, at: start });
    } else if (take(/^(?:&&&|\^\^\^|&)/) !== null) tokens.push({ type: 'op', value: '&', at: start });
    else if ((text = take(/^[:*()]/)) !== null) tokens.push({ type: 'op', value: text as ':' | '*' | '(' | ')', at: start });
    else if ((text = take(/^\\(?:[A-Za-z]+[0-9]*|[0-9]+)?/)) !== null) {
      tokens.push({ type: 'modifier', value: text.slice(1), at: start });
    } else if ((text = take(/^(?:U\+[0-9A-Fa-f]{4,6}|[HV]_SPACE|[HVQ]_HASH|[A-Za-z0-9]+)/)) !== null) {
      tokens.push({ type: 'code', value: text, at: start });
    } else {
      throw new MdcError(`the character "${Array.from(rest())[0]}" has no meaning in Manuel de Codage`, start + 1);
    }
  }
  return tokens;
}

const UNIT_SUFFIX = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
// The sign of one unit of each decimal place: 1, 10, 100, 1000, 10000 (Unikemet, kEH_Func of each sign).
const PLACE_SIGN = ['Z15', 'V20', 'V1', 'M12', 'D50'];

/** The Gardiner codes of the signs that write a whole number, largest part first. Null when out of range. */
export function numeralCodes(n: number): string[] | null {
  if (!Number.isInteger(n) || n < 1 || n > 9_999_999) return null;
  const out: string[] = [];
  const millions = Math.floor(n / 1_000_000);
  const lakhs = Math.floor((n % 1_000_000) / 100_000);
  for (let i = 0; i < millions; i++) out.push('C11');
  for (let i = 0; i < lakhs; i++) out.push('I8');
  for (let place = 4; place >= 0; place--) {
    const digit = Math.floor(n / 10 ** place) % 10;
    if (digit) out.push(PLACE_SIGN[place] + UNIT_SUFFIX[digit - 1]);
  }
  return out;
}

// WikiHiero's hatched blocks, by the shape of its images: a full square, a wide half, a tall half, a quarter,
// and "hatching", a block wider than a quadrat.
const WIKIHIERO_LOST: ReadonlyMap<string, number> = new Map([
  ['HASH', LOST_SIGN], ['H_HASH', WIDE_LOST_SIGN], ['V_HASH', TALL_LOST_SIGN], ['Q_HASH', HALF_LOST_SIGN],
  ['hatching', LOST_SIGN],
]);

/**
 * The code point of a sign code, or undefined.
 * Order: phonetic code, WikiHiero's own code, Gardiner or catalogue code, JSesh code.
 * WikiHiero comes before the catalogue because the strings of the site come from Wikipedia, and two of its
 * codes (F51B, V11A) mean another sign there than the Unicode name says.
 */
export function signForCode(code: string): number | undefined {
  const t = tables();
  const explicit = /^U\+([0-9A-Fa-f]{4,6})$/.exec(code);
  if (explicit) {
    const cp = parseInt(explicit[1], 16);
    return isSign(cp) ? cp : undefined;
  }
  const phonetic = t.phonemes.get(code);
  if (phonetic) return t.codes.get(phonetic);
  const spelled = code.startsWith('AA') ? 'Aa' + code.slice(2) : code;
  return t.wikihiero.get(code) ?? t.codes.get(spelled) ?? t.jsesh.get(code);
}

type Ring = { kind: EnclosureKind; opener: number; closer: number };

function ringOpened(variant: string, at: number): Ring {
  const letter = variant.slice(0, 1).toLowerCase();
  const digit = variant.replace(/^[A-Za-z]/, '');
  if (letter === 's') return { kind: 'serekh', opener: 0x13258, closer: 0x13282 };
  if (letter === 'f') return { kind: 'walled', opener: 0x13286, closer: 0x13287 };
  if (letter === 'h') {
    const opener = { '': 0x13258, '0': 0, '1': 0x13258, '2': 0x13259, '3': 0x1325a }[digit];
    if (opener === undefined) throw new MdcError(`"<${variant}" is not a known enclosure`, at + 1);
    return { kind: 'hwt', opener, closer: 0x1325c };
  }
  const opener = { '': 0x13379, '0': 0, '1': 0x13379, '2': 0x1342f }[digit];
  if (opener === undefined) throw new MdcError(`"<${variant}" is not a known enclosure`, at + 1);
  return { kind: 'cartouche', opener, closer: 0x1337a };
}

function ringCloser(ring: Ring, variant: string, at: number): number {
  const digit = variant.replace(/^[A-Za-z]/, '');
  if (digit === '') return ring.closer;
  if (ring.kind === 'cartouche') {
    const closer = { '0': 0, '1': 0x1337b, '2': 0x1337a }[digit];
    if (closer !== undefined) return closer;
  } else if (ring.kind === 'hwt') {
    const closer = { '0': 0, '1': 0x1325d, '2': 0x1325c, '3': 0x1325b }[digit];
    if (closer !== undefined) return closer;
  } else if (digit === '0') return 0;
  else return ring.closer;
  throw new MdcError(`"${variant}>" is not a known end of this enclosure`, at + 1);
}

/** Converts a Manuel de Codage string to Unicode hieroglyphic text with format controls. */
export function mdcToUnicode(mdc: string): MdcResult {
  const tokens = tokenize(mdc);
  const warnings: string[] = [];
  const t = tables();
  let at = 0;
  const end = mdc.length;
  const peek = (): Token | undefined => tokens[at];
  const column = (): number => (peek()?.at ?? end) + 1;

  function sign(token: Extract<Token, { type: 'code' }>): Node {
    let node: Node;
    if (/^[0-9]+$/.test(token.value)) {
      const codes = numeralCodes(Number(token.value));
      if (!codes) throw new MdcError(`the number "${token.value}" cannot be written with numeral signs`, token.at + 1);
      const items = codes.map((code): Node => ({ type: 'sign', cp: t.codes.get(code)!, mirror: false }));
      // Say it every time: Wikipedia prints a number as digits, so an editor there may have meant a stroke.
      warnings.push(`the number ${token.value} is written with the numeral ${codes.join(' and ')}`);
      node = items.length === 1 ? items[0] : { type: 'horizontal', items, source: token.value };
    } else if (/^[HV]_SPACE$/.test(token.value)) {
      node = { type: 'blank', cp: HALF_BLANK };
    } else if (WIKIHIERO_LOST.has(token.value)) {
      node = { type: 'blank', cp: WIKIHIERO_LOST.get(token.value)! };
      if (token.value === 'hatching') warnings.push('the wide block "hatching" is written as one lost sign');
    } else {
      const cp = signForCode(token.value);
      if (cp === undefined) throw new MdcError(`the code "${token.value}" is not a known sign`, token.at + 1);
      // WikiHiero has small forms of some signs ("A1s"). Unicode has one character for both forms.
      // A phonetic code that ends in "s" ("s", "S", "xpS") is not in that table, and it is no small form.
      const small = /[sS]$/.test(token.value) ? t.wikihiero.get(token.value) : undefined;
      if (small !== undefined && small === signForCode(token.value.slice(0, -1))) {
        warnings.push(`the small form "${token.value}" is written as the sign itself`);
      }
      node = { type: 'sign', cp, mirror: false };
    }
    for (let next = peek(); next?.type === 'modifier' || next?.type === 'shade'; next = peek()) {
      at++;
      if (next.type === 'shade') warnings.push(`the shading "${next.value}" is dropped`);
      else if (next.value === '' && node.type === 'sign') {
        node.mirror = !node.mirror;
        // The Unicode Standard, section 11.4: the mirror control is not for a sign whose meaning it changes.
        if (t.noMirror.has(node.cp)) {
          warnings.push(`"${token.value}" is a sign that changes its meaning when it is mirrored; Unicode has a sign of its own for the other direction`);
        }
      } else warnings.push(`the modifier "\\${next.value}" after "${token.value}" is dropped`);
    }
    return node;
  }

  const startsAtom = (token: Token | undefined): boolean =>
    token?.type === 'code' || token?.type === 'blank' || (token?.type === 'op' && token.value === '(');

  function atom(): Node {
    const token = peek();
    if (token?.type === 'op' && token.value === '(') {
      at++;
      const inner = vertical();
      const close = peek();
      if (close?.type !== 'op' || close.value !== ')') throw new MdcError('a ")" is missing', column());
      at++;
      return inner;
    }
    if (token?.type === 'code') {
      at++;
      return sign(token);
    }
    if (token?.type === 'blank') {
      at++;
      return { type: 'blank', cp: token.cp };
    }
    throw new MdcError('a sign is expected here', column());
  }

  function chain(type: 'vertical' | 'horizontal' | 'overlay' | 'ligature', op: string, part: () => Node): Node {
    const from = peek()?.at ?? end;
    const items = [part()];
    for (let next = peek(); next?.type === 'op' && next.value === op; next = peek()) {
      at++;
      // WikiHiero accepts "t::n" and "n:-mr". The operator with nothing after it is dropped, with a warning.
      if (startsAtom(peek())) items.push(part());
      else warnings.push(`"${op}" has no sign after it and is dropped`);
    }
    return items.length === 1 ? items[0] : { type, items, source: mdc.slice(from, peek()?.at ?? end) };
  }
  const overlay = (): Node => chain('overlay', '##', atom);
  function ligature(): Node {
    const base = chain('ligature', '&', overlay);
    const slots: { position: Position; node: Node }[] = [];
    for (let next = peek(); next?.type === 'insert'; next = peek()) {
      at++;
      if (!startsAtom(peek())) throw new MdcError('a sign is expected here', column());
      slots.push({ position: next.position, node: overlay() });
    }
    return slots.length ? { type: 'insertion', base, slots } : base;
  }
  const horizontal = (): Node => chain('horizontal', '*', ligature);
  function vertical(): Node {
    return chain('vertical', ':', horizontal);
  }

  /** The position that "&" gives for this base sign and this inserted group, or null for none. */
  function insertionOf(base: Extract<Node, { type: 'sign' }>, inserted: Node): Position | null {
    const item = parseHiero(String.fromCodePoint(...emit(inserted, 0))).items[0];
    if (item?.type !== 'quadrat') return null;
    return preferredInsertion(base.cp, base.mirror, naturalSize(item.group));
  }

  // `level` says where the node stands: 0 a whole quadrat or a row, 1 a part of a row, 2 one side of an
  // insertion or of an overlay. A node that binds more loosely than its place gets segment brackets.
  function emit(node: Node, level: number): number[] {
    const bracket = (cps: number[], binds: number): number[] =>
      binds < level ? [BEGIN_SEGMENT, ...cps, END_SEGMENT] : cps;
    const join = (items: Node[], joiner: number, inner: number): number[] =>
      items.flatMap((item, i) => (i ? [joiner, ...emit(item, inner)] : emit(item, inner)));
    switch (node.type) {
      case 'sign':
        return node.mirror ? [node.cp, MIRROR] : [node.cp];
      case 'blank':
        return [node.cp];
      case 'vertical':
        return bracket(join(node.items, VERTICAL_JOINER, 0), 0);
      case 'horizontal':
        return bracket(join(node.items, HORIZONTAL_JOINER, 1), 1);
      case 'overlay':
        return bracket(join(node.items, OVERLAY_MIDDLE, 3), 2);
      case 'ligature': {
        const [base, ...others] = node.items;
        if (others.length === 1 && base.type === 'sign') {
          const position = insertionOf(base, others[0]);
          if (position) {
            return bracket([...emit(base, 2), CONTROL_OF[position], ...emit(others[0], 2)], 1.5);
          }
        }
        warnings.push(`no insertion rule for "${node.source}": the signs are put side by side`);
        return bracket(join(node.items, HORIZONTAL_JOINER, 1), 1);
      }
      case 'insertion':
        return bracket(
          [...emit(node.base, 2), ...node.slots.flatMap((slot) => [CONTROL_OF[slot.position], ...emit(slot.node, 2)])],
          1.5,
        );
    }
  }

  const out: number[] = [];
  const open: Ring[] = [];
  while (at < tokens.length) {
    const token = tokens[at];
    if (token.type === 'separator') at++;
    else if (token.type === 'break') {
      at++;
      out.push(0x0a);
    } else if (token.type === 'shade') {
      at++;
      warnings.push(`the shading "${token.value}" is dropped`);
    } else if (token.type === 'open') {
      at++;
      const ring = ringOpened(token.value, token.at);
      open.push(ring);
      if (ring.opener) out.push(ring.opener);
      else warnings.push('the enclosure has no opening sign');
      out.push(ring.kind === 'walled' ? BEGIN_WALLED_ENCLOSURE : BEGIN_ENCLOSURE);
    } else if (token.type === 'close') {
      at++;
      const ring = open.pop();
      if (!ring) throw new MdcError('an enclosure is closed but was not opened', token.at + 1);
      const closer = ringCloser(ring, token.value, token.at);
      out.push(ring.kind === 'walled' ? END_WALLED_ENCLOSURE : END_ENCLOSURE);
      if (closer) out.push(closer);
      else warnings.push('the enclosure has no closing sign');
    } else if (token.type === 'modifier') {
      throw new MdcError(`the modifier "\\${token.value}" has no sign before it`, token.at + 1);
    } else if (token.type === 'op' && token.value !== '(' && token.value !== ')') {
      at++;
      warnings.push(`"${token.value}" has no sign before it and is dropped`);
    } else {
      out.push(...emit(vertical(), 0));
      const next = peek();
      if (next && next.type === 'op') throw new MdcError(`"${next.value}" is not expected here`, next.at + 1);
    }
  }
  if (open.length) throw new MdcError('an enclosure is not closed', end + 1);
  return { text: String.fromCodePoint(...out), warnings };
}

const BLANK_CODE: ReadonlyMap<number, string> = new Map([
  [FULL_BLANK, '..'],
  [HALF_BLANK, '.'],
  [LOST_SIGN, '//'],
  [HALF_LOST_SIGN, '/'],
  [TALL_LOST_SIGN, 'v/'],
  [WIDE_LOST_SIGN, 'h/'],
]);

let jseshNames: Map<number, string> | undefined;

/** The one code that this engine writes for a sign: the Gardiner code, or for Extended-A the JSesh code. */
export function codeForSign(cp: number): string {
  const t = tables();
  if (cp >= 0x13460) {
    jseshNames ??= new Map([...t.jsesh].reverse().map(([code, sign]) => [sign, code]));
    const alias = jseshNames.get(cp);
    if (alias && signForCode(alias) === cp) return alias;
  }
  const code = t.codeOf.get(cp);
  if (code && signForCode(code) === cp) return code;
  return 'U+' + cp.toString(16).toUpperCase();
}

/**
 * The position at which the base sign keeps the inserted group largest, among those that the table of
 * insertions allows for the sign. A zone of the very position counts before a neighbouring zone.
 */
function preferredInsertion(base: number, mirror: boolean, size: { w: number; h: number }): Position | null {
  const allowed = tables().insertions.get(base);
  if (!allowed) return null;
  let best: { position: Position; score: number } | null = null;
  for (const position of allowed) {
    const fit = fitInsertion(base, position, size, mirror);
    const score = fit ? fit.scale + (fit.exact ? 10 : 0) : -1;
    if (fit && (!best || score > best.score + 1e-9)) best = { position, score };
  }
  return best ? best.position : null;
}

function groupToMdc(group: Group, level: number): string {
  const wrap = (text: string, binds: number): string => (binds < level ? `(${text})` : text);
  switch (group.type) {
    case 'vertical':
      return wrap(group.items.map((g) => groupToMdc(g, 0)).join(':'), 0);
    case 'horizontal':
      return wrap(group.items.map((g) => groupToMdc(g, 1)).join('*'), 1);
    case 'overlay':
      return wrap(group.items.map((g) => groupToMdc(g, 3)).join('##'), 2);
    case 'insertion': {
      const { base, slots } = group;
      // "&" alone where the converter would choose this very place; else the place is written.
      const plain =
        slots.length === 1 && base.type === 'sign' &&
        preferredInsertion(base.cp, base.mirror, naturalSize(slots[0].group)) === slots[0].position;
      const parts = slots.map((slot) => (plain ? '&' : `&[${slot.position}]`) + groupToMdc(slot.group, 2));
      return wrap(groupToMdc(base, 2) + parts.join(''), 1.5);
    }
    default: {
      if (isBlank(group.cp) || isLostSign(group.cp)) return BLANK_CODE.get(group.cp)!;
      const angle = group.rotation ? rotationAngle(group.rotation) : null;
      return codeForSign(group.cp) + (angle ? `\\R${angle}` : '') + (group.mirror ? '\\' : '');
    }
  }
}

const OPEN_CODE: ReadonlyMap<number, string> = new Map([
  [0x13379, '<'], [0x1342f, '<2'], [0x13258, '<h1'], [0x13259, '<h2'], [0x1325a, '<h3'], [0x13286, '<F'],
]);
const CLOSE_CODE: ReadonlyMap<number, string> = new Map([
  [0x1337a, '>'], [0x1337b, '1>'], [0x1325d, 'h1>'], [0x1325c, 'h2>'], [0x1325b, 'h3>'], [0x13287, '>'],
]);

function itemsToMdc(items: Item[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    if (item.type === 'quadrat') out.push(groupToMdc(item.group, 0));
    else if (item.type === 'break') out.push('!');
    else if (item.type === 'enclosure') {
      const serekh = item.kind === 'serekh';
      const none = item.kind === 'hwt' ? 'h0' : '0';
      out.push(serekh ? '<S' : item.opener ? (OPEN_CODE.get(item.opener) ?? '<') : `<${none}`);
      out.push(...itemsToMdc(item.items));
      out.push(serekh ? '>' : item.closer ? (CLOSE_CODE.get(item.closer) ?? '>') : `${none}>`);
    }
  }
  return out;
}

/** Writes Unicode hieroglyphic text as one canonical Manuel de Codage string, with Gardiner codes. */
export function unicodeToMdc(text: string): string {
  return itemsToMdc(parseHiero(text).items).join('-');
}
