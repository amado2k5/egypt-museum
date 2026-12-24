// Parses a Unicode hieroglyphic string into a tree of groups.
//
// The grammar follows the Unicode Standard 17.0, section 11.4.3 (Egyptian Hieroglyph Format Controls):
// the order of precedence is insertion, then overlay, then the horizontal joiner, then the vertical joiner;
// U+13437 and U+13438 bracket a nested group; an insertion control and the overlay control take one sign or
// one bracketed group on each side; U+13440 (mirror) follows the sign that it turns.
//
//   text       = { enclosure | quadrat | line break | other characters }
//   enclosure  = [ opening sign ] ( U+1343C | U+1343E ) { enclosure | quadrat } ( U+1343D | U+1343F ) [ closing sign ]
//   quadrat    = vertical
//   vertical   = horizontal { U+13430 horizontal }
//   horizontal = basic { U+13431 basic }
//   basic      = overlay { insertion control, overlay }
//   overlay    = primary { U+13436 primary }
//   primary    = sign [ rotation ] [ U+13440 ] { damage mark } | blank | lost sign | U+13437 vertical U+13438
//
// The parser is lenient: it accepts brackets wherever a sign can stand. It never drops a character: a control
// with no place in the grammar becomes a `stray` item, and the problem is reported.
import {
  BEGIN_ENCLOSURE, BEGIN_SEGMENT, BEGIN_WALLED_ENCLOSURE, ENCLOSURE_CLOSERS, ENCLOSURE_OPENERS, END_ENCLOSURE,
  END_SEGMENT, END_WALLED_ENCLOSURE, HORIZONTAL_JOINER, INSERTION_OF, MIRROR, OVERLAY_MIDDLE, SEREKH_END,
  VERTICAL_JOINER, codePoints, hex, isBlank, isDamage, isHieroglyphic, isLostSign, isRotation, isSign,
  type EnclosureKind, type Position,
} from './chars.ts';

export type Leaf = {
  type: 'sign' | 'blank' | 'lost';
  cp: number;
  /** The place of the code point in the sequence. */
  index: number;
  mirror: boolean;
  /** The variation selector that follows the sign, or 0. */
  rotation: number;
  /** The damage mark that follows the sign, or 0. */
  damage: number;
};
export type Group =
  | Leaf
  | { type: 'vertical'; items: Group[] }
  | { type: 'horizontal'; items: Group[] }
  | { type: 'overlay'; items: Group[] }
  | { type: 'insertion'; base: Group; slots: { position: Position; group: Group }[] };

/** `start` and `end` are places in the sequence of code points; `end` is exclusive. */
export type Item =
  | { type: 'quadrat'; group: Group; start: number; end: number }
  | {
      type: 'enclosure';
      kind: EnclosureKind;
      /** The opening and closing signs, or 0 where the text has none (a damaged ring). */
      opener: number;
      closer: number;
      items: Item[];
      start: number;
      /** The content lies between `innerStart` and `innerEnd`; the signs and controls of the ring lie outside. */
      innerStart: number;
      innerEnd: number;
      end: number;
    }
  | { type: 'break'; start: number; end: number }
  | { type: 'text'; start: number; end: number }
  | { type: 'stray'; start: number; end: number };

export type Parsed = { cps: number[]; items: Item[]; problems: string[] };

function startsLeaf(cp: number | undefined): boolean {
  return cp !== undefined && (isSign(cp) || isBlank(cp) || isLostSign(cp));
}

export function parseHiero(text: string): Parsed {
  const cps = codePoints(text);
  const problems: string[] = [];
  let at = 0;

  const peek = (): number | undefined => cps[at];
  const problem = (message: string): void => {
    problems.push(`${message} at character ${at + 1}`);
  };

  function leaf(): Leaf {
    const cp = cps[at];
    const node: Leaf = {
      type: isSign(cp) ? 'sign' : isBlank(cp) ? 'blank' : 'lost',
      cp,
      index: at,
      mirror: false,
      rotation: 0,
      damage: 0,
    };
    at++;
    for (;;) {
      const next = peek();
      if (next === undefined) break;
      if (isRotation(next) && !node.rotation && !node.mirror && !node.damage) node.rotation = next;
      else if (next === MIRROR && !node.mirror && !node.damage) node.mirror = true;
      else if (isDamage(next) && !node.damage) node.damage = next;
      else break;
      at++;
    }
    return node;
  }

  function primary(): Group | null {
    const cp = peek();
    if (cp === BEGIN_SEGMENT) {
      at++;
      const inner = vertical();
      if (peek() === END_SEGMENT) at++;
      else problem(`a group that ${hex(BEGIN_SEGMENT)} opens is not closed`);
      return inner;
    }
    if (startsLeaf(cp)) return leaf();
    problem('a sign is missing after a format control');
    return null;
  }

  function overlay(): Group | null {
    const items: Group[] = [];
    const first = primary();
    if (first) items.push(first);
    while (peek() === OVERLAY_MIDDLE) {
      at++;
      const next = primary();
      if (next) items.push(next);
    }
    if (items.length === 0) return null;
    return items.length === 1 ? items[0] : { type: 'overlay', items };
  }

  function basic(): Group | null {
    const base = overlay();
    const slots: { position: Position; group: Group }[] = [];
    for (;;) {
      const position = INSERTION_OF.get(peek() ?? -1);
      if (!position) break;
      at++;
      const group = overlay();
      if (group) slots.push({ position, group });
    }
    if (!base) return slots.length ? slots[0].group : null;
    return slots.length ? { type: 'insertion', base, slots } : base;
  }

  function joined(type: 'vertical' | 'horizontal', joiner: number, part: () => Group | null): Group | null {
    const items: Group[] = [];
    const first = part();
    if (first) items.push(first);
    while (peek() === joiner) {
      at++;
      const next = part();
      if (next) items.push(next);
    }
    if (items.length === 0) return null;
    return items.length === 1 ? items[0] : { type, items };
  }

  function horizontal(): Group | null {
    return joined('horizontal', HORIZONTAL_JOINER, basic);
  }

  function vertical(): Group | null {
    return joined('vertical', VERTICAL_JOINER, horizontal);
  }

  function enclosure(): Item {
    const start = at;
    let opener = 0;
    if (ENCLOSURE_OPENERS.has(cps[at])) opener = cps[at++];
    const walled = cps[at] === BEGIN_WALLED_ENCLOSURE;
    at++; // the begin control
    const innerStart = at;
    const inner = items(true);
    const innerEnd = at;
    const wanted = walled ? END_WALLED_ENCLOSURE : END_ENCLOSURE;
    if (peek() === wanted) at++;
    else if (peek() === END_ENCLOSURE || peek() === END_WALLED_ENCLOSURE) {
      problem('an enclosure is closed by the control of the other kind');
      at++;
    } else problem('an enclosure is not closed');
    let closer = 0;
    if (ENCLOSURE_CLOSERS.has(peek() ?? -1)) closer = cps[at++];
    let kind: EnclosureKind = walled ? 'walled' : opener ? ENCLOSURE_OPENERS.get(opener)! : 'cartouche';
    if (!walled && closer === SEREKH_END) kind = 'serekh';
    if (!walled && !opener && closer >= 0x1325b && closer <= 0x1325d) kind = 'hwt';
    return { type: 'enclosure', kind, opener, closer, items: inner, start, innerStart, innerEnd, end: at };
  }

  function items(inside: boolean): Item[] {
    const out: Item[] = [];
    while (at < cps.length) {
      const cp = cps[at];
      const next = cps[at + 1];
      const begins = (c: number | undefined): boolean => c === BEGIN_ENCLOSURE || c === BEGIN_WALLED_ENCLOSURE;
      if (begins(cp) || (ENCLOSURE_OPENERS.has(cp) && begins(next))) {
        out.push(enclosure());
      } else if (cp === END_ENCLOSURE || cp === END_WALLED_ENCLOSURE) {
        if (inside) return out;
        problem('an enclosure is closed but was not opened');
        out.push({ type: 'stray', start: at, end: ++at });
      } else if (startsLeaf(cp) || cp === BEGIN_SEGMENT) {
        const start = at;
        const group = vertical();
        if (group) out.push({ type: 'quadrat', group, start, end: at });
        else out.push({ type: 'stray', start, end: at });
      } else if (cp === 0x0a) {
        out.push({ type: 'break', start: at, end: ++at });
      } else if (isHieroglyphic(cp)) {
        problem(`the format control ${hex(cp)} has no sign before it`);
        out.push({ type: 'stray', start: at, end: ++at });
      } else {
        const start = at;
        while (at < cps.length && !isHieroglyphic(cps[at]) && cps[at] !== 0x0a) at++;
        out.push({ type: 'text', start, end: at });
      }
    }
    return out;
  }

  return { cps, items: items(false), problems };
}

/** Every leaf of a group, in the order of the text. */
export function leaves(group: Group): Leaf[] {
  switch (group.type) {
    case 'vertical':
    case 'horizontal':
    case 'overlay':
      return group.items.flatMap(leaves);
    case 'insertion':
      return [...leaves(group.base), ...group.slots.flatMap((slot) => leaves(slot.group))];
    default:
      return [group];
  }
}

/** The depth of nesting: a sign is 0, a group of signs is 1, a group that holds a group is 2. */
export function depth(group: Group): number {
  switch (group.type) {
    case 'vertical':
    case 'horizontal':
    case 'overlay':
      return 1 + Math.max(...group.items.map(depth));
    case 'insertion':
      return 1 + Math.max(depth(group.base), ...group.slots.map((slot) => depth(slot.group)));
    default:
      return 0;
  }
}
