Summary: `build | tail -1 && git commit` commits after a failed build, because the shell looks at `tail`; set `pipefail`, or test the build in a step of its own.

On 24 December 2026 a merge was committed and pushed with a build that stopped with an error. The build ran in a small
script that ended in `| tail`, and the commit was chained to it with `&&`. The exit code was that of `tail`: 0.

The error itself was in the branch that was merged: a story named a record that only another branch had. A text and its
record must arrive together, or the text must wait.

How to apply:
- Begin a script that pipes a build or a test with `set -o pipefail`.
- After a merge, build and test first, and commit in a second command.
