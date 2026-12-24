// The caption of a picture and the notice for a picture that the museum does not show.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captionLicence, figure, hasThumb, notShownNotice, originalFile } from '../site/templates/parts.ts';

const CLASSES = {
  pd: { label: 'Public domain', url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  cc0: { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  'cc-by': { label: 'CC BY', url: 'https://creativecommons.org/licenses/by/4.0/' },
  'cc-by-sa': { label: 'CC BY-SA', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
};

test('a record flagged as a depiction of a prophet gets the notice with the link to its holder', () => {
  const text = (x: unknown): string => (x as { s: string }).s;
  const html = text(notShownNotice(['prophet-depiction'], 'https://example.org/works/1'));
  assert.match(html, /does not show pictures of prophets/);
  assert.match(html, /href="https:\/\/example\.org\/works\/1"/);
  // No holder address: the notice still stands.
  assert.match(text(notShownNotice(['prophet-depiction'], undefined)), /does not show pictures of prophets/);
  // No flag, no notice.
  assert.equal(notShownNotice(undefined, 'https://example.org/'), '');
  assert.equal(notShownNotice(['human-remains'], 'https://example.org/'), '');
});

test('the caption names the exact licence and links only to the address of that version', () => {
  // The source gives the version and its address.
  assert.deepEqual(captionLicence({ lic: 'cc-by-sa', facts: [{ k: 'licence', v: 'CC BY-SA 2.0' }], x: { licence_url: 'https://creativecommons.org/licenses/by-sa/2.0/' } }, CLASSES),
    { label: 'CC BY-SA 2.0', url: 'https://creativecommons.org/licenses/by-sa/2.0/' });
  // A versioned class without an address of its own gets no link: the 4.0 text is not the text of 2.0.
  assert.deepEqual(captionLicence({ lic: 'cc-by', facts: [{ k: 'licence', v: 'CC BY 2.5' }] }, CLASSES), { label: 'CC BY 2.5' });
  assert.deepEqual(captionLicence({ lic: 'cc-by' }, CLASSES), { label: 'CC BY' });
  // A class with one text keeps its address.
  assert.deepEqual(captionLicence({ lic: 'cc0' }, CLASSES), { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' });
  assert.deepEqual(captionLicence({ lic: 'pd', facts: [{ k: 'licence', v: 'Public domain' }] }, CLASSES),
    { label: 'Public domain', url: 'https://creativecommons.org/publicdomain/mark/1.0/' });
  // An address that is not of Creative Commons is not trusted as a licence address.
  assert.deepEqual(captionLicence({ lic: 'cc-by', x: { licence_url: 'https://example.org/licence' } }, CLASSES), { label: 'CC BY' });
  // The older "http:" address of a Creative Commons licence is the same page.
  assert.deepEqual(captionLicence({ lic: 'cc-by-sa', facts: [{ k: 'licence', v: 'CC BY-SA 3.0' }], x: { licence_url: 'http://creativecommons.org/licenses/by-sa/3.0/' } }, CLASSES),
    { label: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' });
  assert.equal(captionLicence({}, CLASSES), undefined);
});

// A store with one media record is all that figure() asks for.
const storeOf = (m: Record<string, unknown>) => ({ byId: new Map([[m.id as string, m]]), schema: { licences: CLASSES } }) as unknown as Parameters<typeof figure>[0];
const picture = (more: Record<string, unknown> = {}) => ({
  id: 'media/met-1', kind: 'image', label: 'Mummy of Nesiamun', desc: 'Mummy: Mummy of Nesiamun', lic: 'cc0',
  credit: 'The Metropolitan Museum of Art, New York', page: 'https://www.metmuseum.org/art/collection/search/1',
  file: { base: 'met/1', w: [400, 960, 1920], ow: 2000, oh: 1000, fmt: 'avif' },
  src: [{ id: 'source/met-open-access', url: 'https://images.metmuseum.org/CRDImages/eg/original/1.jpg' }], ...more,
});
const html = (m: Record<string, unknown>): string => (figure(storeOf(m), m.id as string) as { s: string }).s;

test('a caption links to the page of the holder and gives the address of the original picture file', () => {
  const page = html(picture());
  assert.match(page, /<a href="https:\/\/www\.metmuseum\.org\/art\/collection\/search\/1" rel="external">The original at its holder<\/a>/);
  assert.match(page, /<a href="https:\/\/images\.metmuseum\.org\/CRDImages\/eg\/original\/1\.jpg" rel="external">The picture file at its source<\/a>/);
  // A record whose source address is the page of the holder has no second link.
  assert.doesNotMatch(html(picture({ src: [{ id: 'source/met-open-access', url: 'https://www.metmuseum.org/art/collection/search/1' }] })), /The picture file at its source/);
  assert.equal(originalFile({ page: 'https://example.org/1', src: [{ url: 'https://example.org/1.jpg' }] }), 'https://example.org/1.jpg');
  assert.equal(originalFile({ page: 'https://example.org/1', src: [{ url: 'https://example.org/1.jpg' }], flags: ['human-remains'] }), undefined);
  assert.equal(originalFile({ page: 'https://example.org/1', src: [{ url: 'https://example.org/1.jpg' }], flags: ['prophet-depiction'] }), undefined);
  assert.equal(originalFile({ page: 'https://example.org/1', src: [{}] }), undefined);
});

test('a veiled picture is not in the page before the visitor opens the notice, with scripts or without', () => {
  const page = html(picture({ flags: ['human-remains'] }));
  // The only <img> is the blurred preview. The sharp picture is a link inside the closed notice: nothing can
  // fetch it before the visitor opens the notice and follows the link, or the script puts the picture there.
  const imgs = page.match(/<img\b[^>]*>/g) ?? [];
  assert.equal(imgs.length, 1);
  assert.match(imgs[0], /src="\/media\/met\/1-veil\.avif"/);
  assert.doesNotMatch(page, /srcset|<source\b|preload|background/);
  assert.match(page, /<details><summary>.*This picture shows human remains.*<\/summary><p class="veil-open"><a href="\/media\/met\/1-960\.avif" data-w="960" data-h="480" data-alt="Mummy: Mummy of Nesiamun">Show the picture<\/a><\/p><\/details>/);
  assert.doesNotMatch(page, /<details open/);
  assert.match(page, /never without this notice/);
  // The caption keeps the link to the holder and gives no direct address of the picture.
  assert.match(page, /The original at its holder/);
  assert.doesNotMatch(page, /images\.metmuseum\.org/);
});

test('a hidden picture gives the notice and the link to the holder, and nothing of the picture', () => {
  const page = html(picture({ flags: ['prophet-depiction'], file: undefined, x: { base: 'met/1' } }));
  assert.match(page, /does not show pictures of prophets/);
  assert.match(page, /href="https:\/\/www\.metmuseum\.org\/art\/collection\/search\/1"/);
  assert.doesNotMatch(page, /<img|\/media\/|images\.metmuseum\.org/);
});

test('a list shows the small picture of a record only when the picture is neither hidden nor veiled', () => {
  const plain = picture();
  assert.ok(hasThumb(storeOf(plain), { img: ['media/met-1'] }));
  assert.ok(!hasThumb(storeOf(picture({ flags: ['human-remains'] })), { img: ['media/met-1'] }));
  assert.ok(!hasThumb(storeOf(plain), { img: [] }));
  assert.ok(!hasThumb(storeOf(plain), {}));
});
