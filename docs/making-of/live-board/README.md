# Live progress board for the recording

`index.html` is a full-screen page, designed to be read on a recording, that shows what Claude Fable 5.2 is doing:
the current phase, the step it is on and why, what is next, what just finished, the counts (commits, pull requests
merged, pages, records) and the last CI result. It reloads every 10 seconds and needs no server.

At the start of the run, `log.sh start` (to be written with the other recording scripts once a date is set) copies `index.html` and `status.example.js` to `making-of/live/`, saving the
example as `status.js`, and opens the page in a browser window placed beside the Claude app on screen. After every
step, Fable rewrites `making-of/live/status.js` (the kickoff prompt asks it to). The page then picks up the change at
its next reload, so the recording shows the build's progress without anyone touching the Mac.
