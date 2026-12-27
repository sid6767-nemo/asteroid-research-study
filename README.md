# Asteroid Detection Lab

Standalone research interface for comparing four asteroid-detection methods:

1. Conventional image sonification
2. Interactive sonified shift-and-stack
3. Visual blinking
4. Automatic shift-and-stack

This repository is intentionally separate from Asteroid Hunter. The current build contains the study shell, method workspaces, and eight deterministic synthetic test fields per method. Each test is a four-frame sequence. Five (tests 1, 2, 4, 7, 8) hold three to seven moving asteroids, getting steadily harder; three (tests 3, 5, 6) hold only realistic-looking false-positive artifacts. All four methods run the identical plan.

Fields are pre-generated PNGs (`tools/generate_fields.py`, see `data/README.md`), so every participant sees pixel-identical frames. Participants mark candidates by clicking, the trial length is adjustable, and "View results" scores marks against hidden ground truth.

**Working:** conventional sonification (the sound follows the frame on screen, and frames open one at a time: a mark on the newest open frame opens the next (from frame 2 on, only a click that lands on the object itself, within 12 px of the previous mark, is taken), earlier frames stay open for corrections, and the fourth mark saves the object and locks back to frame 1, so it cannot be turned into blinking) and the interactive shift-and-stack score (both with real audio; the shift-and-stack one refuses presses below its 0.35 floor, then follows each kept mark through the other frames as Asteroid Hunter does: the app finds the strongest signal near the predicted spot and places the ring there, so confirming is just a click or space per frame; the first click is gated at the exact spot clicked, then snaps to the best stacked score within 4 px), visual blinking with adjustable playback, an adjustable timer, and scoring against hidden ground truth.

**Running a session.** Participants pick a group, enter a name (required, first name is enough; private, researcher only), and say whether they use headphones or speakers, then do the eight tests of a method. Method names are neutral (A = visual blinking, B = interactive shift-and-stack, C = conventional sonification; the slug appears only in the saved data). The clock (two minutes) starts on the first action and can be paused; a pause hides the picture and stops the blinking, the sound, the score, frame changes and marking, so it never buys search time. A "More info for noobs" button on each test opens a plain-language guide to the method and pauses the clock while it is open. Frames change with keys 1-4 or , and . (arrow keys too in Method A, where they are free), and no answers are shown per test. After all eight tests a summary counts up asteroids discovered, asteroids there and false alarms, with a "Detailed review" and a "Download my results" file. Each test can be taken once per participant. Remote participants' data stays in their own browser, so ask them to send the downloaded file back.

**Database.** Each finished test is also sent to a private Vercel Blob store (`asteroid-study-data`), one file per participant and method, overwritten on every send so a retry cannot duplicate anything. A failed send stays queued and retries on the next screen. Participants are told plainly that their ID, group and answers are sent, plus a random browser code and their name.

**Who counts.** The public comparison uses only people who finished every method they can use (low vision skips the visual one, hearing difficulty skips the sound ones). Scores are hidden until then, and the browser warns before closing partway.

**Repeat tries.** If the same browser does a method again with an already-used name, that run is kept but left out of the public comparison (`repeat` column in the export). Different names on one laptop all count. Someone determined can still get around this with fake names or private browsing. The key for the researcher-only endpoint is `RESEARCHER_KEY` in Vercel, with a local copy in the git-ignored `.env.researcher`.

- Everything as one CSV: `/api/export?key=<key>` (or the "Download everyone" button on `#/results`).
- Clear a participant's files, for example your own test runs: `/api/export?key=<key>&delete=participant1`.
- Runs made in researcher mode are never sent.

IDs are a group plus a number (`participant`, `amateur`, `student` or `astronomer`, e.g. `astronomer3`), and the number is **assigned, never typed**. The person picks a group, says what they listen with and ticks vision/hearing if relevant, then presses **Save info**; `/api/claim-id` reserves the next free number for that group by creating `ids/<id>.json` with overwriting forbidden, so two people saving at the same moment always get different numbers. The number is never shown to the participant. On a shared laptop, **Next person** (on the home page, the end screen and the results page) forgets the current person and starts a clean screen; their results stay saved. Researcher-mode runs use `<group>0` and never use up a real number.

**Researcher mode.** Open `#/researcher` (and `#/researcher-off`) to see answers after every test, retake tests, change the time limit, see Method D and reach `#/results` (every row stored on the device, with CSV export). Saved rows hold counts, refused presses, time used, a per-asteroid found/missed string, the audio device, and every mark with its position, frame, score and verdict. Data lives in the browser's localStorage and nothing leaves the device, so export after every session.

**Not yet implemented:** the automatic shift-and-stack method still runs no search. There is no speech guidance in the listening methods, no practice test, and results are shown to the participant after every test. Marks belong to the frame they were made on and are hidden on the others.

## Run locally

```bash
npm run dev
```

Then open <http://localhost:4173>.
