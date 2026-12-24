Summary: a shell reads its script while it runs, so an edit changes the run that is under way; write a new file, or wait until the run ends.

# Do not edit a running script

**What happened (24 December 2026).** The script that runs types, tests, build and checks of a branch was edited while it was at
work on another branch. `sh` reads a script piece by piece from the file. It went on at the old position in the new text: it ran one step
twice, started a second copy of the checks beside the first, and lost the process that it had to wait for. The result
of that run could not be used.

**A second trap of the same hour.** A loop waited until `pgrep -f "quick_check"` found nothing. The loop's own command line holds these
words, so it always found itself and would have waited for ever.

**What to do.**

- Save a changed script under a new name, or change it when no run is under way.
- Wait for a process by its number (`while kill -0 <pid>`), not by words of its command line.
- When a run was disturbed, do not read its result as a pass or as a failure: run it again.
