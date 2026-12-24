Summary: a page that is read to be cited is a request by a robot too; read `robots.txt`, comment lines included, before the first request to a site, because the rule "respect robots.txt" had been kept for harvests and forgotten for single news pages.

The museum kept `robots.txt` for every harvest. For single web pages that give one fact, nobody looked. On 24 December 2026 the robots
files of all 81 sites of our web sources were read in one go. Al Jazeera forbids automated reading in words and names Claude's agents;
four of our sources were pages of it. Religion Unplugged names ClaudeBot; one source was a page of it. All five were replaced by books
or by pages of sites that are open, and the texts were written again where the new source says less.

Two sites looked closed at first and are not. UNESCO shuts out crawlers that train models and says in the same file that pages may be
used as a reference (`ai-input=yes, use=reference`). Dawn names Claude-User among the welcome agents. So read the whole file, not the
first match of a name.

What stops it now: `schema/closed-sites.json` lists the sites that say no, and the check `closed` fails when a source is a page of one.
