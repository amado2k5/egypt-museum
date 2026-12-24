Summary: a colour that goes into an external SVG through `<use>` must be a registered property (`@property`, syntax `<color>`); WebKit works out `light-dark()` again inside the other file, and gives it the wrong theme.

The small map of a record is `<svg><use href="/map-egypt.svg#egypt"/></svg>`. The drawing has no colours of its own: it
reads custom properties that the page sets, such as `--pm-land: var(--bg-sunken)`, and our colours are `light-dark(…)`.

On 24 December 2026 (Playwright 1.66.1) Chromium and Firefox drew both themes right. WebKit drew the dark page with the light map. A
custom property that is not registered passes on as text, so `light-dark()` is worked out in the other document, which has
its own colour scheme: light.

The cure is in `site/styles/placemap.css`: each property is registered with `syntax: "<color>"; inherits: true`. Then the page
works out the colour, and the finished colour passes into the drawing. `tests/placemap.test.ts` fails when a property is
used and not registered.

How to apply:
- Look at anything that uses `<use>` with an outside file in WebKit too, in the dark theme. Chromium alone hides this fault.
- The content security policy of our pages (`default-src 'none'; img-src 'self' …`) lets `<use>` load a file of our own
  origin. All three engines did so behind the local server, which runs the real Worker.
