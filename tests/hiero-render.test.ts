// The renderer (site/lib/hiero/render.ts): Unicode hieroglyphic text to HTML with real characters.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIN_SCALE, STEP, classNumber, hieroLayoutCss } from '../site/lib/hiero/css.ts';
import { MAX_WIDTH } from '../site/lib/hiero/layout.ts';
import { mdcToUnicode } from '../site/lib/hiero/mdc.ts';
import {
  fallbackSigns, hieroPlain, renderHiero, renderHieroReport, signClasses, signsIn,
} from '../site/lib/hiero/render.ts';
import { copiedText } from '../tools/check/hiero.ts';
import { readTestSet } from '../tools/check/hiero-set.ts';

const u = (...cps: number[]): string => String.fromCodePoint(...cps);
const KEMET = '\u{1318E}\u{13153}\u{133CF}\u{13296}';
// <begin cartouche> <begin enclosure> N5 Y5 L1 <end enclosure> <end cartouche>: "<-ra-mn-xpr->".
const CARTOUCHE = '\u{13379}\u{1343C}\u{131F3}\u{133E0}\u{131A3}\u{1343D}\u{1337A}';

test('the wordmark Kemet renders as four quadrats of one sign each', () => {
  assert.equal(
    renderHiero(KEMET, { label: 'Kemet' }),
    '<span class="hiero" lang="egy" role="img" aria-label="Kemet">' +
      '<span class="q w76"><span class="s x0 y26 z100">\u{1318E}</span></span>' +
      '<span class="q w94"><span class="s x0 y0 z100">\u{13153}</span></span>' +
      '<span class="q w50"><span class="s x0 y36 z100">\u{133CF}</span></span>' +
      '<span class="q w56"><span class="s x0 y20 z100">\u{13296}</span></span>' +
      '</span>',
  );
});

test('a cartouche is an element around its quadrats, and its signs and controls stay in the text', () => {
  const html = renderHiero(CARTOUCHE, { label: 'Men-kheper-Ra' });
  assert.equal(
    html,
    '<span class="hiero" lang="egy" role="img" aria-label="Men-kheper-Ra"><span class="e ec b2">' +
      '<span class="k">\u{13379}</span><span class="k" hidden>\u{1343C}</span>' +
      '<span class="q w46"><span class="s x0 y28 z100">\u{131F3}</span></span>' +
      '<span class="q w100"><span class="s x0 y32 z100">\u{133E0}</span></span>' +
      '<span class="q w66"><span class="s x0 y0 z100">\u{131A3}</span></span>' +
      '<span class="k" hidden>\u{1343D}</span><span class="k">\u{1337A}</span></span></span>',
  );
  assert.equal(copiedText(html), CARTOUCHE);
});

test('a format control inside a group is in the text and takes no place', () => {
  const html = renderHiero(u(0x13000, 0x13430, 0x13250), { label: 'a man above a house' });
  assert.match(html, /<span class="q w54"><span class="s x2 y30 z70">\u{13000}<\/span><span class="k" hidden>\u{13430}<\/span><span class="s x0 y0 z70">\u{13250}<\/span><\/span>/u);
});

test('no rendering has a style attribute, and a copy gives back the text', () => {
  const { strings } = readTestSet();
  assert.ok(strings.length >= 40);
  for (const s of strings) {
    for (const rtl of [false, true]) {
      const html = renderHiero(s.text, { label: s.what, rtl });
      assert.doesNotMatch(html, /\sstyle=/, s.id);
      assert.equal(copiedText(html), s.text, s.id);
      assert.match(html, /^<span class="hiero" lang="egy" role="img" aria-label="[^"]+"( dir="rtl")?>/, s.id);
    }
  }
});

test('the label is escaped', () => {
  const html = renderHiero(KEMET, { label: 'a & "b" <c>' });
  assert.match(html, /aria-label="a &amp; &quot;b&quot; &lt;c&gt;"/);
});

test('a line from right to left has dir="rtl" and every sign has the mirror class', () => {
  const html = renderHiero(u(0x13000, 0x13430, 0x13250), { label: 'x', rtl: true, sizeClass: 'hiero-l' });
  assert.match(html, /^<span class="hiero hiero-l" lang="egy" role="img" aria-label="x" dir="rtl">/);
  assert.equal(html.match(/class="s [^"]* m"/g)?.length, 2);
  // The mirror control turns one sign in a line from left to right, and turns it back in a line from right to left.
  assert.match(renderHiero(u(0x13000, 0x13440), { label: 'x' }), /class="s x0 y0 z100 m"/);
  assert.match(renderHiero(u(0x13000, 0x13440), { label: 'x', rtl: true }), /class="s x0 y0 z100"/);
});

test('without the stylesheet the format controls are hidden and the signs of a ring are not', () => {
  // What a browser shows when no rule applies: every element with the `hidden` attribute is gone.
  const withoutStylesheet = (html: string): string => copiedText(html.replace(/<span class="k" hidden>[^<]*<\/span>/g, ''));
  assert.equal(withoutStylesheet(renderHiero(CARTOUCHE, { label: 'Men-kheper-Ra' })), u(0x13379, 0x131f3, 0x133e0, 0x131a3, 0x1337a));
  assert.equal(withoutStylesheet(renderHiero(u(0x13000, 0x13430, 0x13250), { label: 'x' })), u(0x13000, 0x13250));
  // A group that an SVG draws: the picture stays, and its characters do not stand beside it a second time.
  const damaged = renderHiero(u(0x1340d, 0x13455), { label: 'x' });
  assert.match(damaged, /<svg /);
  assert.equal(withoutStylesheet(damaged), '');
});

test('a size class must be a class name', () => {
  assert.throws(() => renderHiero(KEMET, { label: 'x', sizeClass: 'a" onclick="x' }), /is not a class name/);
});

test('a group that cannot be positioned text is an inline SVG with the same label, and its text stays', () => {
  const report = renderHieroReport(u(0x13443), { label: 'a lost sign' });
  assert.equal(report.fallbacks.length, 1);
  assert.match(report.html, /<span class="k" hidden>\u{13443}<\/span><svg class="g" role="img" aria-label="a lost sign" viewBox="0 0 1000 1000" width="1em" height="1em" fill="currentColor">/u);
  assert.equal(copiedText(report.html), u(0x13443));

  const rotated = renderHieroReport(u(0x13399, 0xfe00), { label: 'V26 turned' });
  assert.deepEqual(rotated.fallbacks.map((f) => f.slice(f.lastIndexOf(': ') + 2)), ['a rotated sign']);
  assert.match(rotated.html, /<path transform="[^"]*rotate\(90\)[^"]*" d="M/);
  assert.deepEqual(fallbackSigns(u(0x13399, 0xfe00)), [0x13399]);
  assert.deepEqual(fallbackSigns(KEMET), []);
});

test('the report counts quadrats and signs and passes on the faults of the text', () => {
  const report = renderHieroReport(CARTOUCHE, { label: 'x' });
  assert.equal(report.quadrats, 3);
  assert.equal(report.signs, 3);
  assert.deepEqual(report.problems, []);
  assert.deepEqual(report.notes, []);
  assert.match(renderHieroReport(u(0x13000, 0x13430), { label: 'x' }).problems[0], /a sign is missing/);
});

test('hieroPlain gives the signs with no format controls', () => {
  assert.equal(hieroPlain(u(0x13000, 0x13430, 0x13250)), u(0x13000, 0x13250));
  assert.equal(hieroPlain(CARTOUCHE), '\u{13379}\u{131F3}\u{133E0}\u{131A3}\u{1337A}');
  assert.equal(hieroPlain(u(0x13000, 0x13440, 0x13441, 0x13001)), `${u(0x13000)} ${u(0x13001)}`);
});

test('signsIn gives each sign once, in code point order', () => {
  assert.deepEqual(signsIn(mdcToUnicode('<-ra-mn-xpr->-ra').text), [0x131a3, 0x131f3, 0x13379, 0x1337a, 0x133e0]);
  assert.deepEqual(signsIn('no signs'), []);
});

test('the classes of a sign are steps of two hundredths of an em', () => {
  assert.equal(classNumber(0.123), 12);
  assert.equal(classNumber(0.13), 14);
  assert.equal(STEP, 2);
  // A sign of the natural size at the top left corner of the layout box.
  const glyph = { x: 0, y: 0, scale: 1, w: 0.695, h: 0.999 };
  assert.equal(signClasses(glyph, 0x13000, false), 's x0 y0 z100');
  assert.equal(signClasses(glyph, 0x13000, true), 's x0 y0 z100 m');
  // A sign is never drawn smaller than the smallest scale class.
  assert.match(signClasses({ ...glyph, scale: 0.01 }, 0x13000, false), new RegExp(` z${MIN_SCALE}$`));
});

test('the stylesheet has a rule for every class that the renderer can write', () => {
  const css = hieroLayoutCss('"Museum Hieroglyphs",serif');
  for (const name of ['x0', `x${MAX_WIDTH * 100}`, 'y0', 'y100', `z${MIN_SCALE}`, 'z100', 'w2', `w${MAX_WIDTH * 100}`]) {
    assert.ok(css.includes(`\n.${name}{`), name);
  }
  assert.match(css, /\.hiero \.s\.m\{font-feature-settings:"ss01"\}/);
  assert.match(css, /\.hiero \.k\{display:inline!important;font-size:0\}/);
  assert.doesNotMatch(css, /url\(|@import|expression/);
});
