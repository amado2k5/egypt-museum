Summary: the local checkout of islam.museum is stale; read its files from `origin/main`, not from the working tree.

`/Users/ahmedabdelaal/islam-museum` is on an old branch with local changes that are not ours. Its `origin/main`
is current after a fetch.

How to apply:
- Read a file with `git -C /Users/ahmedabdelaal/islam-museum show origin/main:<path>`.
- A copy of the engineering files of `origin/main` at commit `d61cb85f13d` is in
  `/Volumes/egypt-build/ref/islam-museum-main/` (not in git).
- Never change that checkout. The pull request of section 10 of the prompt is made from a fresh clone.
