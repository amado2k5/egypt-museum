Summary: never type a time, a count or a CI result by hand on the board, in the journal or in a message; read it from a tool.

A hand-typed "updated 02:25" on the live board was wrong: the real time was 01:40 UTC. Times and counts typed
from memory drift, and the prompt asks that every reported claim be checked against a tool result.

How to apply:
- Update the board only with `tools/making-of/board.mjs`. It stamps the real UTC time, counts commits and merged
  pull requests with git and `gh`, reads pages and records from `dist/_meta/build.json`, and reads the last CI run.
- In the journal and in messages, copy figures from command output of the same session.
