Summary: islam.museum's legacy R2 clean-up script would delete old objects under `egypt/`; it must not be run with dry-run off until `egypt` is on its protected list.

`scripts/r2-cleanup.mjs` in islam.museum protects only the folders matched by
`/^(games|dive|university|school|_r2-sync)\//` (line 101 at commit `d61cb85f13d`). Anything else older than the
retention period (30 days by default) is a candidate for deletion in a manual run with dry-run off. The newer
inventory tool (`scripts/r2_inventory.py`) treats unknown folders as protected, so it is safe.

How to apply:
- The pull request to islam.museum (section 10 of the prompt) adds `egypt` to that list.
- The final report tells the founder not to run the legacy clean-up with dry-run off before that pull request is
  merged. The folder `ask/` is also missing from the list; that is islam.museum's to fix and is reported, not
  changed.
