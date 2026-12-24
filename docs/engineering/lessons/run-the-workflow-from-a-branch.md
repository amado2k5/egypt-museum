Summary: a workflow that was only ever run on main can fail on every other branch; make a plan-only run from a branch before the document says "any branch".

"Deploy UAT" accepts any branch. Its first run from a branch stopped at the check of the addresses, because that check
compares with `origin/main`, and a shallow checkout of another branch does not hold it. All earlier runs were on `main`.

How to apply:
- After a change to a workflow, start it from the branch in its plan-only form, when it has one that writes nothing.
- When a check needs another commit, fetch it in the workflow, beside the check that needs it.
- `actionlint` and the tests of the text find neither of these. Only a run does.
