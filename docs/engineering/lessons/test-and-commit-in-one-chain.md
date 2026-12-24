# A test guards a commit only when the commit cannot run without it

On 24 December 2026 a commit went out with two failing tests of the search. The command ran the tests, filtered their output with `grep`, and
then committed after a semicolon: the failure was on the screen, and the commit ran all the same.

Write `node --test … > log 2>&1 && npx tsc --noEmit -p . && git commit …`. A pipe after the tests hides their exit code, and a semicolon ignores it.
