# The making of egypt.islam.museum: recording plan

Draft of 23 December 2026. The founder wants the making of egypt.islam.museum documented, from the first prompt to
Claude Fable 5.2 through the whole build, the deployment and the live site.

## 1. What we capture

There are four layers. Together they let us cut a film and also prove what happened.

| Layer | What | Tool | Where on the LaCie |
| --- | --- | --- | --- |
| A. Screen video | The full desktop for the whole run: the Claude app, the terminal, the browser preview, the deploy, the live site | OBS Studio (main recorder) | `making-of/video/obs/` |
| B. Backup video | A low-rate copy of the same screen, in case OBS fails or is stopped | `ffmpeg` with `avfoundation` | `making-of/video/backup/` |
| C. Time-lapse | One screenshot every 10 seconds, for a fast-forward cut of hours of work | `ffmpeg` (one frame every 10 s) | `making-of/timelapse/` |
| D. Record of the work | Fable's full session transcript, the git history, the build and deploy logs, and a timestamped run log | Claude Code session files, `git log`, a log script | `making-of/records/` |

**Screen only, no sound (founder, 23 December 2026).** Nothing is spoken or recorded during the run: no microphone,
no system audio, no webcam. The story on screen is told by Fable's own updates in the Claude app, the live progress
board (section 3c), the build journal and the timestamped run log. A voice-over is added afterwards (section 4a).

## 2. Setup before the first prompt (about 30 minutes)

1. **Install OBS Studio** (free, open source, from obsproject.com). It needs Screen Recording permission in System
   Settings; the founder grants it, not an agent. No microphone permission is needed: in OBS, remove or mute every
   audio source (Desktop Audio and Mic/Aux), so the files carry no sound at all.
2. **OBS settings for the M4 Max:**
   - Canvas 3456×2234 (the built-in Retina display), output scaled to 2560×1654, or to 1920×1240 to keep files small.
   - 30 fps. Code and text do not need 60.
   - Encoder: Apple VT H.265 hardware encoder. Quality: constant quality around 60. Container: **fragmented MP4**
     (or MKV), so a crash never loses the file.
   - Recording path: `/Volumes/LaCie/egypt-museum-raw/making-of/video/obs/`.
   - Automatic file split every 60 minutes (Output → Recording → Automatic File Splitting), so every file stays
     manageable and one hour corrupted never loses the rest.
   - Expect 2–4 GB an hour. The LaCie had 4.4 TB free on 23 December 2026, so a run of several days fits easily.
3. **Scenes:**
   - "Full desktop" (main).
   - "Prompt close-up": a crop of the Claude app's message box, for the moment the first prompt is sent.
   - "Site": a browser window, for the preview and the live site.
4. **Backup and time-lapse recorders:** start these with one script, `making-of/start-backup.sh`, written when the
   date is fixed. It uses `ffmpeg -f avfoundation`, with the screen as video input and no audio input (`-i "<screen>:none"`), at 5 fps for the backup and one frame every 10 s for the
   time-lapse. The terminal that runs `ffmpeg` needs Screen Recording permission too.
5. **Clean the screen:**
   - Hide the desktop icons and set notifications to Do Not Disturb.
   - Close personal tabs, mail and messages.
   - Use a plain wallpaper.
   - Check that no password manager, `.env` file, token or personal account is visible. The recording is meant to
     be published.
6. **Clock:** show the menu-bar clock with seconds, so every frame carries the time.
7. **Heat and power:**
   - Mains power, the cooling pad on.
   - Pause the OCR queue and the other harvests during the recording, so the Mac stays cool and the video smooth.
   - `caffeinate -dims` for the length of the run.

## 3. The run itself

- **T−5 min:** start OBS, then the backup and time-lapse recorders, then `making-of/log.sh start`. That script writes
  a line to `making-of/records/run-log.md` with the UTC time, the machine, the Fable 5.2 model id, the git commit of
  this repository and the free disk space.
- **T0:** switch to the "Prompt close-up" scene and paste the kickoff prompt (`docs/kickoff/`). Hold the shot for a
  few seconds so the prompt can be read, then send it and switch back to "Full desktop".
- **During the build:**
  - Leave the recorders running.
  - When something worth a chapter happens (a plan accepted, the first page, the first map, a failing test fixed,
    the first deploy), run `making-of/log.sh mark "<what happened>"`. It adds a timestamped line that becomes a chapter
    in the edit.
  - Any instruction the founder gives Fable goes on screen, in the app, as it happened.
- **Deploy and live site:**
  - Record the deploy as it happens: who starts it, the workflow page and the logs.
  - Then load the live site on the Mac and on a phone. The phone can be recorded with its own screen recorder and
    copied to `making-of/video/phone/`.
  - Who deploys egypt.islam.museum is the founder's call (see the open questions in the kickoff draft). Under the
    islam.museum rule, no agent deploys islam.museum.
- **End:** run `log.sh stop`, stop the recorders, then copy into `making-of/records/`:
  - Fable's session transcript: the `.jsonl` file under `~/.claude/projects/`, or an export from the app;
  - `git log --stat` of the new museum's repository;
  - the build and deploy logs;
  - `shasum -a 256` of every video file, in `making-of/records/checksums.txt`.

## 3a. Runs that last many hours or days

The build may run for many hours, overnight, or across several days. The recording must survive all of that.

- **Folder per day.** OBS writes to `making-of/video/obs/<YYYY-MM-DD>/`. Its file name format is
  `%CCYY-%MM-%DD_%hh-%mm-%ss`, so every file sorts by time and carries its start in its name. The backup and
  time-lapse recorders use the same per-day folders.
- **Crash-safe files.** Use fragmented MP4 (or MKV, remuxed to MP4 afterwards). Use automatic splitting every 60
  minutes. A crash, a power cut or a full disk costs at most the minutes since the last split, never the run.
- **Watchdog.** `making-of/watchdog.sh` is a small script started with the recorders. Every 60 seconds it checks
  that:
  - OBS is running and its newest file is still growing;
  - the backup `ffmpeg` and the time-lapse `ffmpeg` are both alive;
  - the LaCie is mounted, with more than 200 GB free;
  - the CPU and GPU temperatures are below 95 °C (from `macmon`).

  If a check fails, it restarts the recorder that stopped (the backup and time-lapse recorders; OBS is reopened with
  `--startrecording`), writes a line to `run-log.md`, and sends a macOS notification. If the disk runs low or the
  heat stays high, it also says so out loud with `say`.
- **Disk.** At 2–4 GB an hour for OBS, plus about 0.5 GB an hour for the backup and very little for the time-lapse,
  a full day is about 100 GB. The LaCie had 4.4 TB free on 23 December 2026, which is weeks of footage. Every
  morning, copy the previous day's folder to a second drive and check its checksums.
- **Overnight.** When the founder steps away, switch OBS to a "Night" profile: 1920×1080, 24 fps, a lower bitrate.
  The backup recorder drops to 2 fps. The machine stays awake with `caffeinate -dims`. Display sleep and the screen
  saver are off for the length of the run, and the lid stays open on mains power.
- **Heat.** Pause the OCR and every harvest before the run. Keep the cooling pad on. The watchdog logs the
  temperature every 10 minutes into `records/thermal.csv`, so heat problems can be matched to slow moments in the
  footage.
- **Breaks.**
  - Use `making-of/log.sh pause "<reason>"` and `log.sh resume`. These write timestamped lines; the recorders keep
    running, so nothing is ever lost by forgetting to restart.
  - For a long break (for example overnight with Fable stopped), stop OBS by hand at a split. The next morning,
    `log.sh resume` restarts everything, and the run log keeps the chapter list unbroken across days.
- **macOS updates and restarts.** Turn off automatic updates for the length of the run. If the Mac does restart, the
  watchdog is started from a LaunchAgent at login, so recording resumes, and the gap is written in the run log.
- **The record of the work keeps going too.** Every few hours, `log.sh snapshot` copies Fable's session transcript
  so far and `git log` into `records/`. Even if the app's own files are lost, the record is not.
- **Test first.** Before the real run, record a 2-hour test overnight with the same settings. Then check that every
  hourly file plays, the watchdog restarted a recorder you killed on purpose, and the time-lapse plays smoothly.

## 3b. Unattended: no sleep, no lock, no offline, nobody at the Mac

The founder wants the recording to run with nobody touching the Mac, for as long as Fable works.
`scripts/making-of/unattended.sh` does it.

**Settings read on 23 December 2026, and what stops each one.**

| Risk | Setting found | How it is stopped |
| --- | --- | --- |
| The Mac sleeps | On mains power, `sleep 1` (one minute idle) | `caffeinate -dimsu` held for the whole run, plus `sudo pmset -c sleep 0` |
| The display sleeps | `displaysleep 10` | `caffeinate -d`, plus `sudo pmset -c displaysleep 0` |
| The screen locks | Lock is immediate after the screen saver or display sleep | Neither happens: `caffeinate -u` declares the user active, and the screen saver idle time is set to 0 |
| The screen saver starts | Not set (macOS default) | `defaults -currentHost write com.apple.screensaver idleTime 0`, restored by `stop` |
| Power Nap or standby | `powernap 1`, `standby 1` | `sudo pmset -c powernap 0 standby 0` |
| An update restarts the Mac | Automatic checking on | `sudo softwareupdate --schedule off` for the run |
| The network drops | Wi-Fi (en0) | Ethernet if a cable is available; a watchdog pings every 30 s and, after 90 s offline, turns Wi-Fi off and on once, logging and notifying |
| A notification covers the screen | No Focus set | Focus (Do Not Disturb) on, set by hand |
| Fable stops for a permission prompt | Depends on the app's permission mode | The founder chooses the Claude app's permission mode before the run, so routine steps do not wait for a click |

**Steps.**

1. `sh scripts/making-of/unattended.sh check` is read-only. It reports every item above.
2. The founder runs the `sudo` lines that `check` prints. They need the administrator password, so no agent runs
   them.
3. `sh scripts/making-of/unattended.sh start` holds the Mac awake, stops the screen saver and starts the network
   watchdog. It needs no password, and every action goes into `making-of/records/run-log.md`.
4. Then start the recorders (section 2), open the live progress board (section 3c), and send the kickoff prompt.
5. At the end, `unattended.sh stop` restores the screen saver and allows sleep again. The founder then runs the
   restore `sudo` line printed in the script's header.

The Mac must stay on mains power, with the lid open. A closed lid sleeps it whatever the settings say, unless an
external display, keyboard and power are connected.

## 3c. The live progress board

`docs/making-of/live-board/index.html` is a full-screen page, black and gold, readable on a recording and on a TV.
It shows:
- the current phase, the step under way and why;
- what is next and what has just finished;
- the counts: commits, pull requests merged, pages and records;
- the last CI result;
- the clock and how long the run has lasted.

The page reloads every 10 seconds and reads `making-of/live/status.js`, which Fable rewrites after every step (as
the kickoff prompt asks). Put it in a browser window beside the Claude app, so the recording always shows both what
Fable is doing and why.

## 4. Afterwards: from footage to film

- **Edit:** a long cut (the whole run in time-lapse with chapter titles) and a short cut (3–5 minutes: the prompt, a
  few key moments, the live site).
- **Tools:** the HyperFrames skill in this app (title cards, captions, timelines and charts drawn from the run log),
  or any editor the founder prefers.
- **Every claim in the film is checked against the run log and the git history:** hours, number of pages and records,
  what the AI did and what a human did. This follows the islam.museum rule on truth in public claims.
- **Keep the raw footage** on the LaCie and copy it to a second drive. Only the cut films are published.

## 4a. The voice-over, after the build

Written and produced only after the museum is live, so it describes what really happened.

1. **Script.** Written from the run log, the build journal, Fable's recaps and the git history. Each line is timed
   to a point in the footage (a timestamp in the cut), and every figure in it is checked against those records.
2. **Voice.** Produced with ElevenLabs, with a stock or designed voice from its library. The voice never imitates a
   real person, and it is not cloned from anyone's recording.
3. **Mix.** The voice track is laid over the cut film (long cut and short cut), with captions from the same script,
   so the film also works with the sound off.
4. **Credits.** The film's credits say that the voice is synthetic and generated with ElevenLabs.

## 5. Open points for the founder

- The recording date.
- Where the films are published: the islam.museum film channels, the new museum's About page, or both.
- Whether to install OBS now so a test recording can be made ahead of time. I can prepare the scripts and the
  settings, but installing an app and granting permissions are the founder's to do.
