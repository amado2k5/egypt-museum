// The layout classes of hieroglyphic text, and the numbers that the renderer and the stylesheet share.
//
// The site's Content-Security-Policy forbids inline styles, so a sign cannot carry its own `style` attribute.
// Each sign instead carries three small classes: its horizontal offset, its vertical offset and its scale,
// each rounded to a step of 0.02 em. One fixed block of rules in the shared stylesheet gives the classes their
// meaning. The block has the same size for one name and for a million names.
// tools/fonts/subset-hiero.py writes these rules into site/styles/hiero.css through tools/hiero/layout-css.ts.
import { MAX_WIDTH } from './layout.ts';

/** The step of positions and scales, in hundredths of an em. */
export const STEP = 2;
/** The smallest scale class. A sign is never drawn smaller. */
export const MIN_SCALE = 10;

/** Rounds a length in ems (or a scale) to its class number: hundredths, in steps of STEP. */
export function classNumber(value: number): number {
  return Math.round((value * 100) / STEP) * STEP;
}

const em = (n: number): string => (n === 0 ? '0' : `${(n / 100).toString().replace(/^0\./, '.')}em`);
const num = (n: number): string => (n / 100).toString().replace(/^0\./, '.');

/** The CSS of the layout: the fixed rules, then one rule for each position, scale and width class. */
export function hieroLayoutCss(family: string): string {
  const rules: string[] = [
    '/* Hieroglyphic text: quadrats of positioned signs. Made by site/lib/hiero/css.ts. */',
    `.hiero{font-family:${family};font-size:1.6em;line-height:1;font-style:normal;font-weight:400;` +
      'letter-spacing:0;word-spacing:0;text-transform:none;font-kerning:none;font-variant-ligatures:none;' +
      'direction:ltr;unicode-bidi:isolate;vertical-align:-.1em}',
    // A line from right to left. The signs are strong left-to-right characters, so the order of the quadrats is
    // forced. The text in the page stays in reading order.
    '.hiero[dir=rtl]{direction:rtl;unicode-bidi:isolate-override}',
    '.hiero[dir=rtl] .e{unicode-bidi:bidi-override}',
    '.hiero-s{font-size:1.25em}',
    '.hiero-l{font-size:2.5em}',
    '.hiero-xl{font-size:4em}',
    // A quadrat: one em high, as wide as its group. The signs inside are boxes of no width that all start at
    // the bottom left corner, so each one can be moved to its place without regard to the others:
    // --x to the right, --y upward, --z the scale about that corner.
    '.hiero .q{display:inline-block;width:var(--w);height:1em;margin:0 .05em;text-align:left;direction:ltr;' +
      'white-space:nowrap;vertical-align:baseline}',
    '.hiero .s{display:inline-block;width:0;transform-origin:0 100%;' +
      'transform:translate(var(--x),var(--y)) scale(var(--z))}',
    // A sign that faces the other way: the font holds the mirror image of every sign as the feature ss01.
    '.hiero .s.m{font-feature-settings:"ss01"}',
    // Format controls and the signs of a ring stay in the text and take no space. The controls carry the
    // `hidden` attribute for a page without this stylesheet; here they must be a part of the line, or a copy
    // of the text would lose them. `!important` holds against a general rule that hides `[hidden]`.
    '.hiero .k{display:inline!important;font-size:0}',
    '.hiero svg{display:inline-block;margin:0 .05em;vertical-align:baseline;fill:currentColor;overflow:visible}',
    // Enclosures. The ring is drawn with borders, so it stretches to any length of name.
    '.hiero .e{display:inline-block;position:relative;font-size:.8em;vertical-align:.125em;margin:0 .12em;' +
      'padding:.075em .14em;border:.056em solid;white-space:nowrap}',
    '.hiero .e::before,.hiero .e::after{content:"";position:absolute;box-sizing:border-box}',
    // The cartouche: an oval ring with a bar across one end (class b2: the end; class b1: the start).
    '.hiero .ec{border-radius:.6em/50%;padding-inline:.22em}',
    '.hiero .ec.b1{margin-inline-start:.24em}',
    '.hiero .ec.b2{margin-inline-end:.24em}',
    // The bar touches the end of the ring. A browser draws a border a little thinner than .056em when it
    // snaps the border to whole pixels, so the bar lies over the outer third of the ring and no gap can show.
    '.hiero .ec.b1::before{inset-block:-.056em;inset-inline-start:-.09em;border-inline-start:.056em solid}',
    '.hiero .ec.b2::after{inset-block:-.056em;inset-inline-end:-.09em;border-inline-end:.056em solid}',
    '.hiero .ec:not(.b1)::before,.hiero .ec:not(.b2)::after{content:none}',
    // A ring with a lost end is open at that end.
    '.hiero .e.o1{border-inline-start-color:transparent;border-start-start-radius:0;border-end-start-radius:0}',
    '.hiero .e.o2{border-inline-end-color:transparent;border-start-end-radius:0;border-end-end-radius:0}',
    // The Hwt enclosure: a rectangle with a small square in one or two corners.
    '.hiero .eh::before,.hiero .eh::after{width:.36em;height:.36em;border:0 solid}',
    '.hiero .eh::before{inset-inline-start:0;border-inline-end-width:.056em}',
    '.hiero .eh::after{inset-inline-end:0;border-inline-start-width:.056em}',
    '.hiero .eh.b1::before,.hiero .eh.b2::after{bottom:0;border-top-width:.056em}',
    '.hiero .eh.t1::before,.hiero .eh.t2::after{top:0;border-bottom-width:.056em}',
    '.hiero .eh:not(.b1):not(.t1)::before,.hiero .eh:not(.b2):not(.t2)::after{content:none}',
    '.hiero .eh.b1,.hiero .eh.t1{padding-inline-start:.46em}',
    '.hiero .eh.b2,.hiero .eh.t2{padding-inline-end:.46em}',
    // The serekh: a rectangle that ends in the palace front, which is the real sign U+13282.
    '.hiero .es{border-inline-end:0;padding-inline-end:0}',
    '.hiero .es .cap{display:inline-block;font-size:1.262em;margin:-.104em 0 -.104em .1em;' +
      'vertical-align:-.104em}',
    // The walled enclosure: the same ring, with a broken line around it for the bastions. The broken line is
    // an outline, which takes no space, so the box is the box of a cartouche in every browser.
    '.hiero .ew{border-radius:.6em/50%;padding-inline:.22em;margin-inline:.2em;outline:.07em dashed;outline-offset:0}',
  ];
  for (let n = 0; n <= MAX_WIDTH * 100; n += STEP) rules.push(`.x${n}{--x:${em(n)}}`);
  for (let n = 0; n <= 100; n += STEP) rules.push(`.y${n}{--y:${n ? '-' : ''}${em(n)}}`);
  for (let n = MIN_SCALE; n <= 100; n += STEP) rules.push(`.z${n}{--z:${num(n)}}`);
  for (let n = STEP; n <= MAX_WIDTH * 100; n += STEP) rules.push(`.w${n}{--w:${em(n)}}`);
  return rules.join('\n') + '\n';
}
