# Asteroid Detection Lab

Standalone research interface for comparing four asteroid-detection methods:

1. Conventional image sonification
2. Interactive sonified shift-and-stack
3. Visual blinking
4. Automatic shift-and-stack

This repository is intentionally separate from Asteroid Hunter. The current build contains the study shell, method workspaces, and eight deterministic synthetic test fields per method. Each test is a four-frame sequence. Five (tests 1, 2, 4, 7, 8) hold three to seven moving asteroids, getting steadily harder; three (tests 3, 5, 6) hold only realistic-looking false-positive artifacts. All four methods run the identical plan.

Fields are pre-generated PNGs (`tools/generate_fields.py`, see `data/README.md`), so every participant sees pixel-identical frames. Participants mark candidates by clicking, the trial length is adjustable, and "View results" scores marks against hidden ground truth.

**Working:** conventional sonification (the sound follows the frame on screen) and the interactive shift-and-stack score (both with real audio; the shift-and-stack one refuses presses below its 0.35 floor, then confirms each kept mark frame by frame as Asteroid Hunter does), visual blinking with adjustable playback, an adjustable timer, and scoring against hidden ground truth.

**Running a session.** Participants enter an ID (no names) and say whether they use headphones or speakers, then do the eight tests of a method. Method names are neutral (A = visual blinking, B = interactive shift-and-stack, C = conventional sonification; the slug appears only in the saved data). The clock (two minutes) starts on the first action, frames change with keys 1-4 or , and . (arrow keys too in Method A, where they are free), and no answers are shown per test. After all eight tests a summary counts up asteroids discovered, asteroids there and false alarms, with a "Detailed review" and a "Download my results" file. Each test can be taken once per participant. Remote participants' data stays in their own browser, so ask them to send the downloaded file back.

**Researcher mode.** Open `#/researcher` (and `#/researcher-off`) to see answers after every test, retake tests, change the time limit, see Method D and reach `#/results` (every row stored on the device, with CSV export). Saved rows hold counts, refused presses, time used, a per-asteroid found/missed string, the audio device, and every mark with its position, frame, score and verdict. Data lives in the browser's localStorage and nothing leaves the device, so export after every session.

**Not yet implemented:** the automatic shift-and-stack method still runs no search. There is no speech guidance in the listening methods, no practice test, and results are shown to the participant after every test. Marks belong to the frame they were made on and are hidden on the others.

## Run locally

```bash
npm run dev
```

Then open <http://localhost:4173>.
