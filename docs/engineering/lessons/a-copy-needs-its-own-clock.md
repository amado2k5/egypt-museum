# A copy needs its own clock

Summary: do not trust a cache to forget on time; write the time into the copy and judge its age yourself, and let the smoke test compare every file that keeps its name, not one of them.

On 25 December 2026 the second deploy went red after ten minutes of asking: the live `site.css` was not the one of the build. The upload was right. The Worker had given its copy to the edge with `max-age=300`, and the edge gave it back an hour later.

What showed the cause in one minute: a `HEAD` request, which our Worker answers from the bucket, beside a `GET`, which it answers from the edge. Two ETags, so two files.

What the red check did not say: seven more stylesheets and scripts were old too. The test read one file and stood for all of them.

Before the first deploy nothing could be old, so the first deploy proved nothing about this. A rule about "the time after a deploy" needs a second deploy, or a test in which the cache does not keep its word.
