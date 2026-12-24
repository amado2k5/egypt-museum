Summary: read `robots.txt` on the download host too; `download.geonames.org` disallows every robot, so the museum did not fetch a second file from it.

# robots.txt on a dump host

**What happened (24 December 2026).** GeoNames publishes its data as dump files and invites their download. The
museum wanted one more file (`alternatenames/EG.zip`, the names with their languages). The `robots.txt` of
`download.geonames.org` says `User-agent: *` and `Disallow: /`. The brief says to respect `robots.txt`, to prefer a
bulk dump to scraping, and to stop when a site says no. The two rules point in different directions here. The
museum took the strict reading and did not fetch the file.

**What it cost.** A GeoNames spelling has no language in the museum (decision D56).

**How to apply.** Check `robots.txt` of the host that serves the file, not only of the main site. When it disallows
robots, do not fetch; record what is missing, and put it on the list for the founder, who can download a file by
hand.
