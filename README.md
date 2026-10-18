# Asteroid Detection Lab

Standalone research interface for comparing four asteroid-detection methods:

1. Conventional image sonification
2. Interactive sonified shift-and-stack
3. Visual blinking
4. Automatic shift-and-stack

This repository is intentionally separate from Asteroid Hunter. The current build contains the study shell, method workspaces, and eight deterministic synthetic test fields per method. Each test is a four-frame sequence. Five (tests 1, 2, 4, 7, 8) hold three to seven moving asteroids, getting steadily harder; three (tests 3, 5, 6) hold only realistic-looking false-positive artifacts. All four methods run the identical plan.

Fields are pre-generated PNGs (`tools/generate_fields.py`, see `data/README.md`), so every participant sees pixel-identical frames. Participants mark candidates by clicking, the trial length is adjustable, and "View results" scores marks against hidden ground truth.

**Not yet implemented:** the four methods currently share one visual workspace. None of the detection pipelines are wired in — there is no sonification, no interactive shift-and-stack score, no blink playback and no automatic search. Those live in the Asteroid Hunter repository (`web/static/hunt.js`, `scripts/06_detect.py`) and still need porting. Result storage is also not connected; scores are shown but not recorded.

## Run locally

```bash
npm run dev
```

Then open <http://localhost:4173>.
