Summary: the check `addresses` compares the branch with origin/main; when main moves on, a branch that touched no data fails with thousands of lost addresses.

On 24 December 2026 `npm run check:data` reported 7,122 lost addresses on a branch that had not changed one record. The
published version is read from origin/main, and another branch with new records had been merged there an hour before.
All worktrees of a clone share the remote branches, so a push from any of them moves the reference for all.

How to apply:
- Before you look for the fault in your own work: `git merge-base HEAD origin/main` against `git rev-parse origin/main`,
  and `git diff --stat <base> HEAD -- data schema`.
- Do not write reasons into `schema/former.json` and do not run `former.ts` for this. Merge main, then run the check again.
