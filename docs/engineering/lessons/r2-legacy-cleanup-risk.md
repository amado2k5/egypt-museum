Summary: Before a new museum's first deploy, add its storage folder to `SEPARATE` in islam.museum's `scripts/r2-cleanup.mjs`; the script now stops at folders it does not know.

All museums share one R2 bucket. Until 26 December 2026 islam.museum's legacy clean-up script protected only five
folders, so a manual run with dry-run off could have deleted old objects under `egypt/`. Pull request 11996 of
islam.museum (merge `dd36d8908`) repaired it: the script skips every folder in `SEPARATE`, and it aborts before it
deletes anything when it finds a top-level folder that is neither there nor its own.

How to apply:
- Add the folder of a new museum to `SEPARATE`, in a pull request to islam.museum, before that museum's first deploy.
  Ask, Egypt, Morocco, Turkey, Iraq, Syria, Indonesia, Pakistan, Yemen, Sudan and Algeria are there already.
- Never give a museum a folder name that islam.museum uses itself (`OWN` in the same script), such as `media` or `en`.
- A checkout of islam.museum from before that merge still has the old script. Do not run the clean-up from it.
