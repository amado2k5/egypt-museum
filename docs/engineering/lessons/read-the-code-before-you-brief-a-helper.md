Summary: before you tell a helper what does not exist, look for it in the code and in the built site; a brief written from memory sent a helper to build calendar pages that were already there.

# Read the code before you brief a helper

On 24 December 2026 the brief for the calendar helper said that the generator made no century, year or day
pages. It made 69 century pages, 2,077 year pages and 367 day pages (`site/templates/axes.ts`). The brief was
written after a compaction, from a summary that did not name those pages. A correction went out some minutes
later; a helper that had started at once would have built a second set.

What to do:

- A brief states facts about the code. Check each one with a tool first: `grep` for the route, list the folder
  of the built site, read the function.
- After a compaction, do not trust "X does not exist yet" from memory or from a summary. A summary lists what
  was talked about, not everything that was built.
- Tell the helper to read the code that is nearest to its task before it writes, and to report what it found
  there. A helper that reads first catches the brief's mistakes.
- When a brief was wrong, send the correction at once and say plainly what was wrong.
