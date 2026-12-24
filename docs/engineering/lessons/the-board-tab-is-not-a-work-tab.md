Summary: the built-in browser has two tabs, and the first is the live board of the film; every browser call names the work tab (`tabId`), or it runs on whichever tab is in front.

# The board tab is not a work tab

On 24 December 2026 a batch of browser steps without a `tabId` ran on the tab in front. That tab was the live
progress board of the recording (`http://localhost:8766`), and the batch moved it to a test page of the museum.
Two "back" steps put the board back within a minute, but for that minute the film showed the wrong page.

What to do:

- List the tabs once (`tabs_context`) and note which one is yours. Open a tab of your own for the work.
- Pass `tabId` on **every** call: `navigate`, `computer`, `resize_window`, `read_page`, each step of a batch.
- Never navigate, resize or close a tab that you did not open. The board, and any tab of the founder, are not
  yours.
- `about:blank` is not accepted by `navigate`. To load a page again whose address differs only after the `#`,
  add a query (`?v=2`) instead.
