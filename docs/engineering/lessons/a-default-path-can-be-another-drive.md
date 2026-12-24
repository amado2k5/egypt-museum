Summary: `scripts/common.py` writes to a drive that is not the harvest when `EGYPT_RAW` is not set; set the environment in the same command that starts a writing tool, and read the first lines of its log.

On 24 December 2026 an agent started the harvest of the lead pictures a second time. The first command had read the
file with the environment, the second had not. `common.py` has a default root, `/Volumes/exmicroSD/egypt-museum-raw`
(the drive on which the harvest began), and that drive was mounted. So nothing failed: the run made a new folder
there, wrote 189 pictures and added 189 lines to the manifest of that drive. The sign was in the log. It said
"saved 50" for 50 files that the harvest had already, where it had to say "kept 50".

How to apply:
- Each shell command starts fresh. Set `EGYPT_RAW` and `EGYPT_WORK` in the command that starts the tool, not in an
  earlier one.
- When a tool is run a second time, know before you start it what it must say ("kept"), and stop it when it says
  something else.
- A tool that writes outside the repository must not fall back to a path. `commons.py --titles` now stops when
  `EGYPT_RAW` is not set. The older harvesters still have the default.
- When it happened: stop your own process, look, change nothing on the other drive, and tell the coordinator the
  exact paths.
