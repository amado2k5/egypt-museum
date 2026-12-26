# A check of a page that changes itself waits for a signal from the page, not for a time

Summary: a page that changes itself says when it is ready (`data-fitting`), and the check waits for that mark; a longer pause only hides the fault until the next slow machine.

The browser check failed in GitHub and passed here. The accessibility tool lost an element ("reading 'nthChild'"), because
the slide show was still dividing its slides while the tool read them. The layout check had a pause of 400 ms before it, and
the accessibility check had none. A longer pause would have hidden the fault until the next slow machine.

- `site/scripts/show.js` now marks the show with `data-fitting` while a new fit is due, and `tools/check/browser.ts` waits
  until the mark is gone.
- Reading the code for the cause found a fault for visitors too: on a phone the address bar comes and goes, that counts as a
  resize, and the show went back to the top of a long slide. A resize now counts only when the width changes, or on a desk
  screen.
- An error inside a tool ("could not finish") is a finding, and it is not run again until it passes.
