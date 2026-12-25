// Tests of the generator's small parts and of the checks that guard the built pages.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { esc, h, join, num, raw, markScripts } from '../site/lib/html.ts';
import { accountSection, leavesOf, locWords, Notes, plain, prose, splitFront, stripCites, opensWith } from '../site/lib/prose.ts';
import { FORMULA, SIGN } from '../site/lib/honorific.ts';
import { t } from '../site/lib/strings.ts';
import { chapterYears } from '../site/templates/shell.ts';
import { holdings, holdingsLine } from '../site/lib/holdings.ts';
import type { R, Store } from '../site/lib/store.ts';
import { connections } from '../site/templates/record.ts';
import { cards } from '../site/templates/parts.ts';
import { squeezeCss } from '../site/lib/assets.ts';
import { pageProblems, withoutLangElements } from '../tools/check/built.ts';
import { hex, oklch, ratio, readTokens } from '../tools/check/contrast.ts';

test('h escapes every value except Raw, joins arrays and drops null and false', () => {
  const name = '<b>"A" & B</b>';
  assert.equal(h`<p title="${name}">${name}</p>`.s, '<p title="&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;">&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;</p>');
  assert.equal(h`<ul>${['a', 'b'].map((x) => h`<li>${x}</li>`)}</ul>`.s, '<ul><li>a</li><li>b</li></ul>');
  assert.equal(h`a${null}b${false}c${undefined}d${0}`.s, 'abcd0');
  assert.equal(h`${raw('<i>x</i>')}`.s, '<i>x</i>');
  assert.equal(esc("it's"), 'it&#39;s');
  assert.equal(join(['a', '', 'b'], ' · ').s, 'a · b');
  assert.equal(num(1234567), '1,234,567');
});

test('citation markers become numbered notes, and the same source keeps its number', () => {
  const notes = new Notes();
  const out = plain('First fact. {cite:book-a p. 12} Second fact. {cite:book-b} Again. {cite:book-a p. 12}', notes).s;
  assert.equal(notes.list.length, 2);
  assert.deepEqual(notes.list[0], { id: 'source/book-a', loc: 'p. 12' });
  assert.match(out, /First fact\.<sup class="cite"><a href="#src-1"/);
  assert.match(out, /Again\.<sup class="cite"><a href="#src-1"/);
  assert.equal(stripCites('A fact. {cite:book-a p. 12} More.'), 'A fact. More.');
});

test('prose moves headings down and refuses a first-level heading', () => {
  const notes = new Notes();
  assert.match(prose('## Part\n\nText.', notes, 1).s, /<h3>Part<\/h3>/);
  assert.match(prose('## Part\n\nText.', notes).s, /<h2>Part<\/h2>/);
  assert.throws(() => prose('# Title', notes));
  // Raw HTML in prose is shown as text, never run.
  assert.doesNotMatch(prose('<script>alert(1)</script>', notes).s, /<script>/);
});

test('the hint of a marker is for the checker: it is not a part of the locator, and the link to the page stays', () => {
  const notes = new Notes();
  const leaves = new Map([['source/book-a|v.2 p.64', 'https://archive.example/book-a/page/n63']]);
  const out = prose('A fact. {cite:book-a v.2 p.64 "three months|twenty thousand"} More. {cite:book-a p.9 "one word"}', notes, 0, leaves).s;
  assert.doesNotMatch(out, /quot|three months|one word/);
  assert.deepEqual(notes.list, [
    { id: 'source/book-a', loc: 'volume 2, page 64 of the scan', url: 'https://archive.example/book-a/page/n63' },
    { id: 'source/book-a', loc: 'page 9 of the scan' },
  ]);
});

test('a missing interface string stops the build', () => {
  assert.equal(t('site.skip'), 'Skip to content');
  assert.throws(() => t('no.such.key'));
});

test('squeezeCss removes comments and space and keeps the rules', () => {
  assert.equal(squeezeCss('/* note */\na { color: red; }\n\n.b > .c { margin: 0 auto; }\n'), 'a{color: red}\n.b>.c{margin: 0 auto}\n');
  // Text inside a string is never changed.
  assert.equal(squeezeCss('a::before { content: " > , ; "; }'), 'a::before{content: " > , ; "}\n');
});

const GOOD = `<!doctype html>
<html lang="en">
<head><title>X</title><meta name="description" content="About X."><link rel="canonical" href="https://e.example/x/"><meta property="og:image" content="https://e.example/media/share/met/1.jpg"></head>
<body><a class="skip" href="#main">Skip</a><main id="main"><h1>X</h1><h2 id="a">A</h2><h3>B</h3><img src="/media/x-400.avif" width="400" height="300" alt="A jar"></main></body></html>`;

test('the page check accepts a good page and names each defect of a bad one', () => {
  assert.deepEqual(pageProblems('x/index.html', GOOD, 'https://e.example'), []);
  assert.match(pageProblems('x/index.html', GOOD.replace('</main>', '<p>p.9 &amp;quot;a hint&amp;quot;</p></main>'), 'https://e.example').join('; '), /escaped twice/);
  const bad = (change: (s: string) => string) => pageProblems('x/index.html', change(GOOD), 'https://e.example').join('; ');
  assert.match(bad((h) => h.replace('/media/share/met/1.jpg', '/media/met/1-960.avif')), /no preview card/);
  assert.match(bad((h) => h.replace(/<meta property="og:image"[^>]*>/, '')), /no preview card/);
  assert.match(bad((s) => s.replace('<h2 id="a">A</h2>', '')), /heading order/);
  assert.match(bad((s) => s.replace('<h1>X</h1>', '<h1>X</h1><h1>Y</h1>')), /2 <h1>/);
  assert.match(bad((s) => s.replace(' alt="A jar"', '')), /no alt/);
  assert.match(bad((s) => s.replace(' width="400"', '')), /width and height/);
  assert.match(bad((s) => s.replace('<h3>B</h3>', '<h3 style="color:red">B</h3>')), /style attribute/);
  assert.match(bad((s) => s.replace('<h3>B</h3>', '<script>x()</script>')), /inline script/);
  assert.match(bad((s) => s.replace('<h3>B</h3>', '<h3 id="a">B</h3>')), /used twice/);
  assert.match(bad((s) => s.replace('<h3>B</h3>', '<a href="#nowhere">z</a>')), /missing anchor/);
  assert.match(bad((s) => s.replace('https://e.example/x/', 'https://e.example/y/')), /canonical/);
  assert.match(bad((s) => s.replace('<head>', '<head><meta name="robots" content="noindex">')), /noindex/);
  assert.match(bad((s) => s.replace('<h3>B</h3>', '<a href="/x/"></a>')), /no text/);
});

test('contrast: known ratios, the token reader and the colour conversion', () => {
  const lum = (s: string) => { const [r, g, b] = hex(s).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  assert.equal(Math.round(ratio(lum('#ffffff'), lum('#000000'))), 21);
  assert.equal(ratio(lum('#777777'), lum('#ffffff')).toFixed(2), '4.48');
  assert.deepEqual(readTokens('--bg: light-dark(#f6efe0, #0c0a07);'), { bg: { light: '#f6efe0', dark: '#0c0a07' } });
  // OKLCH white and black.
  assert.ok(oklch(1, 0, 0).every((x) => Math.abs(x - 1) < 0.001));
  assert.ok(oklch(0, 0, 0).every((x) => Math.abs(x) < 0.001));
});

test('h marks words in other scripts in text, and only escapes them in attributes and titles', () => {
  const name = 'Cairo (\u0627\u0644\u0642\u0627\u0647\u0631\u0629) & more';
  assert.equal(h`<p>${name}</p>`.s, '<p>Cairo (<bdi lang="ar" dir="rtl">\u0627\u0644\u0642\u0627\u0647\u0631\u0629</bdi>) &amp; more</p>');
  assert.equal(h`<a href="/x/" title="${name}">x</a>`.s, '<a href="/x/" title="Cairo (\u0627\u0644\u0642\u0627\u0647\u0631\u0629) &amp; more">x</a>');
  assert.equal(h`<title>${name} \u00b7 ${'Egypt'}</title>`.s, '<title>Cairo (\u0627\u0644\u0642\u0627\u0647\u0631\u0629) &amp; more \u00b7 Egypt</title>');
  // A value after the tag has closed is text again.
  assert.equal(h`<a href="${'/x/'}">${'\u0645\u0635\u0631'}</a>`.s, '<a href="/x/"><bdi lang="ar" dir="rtl">\u0645\u0635\u0631</bdi></a>');
  // An element that already names the language is left as it is.
  assert.equal(h`<bdi lang="${'ar'}" dir="rtl">${'\u0645\u0635\u0631'}</bdi>`.s, '<bdi lang="ar" dir="rtl">\u0645\u0635\u0631</bdi>');
  // Two words of one script and what stands between them are one run; other scripts get their own language.
  assert.equal(markScripts('\u0641\u062a\u0648\u062d \u0645\u0635\u0631, p. 108'), '<bdi lang="ar" dir="rtl">\u0641\u062a\u0648\u062d \u0645\u0635\u0631</bdi>, p. 108');
  assert.equal(markScripts('\u2c98\u2c81\u2c9b and \u1f08\u03bb\u03b5\u03be'), '<span lang="cop">\u2c98\u2c81\u2c9b</span> and <span lang="el">\u1f08\u03bb\u03b5\u03be</span>');
  assert.equal(markScripts('plain &amp; simple'), 'plain &amp; simple');
});

test('pageProblems reports a word in another script that has no language', () => {
  const page = (body: string) => `<!doctype html><html lang="en"><head><title>T</title><meta name="description" content="d"><link rel="canonical" href="https://x.test/"><meta property="og:image" content="https://x.test/share.jpg"></head><body><a class="skip" href="#main">Skip</a><main id="main"><h1>T</h1>${body}</main></body></html>`;
  assert.deepEqual(pageProblems('index.html', page('<p>Cairo <bdi lang="ar" dir="rtl">\u0627\u0644\u0642\u0627\u0647\u0631\u0629</bdi></p>'), 'https://x.test'), []);
  assert.match(pageProblems('index.html', page('<p>Cairo \u0627\u0644\u0642\u0627\u0647\u0631\u0629</p>'), 'https://x.test').join('|'), /text in another script with no lang/);
});

test('the language of an element covers the elements inside it, and nothing after its end', () => {
  const page = (body: string) => `<!doctype html><html lang="en"><head><title>T</title><meta name="description" content="d"><link rel="canonical" href="https://x.test/"><meta property="og:image" content="https://x.test/share.jpg"></head><body><a class="skip" href="#main">Skip</a><main id="main"><h1>T</h1>${body}</main></body></html>`;
  const problems = (body: string) => pageProblems('index.html', page(body), 'https://x.test').join('|');
  const a = String.fromCodePoint(0x13000), b = String.fromCodePoint(0x13001);
  // The hieroglyph engine: one span with the language, and a span for each group and each sign inside it.
  const drawn = `<span class="hiero" lang="egy" role="img" aria-label="A name"><span class="q w98"><span class="s x0 y0 z100">${a}</span></span><span class="e ec"><span class="q w98"><span class="s x0 y0 z100">${b}</span></span></span></span>`;
  assert.equal(problems(`<p>Name ${drawn} <code>A1-A2</code></p>`), '');
  assert.equal(withoutLangElements(`x${drawn}y`), 'xy');
  assert.equal(withoutLangElements(`<p>${drawn}</p><p>${drawn}</p>`), '<p></p><p></p>');
  // The same spans with no language on any of them are a fault.
  assert.match(problems(`<p>${drawn.replace(' lang="egy"', '')}</p>`), /text in another script with no lang/);
  // A sign after the end of the element that names the language is a fault.
  assert.match(problems(`<p>${drawn}<span class="s">${b}</span></p>`), /text in another script with no lang/);
  // A sign in an element of another name inside the language element is covered.
  assert.equal(withoutLangElements(`<span lang="egy"><i>${a}</i><span>${b}</span></span>z`), 'z');
  // An element that is not closed covers nothing, so its text is still reported.
  assert.equal(withoutLangElements(`<span lang="egy">${a}<span>${b}</span>`), `<span lang="egy">${a}<span>${b}</span>`);
  assert.match(problems(`<p><span lang="egy">${a}<span>${b}</span></p>`), /text in another script with no lang/);
});

test('a prose file of a record says who wrote it and when', () => {
  const { front, body } = splitFront('---\nby: Claude Fable 5.2\nwritten: 2026-12-24\n---\n\nText. {cite:a p.1}\n', 'x.md');
  assert.equal(front.by, 'Claude Fable 5.2');
  assert.deepEqual(front.written, { y: 2026, m: 12, d: 24, p: 'day' });
  assert.equal(body, '\nText. {cite:a p.1}\n');
  // No front part, a missing line, a day in another form and an unknown line all stop the build.
  assert.throws(() => splitFront('Text.', 'x.md'), /front part/);
  assert.throws(() => splitFront('---\nwritten: 2026-12-24\n---\nText.', 'x.md'), /who wrote/);
  assert.throws(() => splitFront('---\nby: A\nwritten: 24 December 2026\n---\nText.', 'x.md'), /written/);
  assert.throws(() => splitFront('---\nby: A\nwritten: 2026-12-24\ntitle: T\n---\nText.', 'x.md'), /unknown line/);
});

test('the account section shows the prose and the line of its writer, never the front part', () => {
  const notes = new Notes();
  const html = accountSection('---\nby: Claude Fable 5.2\nwritten: 2026-12-24\n---\n\nOpening. {cite:a p.1}\n\n## Part\n\nText.\n', 'x.md', notes).s;
  assert.match(html, /<h2 id="h-account">The account<\/h2>/);
  assert.match(html, /<h3 id="a-part">Part<\/h3>/);
  assert.match(html, /written by an AI model \(Claude Fable 5\.2\) on 24 December 2026/);
  assert.doesNotMatch(html, /by: Claude|<hr>/);
  assert.equal(notes.list.length, 1);
});

test('a checked book citation links to its scanned page and names the page of the scan', () => {
  const stored = '{"v":1,"cites":[\n{"s":"source/a","loc":"v.2 p.64","hash":"x","status":"verified","offset":1,"leaf":"https://archive.org/details/a2/page/n64"},\n'
    + '{"s":"source/a","loc":"v.2 p.64","hash":"y","status":"verified","offset":0,"leaf":"https://archive.org/details/a2/page/n63"},\n'
    + '{"s":"source/b","loc":"p.9","hash":"z","status":"terms-missing","leaf":"https://archive.org/details/b/page/n8"}\n]}';
  const leaves = leavesOf(stored);
  // The result with the offset 0 gives the address; a result that is not verified gives none.
  assert.equal(leaves.get('source/a|v.2 p.64'), 'https://archive.org/details/a2/page/n63');
  assert.equal(leaves.has('source/b|p.9'), false);
  const notes = new Notes();
  accountSection('---\nby: M\nwritten: 2026-12-24\n---\nText. {cite:a v.2 p.64}\n', 'x.md', notes, stored);
  assert.equal(notes.list[0].url, 'https://archive.org/details/a2/page/n63');
  assert.equal(notes.list[0].loc, 'volume 2, page 64 of the scan');
  assert.equal(locWords('v.2 p.64'), 'volume 2, page 64 of the scan');
  assert.equal(locWords('p.120'), 'page 120 of the scan');
  assert.equal(locWords('v.3'), 'volume 3');
  assert.equal(locWords('Q129234'), 'Q129234');
  assert.equal(locWords('546454'), '546454');
});

test('the note of an e-book says that it has no page numbers', () => {
  const stored = '{"v":1,"cites":[\n{"s":"source/f","loc":"","hash":"x","status":"verified","leaf":"https://www.gutenberg.org/ebooks/1"}\n]}';
  const notes = new Notes();
  accountSection('---\nby: M\nwritten: 2026-12-24\n---\nText. {cite:f}\n', 'x.md', notes, stored);
  assert.equal(notes.list[0].loc, 'an e-book without page numbers');
  assert.equal(notes.list[0].url, 'https://www.gutenberg.org/ebooks/1');
});

test('a model that changes a text later is named with its day', () => {
  const file = '---\nby: Claude Fable 5.2\nwritten: 2026-12-24\nrevised: Claude Opus 5.6, 2026-12-24\n---\n\nText.\n';
  assert.deepEqual(splitFront(file, 'x.md').front.revised, [{ by: 'Claude Opus 5.6', on: { y: 2026, m: 12, d: 24, p: 'day' } }]);
  assert.match(accountSection(file, 'x.md', new Notes()).s, /\(Claude Fable 5\.2\) on 24 December 2026.*\(Claude Opus 5\.6\) changed parts of it on 24 December 2026/);
  assert.throws(() => splitFront('---\nby: A\nwritten: 2026-12-24\nrevised: B\n---\nText.', 'x.md'), /revised/);
});

test('a note of a Wikidata item leads to the item, and a note takes an address that comes later', () => {
  const notes = new Notes();
  prose('A. {cite:wikidata Q146055} B. {cite:book-b}', notes);
  assert.equal(notes.list[0].url, 'https://www.wikidata.org/wiki/Q146055');
  assert.equal(notes.add({ id: 'source/book-b', url: 'https://example.org/b' }), 2);
  assert.equal(notes.list[1].url, 'https://example.org/b');
});

test('the years of a chapter say where they are approximate', () => {
  assert.equal(chapterYears({ start: -1548, end: -1086 }), 'c. 1548–c. 1086 BCE');
  assert.equal(chapterYears({ start: -1086, end: -664 }), 'c. 1086–664 BCE');
  assert.equal(chapterYears({ start: -30, end: 394 }), '30 BCE–394 CE');
  assert.equal(chapterYears({ start: -700000, end: -2950 }), 'to c. 2950 BCE');
  assert.equal(chapterYears({ start: 2011, end: null }), '2011 to the present');
});

// The pages said "77,640 objects in 210 museums and libraries": 210 was every holder record, and 19 of them had an object.
test('the figures of the holders count only the keepers of an object, and only the objects that name one', () => {
  const r = (id: string, held: string[] = []): R => ({ id, cls: id.split('/')[0], label: id, rel: held.map((h) => ['held_by', h, { s: 0 }]) }) as unknown as R;
  const records = [r('object/a', ['holder/met']), r('object/b', ['holder/met', 'holder/louvre']), r('object/c', ['monument/saint-catherine']), r('object/d'),
    r('work/w', ['holder/library']), r('holder/met'), r('holder/louvre'), r('holder/library'), r('holder/empty'), r('monument/saint-catherine')];
  const byClass = new Map<string, R[]>();
  for (const x of records) byClass.set(x.cls, [...(byClass.get(x.cls) ?? []), x]);
  const store = { byClass, byId: new Map(records.map((x) => [x.id, x])) } as unknown as Store;
  const s = holdings(store);
  assert.deepEqual([s.objects, s.named, s.inHolders, s.holders], [4, 3, 2, 2]);
  assert.deepEqual(s.keepers.map((k) => [k.x.id, k.n]), [['holder/met', 2], ['holder/louvre', 1], ['monument/saint-catherine', 1]]);
  assert.equal(holdingsLine(store), '4 objects, 2 of them in 2 museums, libraries and collections');
});

// "Said to be from Dendera" was a link "Found at: Dendera" with no word of the doubt, on the page of the object and
// on the page of the place.
test('a connection that its source doubts says so on both pages; a second statement without a doubt wins', () => {
  const rec = (id: string, kind: string, rel: unknown[] = []): R =>
    ({ id, cls: id.split('/')[0], slug: id.split('/')[1], url: `/${id}/`, kind, label: id, rel, inb: [], src: [], imp: 3 }) as unknown as R;
  const jar = rec('object/jar', 'vessel', [['found_at', 'place/dendera', { s: 0, cert: 'said to be' }]]);
  const cup = rec('object/cup', 'vessel', [['found_at', 'place/dendera', { s: 0, cert: 'near' }], ['found_at', 'place/dendera', { s: 0 }]]);
  const place = rec('place/dendera', 'village');
  place.inb = [['found_at', 'object/jar', { s: 0, cert: 'said to be' }], ['found_at', 'object/cup', { s: 0 }]];
  const byId = new Map([jar, cup, place].map((x) => [x.id, x]));
  const store = {
    byId, schema: {
      predicates: { found_at: { out: 'Found at', in: 'Found here' } },
      classes: { object: { plural: 'objects' }, place: { plural: 'places' } }, kinds: {},
    },
  } as unknown as Store;
  const [from] = connections(store, jar);
  assert.equal(from.cert.get('place/dendera'), 'said to be');
  assert.match(cards(store, from.list, { cert: from.cert, from: jar.id }).s, /in the source: said to be/);
  assert.equal(connections(store, cup)[0].cert.size, 0);
  const [here] = connections(store, place);
  assert.deepEqual([...here.cert], [['object/jar', 'said to be']]);
  assert.equal(cards(store, here.list, { cert: here.cert, from: place.id }).s.match(/in the source/g)?.length, 1);
});

test('the line under the title is not said twice: an account that opens with it is found, a cut line too', () => {
  const account = '<section class="account" aria-labelledby="h-account"><h2 id="h-account">The account</h2><p>Al-Azhar at Cairo: founded by the Fatimids<sup class="cite">1</sup> as a mosque, then a school &amp; more.</p></section>';
  assert.equal(opensWith(account, 'Al-Azhar at Cairo: founded by the Fatimids as a mosq…'), true);
  assert.equal(opensWith(account, 'Al-Azhar at Cairo: founded by the Fatimids as a mosque, then a school & more.'), true);
  assert.equal(opensWith(account, 'Al-Azhar at Cairo: founded by the Tulunids as a mosque'), false);
  // A line of a few words is a label and not a sentence: it stays.
  assert.equal(opensWith(account, 'Al-Azhar at Cairo'), false);
  assert.equal(opensWith('', 'Al-Azhar at Cairo: founded by the Fatimids as a mosque'), false);
  // The builder adds the honorifics to the account alone.
  const companion = `<section class="account"><p>Close companion of the Prophet ${SIGN} and of Umar ${FORMULA.m}, the first caliph (r. 632–634 CE). He was born at Mecca.</p></section>`;
  assert.equal(opensWith(companion, 'Close companion of the Prophet and of Umar, the first caliph (r. 632–634 CE).'), true);
  // A short line counts when it is the whole first sentence, and not when it only begins one.
  const king = '<section class="account"><p>King of Libya (1889–1983). Born at Jaghbub, he succeeded his cousin.</p></section>';
  assert.equal(opensWith(king, 'King of Libya (1889–1983).'), true);
  assert.equal(opensWith(king, 'King of Libya'), false);
});
