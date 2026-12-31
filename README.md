# Asteroid Detection Lab

Standalone research interface for comparing four asteroid-detection methods:

1. Conventional image sonification
2. Interactive sonified shift-and-stack
3. Visual blinking
4. Automatic shift-and-stack

This repository is intentionally separate from Asteroid Hunter. The current build contains the study shell, method workspaces, and eight deterministic synthetic test fields per method. Each test is a four-frame sequence. Five (tests 1, 2, 4, 7, 8) hold three to seven moving asteroids, getting steadily harder; three (tests 3, 5, 6) hold only realistic-looking false-positive artifacts. All four methods run the identical plan.

Fields are pre-generated PNGs (`tools/generate_fields.py`, see `data/README.md`), so every participant sees pixel-identical frames. Participants mark candidates by clicking, the trial length is adjustable, and "View results" scores marks against hidden ground truth.

**Working:** conventional sonification (the sound follows the frame on screen, and frames open one at a time: a mark on the newest open frame opens the next (from frame 2 on, only a click that lands on the object itself, within 12 px of the previous mark, is taken), earlier frames stay open for corrections, and the fourth mark saves the object and locks back to frame 1, so it cannot be turned into blinking) and the interactive shift-and-stack score (both with real audio; the shift-and-stack one refuses presses below its 0.35 floor, then follows each kept mark through the other frames as Asteroid Hunter does: the app finds the strongest signal near the predicted spot and places the ring there, so confirming is just a click or space per frame; the first click is gated at the exact spot clicked, then snaps to the best stacked score within 4 px), visual blinking with adjustable playback, an adjustable timer, and scoring against hidden ground truth.

**Running a session.** New participants start at `#/` without entering personal information. The three guided methods are visual blinking (A), interactive shift-and-stack (B) and conventional sonification (C). Each has optional practice followed by eight two-minute tests. Help pauses a running test. The accessibility link allows skipping visual or sound methods. Each test can be taken once. Personal scores, detailed review, personal CSV and the read-only study comparison become available after submission. Participants with an existing assigned ID finish their original interface before the next person starts.

**Database.** New runs stay in the browser until the participant chooses **Submit results**. Unsubmitted drafts do not reach the researcher. The last screen asks for a first name and astronomy background. Listening device and accessibility details are optional. The API assigns an ID and stores one private Vercel Blob file per participant and method. Each upload includes the name and browser code. Failed method uploads are queued and retried using the same ID. The public results page uses IDs only. Original sessions retain per-test syncing.

**Who counts.** The public comparison uses only people who finished every method they can use (low vision skips the visual one, hearing difficulty skips the sound ones). Scores are hidden until then, and the browser warns before closing partway.

**Repeat tries.** If the same browser does a method again with an already-used name, that run is kept but left out of the public comparison (`repeat` column in the export). Different names on one laptop all count. Someone determined can still get around this with fake names or private browsing. The key for the researcher-only endpoint is `RESEARCHER_KEY` in Vercel, with a local copy in the git-ignored `.env.researcher`.

- Everything as one CSV: `/api/export?key=<key>` (or the "Download everyone" button on `#/results`).
- Clear a participant's files, for example your own test runs: `/api/export?key=<key>&delete=participant1`.
- Runs made in researcher mode are never sent.

The background choices keep the original group codes (`participant`, `amateur`, `student`, `astronomer`). The server reserves a unique number via `/api/claim-id`. On shared devices, use **Start a new participant** after submission. Researcher test identities use a separate local profile with a reserved zero suffix.

**Researcher mode.** Open `#/researcher` (and `#/researcher-off`) to see answers after every test, retake tests, change the time limit, see Method D and reach `#/results` (every row stored on the device, with CSV export). Saved rows hold counts, refused presses, time used, a per-asteroid found/missed string, the audio device, and every mark with its position, frame, score and verdict. Data lives in the browser's localStorage and nothing leaves the device, so export after every session.

**Study differences.** Guided Method B uses a quieter steady cue below the detection threshold and short confirmation sounds. The original researcher workspace retains its original playback. Method D remains a placeholder without an automatic search. There is no speech guidance.

## Run locally

```bash
npm run dev
```

Then open <http://localhost:4173>. This static server cannot submit results or load the database. Test the API separately with a non-production Blob store and researcher key.
