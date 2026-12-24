Summary: Cloudflare adds one script tag to every HTML page of the islam.museum zone and removes the page's ETag; measure the live zone before trusting what the Worker sends.

The deploy agent read the live zone on 24 December 2026 (read-only requests). Every HTML page of the zone, on any
subdomain, comes back with one extra `<script … src="https://<host>/.webmcp/bridge.js" …>` in the head and without
an ETag. The zone also has a wildcard DNS record, so `egypt.islam.museum` answered (with another origin's 404
page, from the zone's cache) before anything was deployed. Details and evidence: `06-hosting-and-deploy.md`,
section 4.

How to apply:
- The smoke test compares live pages with the build after it removes exactly that one tag, and checks ETag and
  304 on the stylesheet, which the edge does not change.
- The page content security policy must keep allowing same-host scripts, or the browser reports an error on every
  page.
- The setting is the founder's, in the zone. The final report names it.
- "The host answers" is not proof of a deploy. Compare bytes.
