// The caption of a picture and the notice for a picture that the museum does not show.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captionLicence, notShownNotice } from '../site/templates/parts.ts';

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
