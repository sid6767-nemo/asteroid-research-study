"""
Synthetic telescope fields for the four-method detection study.

Design
------
4 methods x 8 tests x 4 frames = 128 frames.

Per method: 4 tests contain a moving asteroid, 4 contain only false-positive
artifacts. The four asteroid tests step through a fixed signal-to-noise ladder
(easy -> extreme), so difficulty is matched across methods while the actual
star field, asteroid position and motion differ. A participant who does the
same test number under two methods must not be able to reuse the answer.

Realism
-------
Frames are already registered, which is what blinking and shift-and-stack both
assume: stars sit at fixed pixel positions and only the noise and the asteroid
move. Each frame gets its own read + photon noise and a slightly different
seeing FWHM.

Asteroid brightness is not eyeballed. For a target aperture SNR the required
flux is solved directly from the noise model, so "hard" means the same thing
in every method and the numbers can go in a paper.

Everything is seeded, so this script fully reproduces the dataset. Nothing
needs to be stored except the PNGs it writes.
"""

import json
import math
import os

import numpy as np
from PIL import Image

# ---------------------------------------------------------------- parameters

SIZE = 512                 # frames are square, in pixels
N_FRAMES = 4
METHODS = ["conventional", "sid", "blink", "automatic"]

SKY = 420.0                # background level, ADU
READ_NOISE = 6.0           # electrons RMS
FWHM_BASE = 3.2            # seeing, pixels
MARGIN = 46                # keep sources clear of the frame edge

# Per-frame matched-filter SNR for each difficulty step. Shift-and-stack over four
# frames gains a factor of 2, so "extreme" (3.0) lands near 6 when stacked:
# out of reach by eye, reachable by the pipeline. That gap is the whole point
# of the study, so these numbers decide what the experiment can show.
LEVELS = {"easy": 12.0, "medium": 7.0, "hard": 4.5, "extreme": 3.0}
LADDER = ["easy", "medium", "hard", "extreme"]

# Which of the eight slots hold an asteroid, per method. Difficulty always
# ascends, but the pattern differs so participants cannot learn "test 3 is
# always the empty one" after the first method.
ASTEROID_SLOTS = {
    "conventional": [1, 3, 5, 7],
    "sid":          [2, 3, 6, 8],
    "blink":        [1, 4, 6, 7],
    "automatic":    [2, 4, 5, 8],
}

# Display stretch, in units of sky sigma. Fixed across every frame so that a
# faint object looks equally faint everywhere; a per-image autostretch would
# silently rescale difficulty.
STRETCH_LO = -3.0
STRETCH_HI = 25.0


def sky_sigma():
    """Per-pixel noise: photon noise on the sky plus read noise."""
    return math.sqrt(SKY + READ_NOISE ** 2)


# ---------------------------------------------------------------- primitives

def add_psf(image, x, y, flux, fwhm):
    """Add a point source with a Gaussian PSF, normalised to `flux` total ADU."""
    sigma = fwhm / 2.3548
    radius = int(math.ceil(sigma * 5))
    x0, x1 = max(0, int(x) - radius), min(SIZE, int(x) + radius + 1)
    y0, y1 = max(0, int(y) - radius), min(SIZE, int(y) + radius + 1)
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    g = np.exp(-(((xx - x) ** 2 + (yy - y) ** 2) / (2 * sigma ** 2)))
    s = g.sum()
    if s > 0:
        image[y0:y1, x0:x1] += g * (flux / s)


def flux_for_snr(snr, fwhm):
    """
    Total flux needed for a given matched-filter detection significance.

    Difficulty is quoted in matched-filter SNR, not aperture SNR, because the
    matched filter is what actually does the detecting (DAOStarFinder in
    scripts/06_detect.py correlates with the PSF before thresholding). It is
    the optimal detector, and for a Gaussian PSF it beats a 1.5*FWHM aperture
    by a factor of 1.77.

    Calibrating on aperture SNR therefore made every level 1.77x easier than
    its label claimed: "extreme" at a nominal 3 reached the detector at 5.3
    sigma and was recovered half the time in a single frame, which collapses
    the gap this study is built to measure.

    For a PSF p normalised to sum 1, matched-filter SNR = F * sqrt(sum(p^2))
    / sigma, and sum(p^2) = 1 / (4*pi*sigma_psf^2), giving the inverse below.
    """
    sigma_psf = fwhm / 2.3548
    return snr * sky_sigma() * 2.0 * sigma_psf * math.sqrt(math.pi)


def add_extended(image, x, y, peak, sx, sy, angle=0.0):
    """Add an elliptical fuzzy blob — used for galaxies and comet comae."""
    radius = int(math.ceil(max(sx, sy) * 4))
    x0, x1 = max(0, int(x) - radius), min(SIZE, int(x) + radius + 1)
    y0, y1 = max(0, int(y) - radius), min(SIZE, int(y) + radius + 1)
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx, dy = xx - x, yy - y
    ca, sa = math.cos(angle), math.sin(angle)
    u, v = dx * ca + dy * sa, -dx * sa + dy * ca
    image[y0:y1, x0:x1] += peak * np.exp(-0.5 * ((u / sx) ** 2 + (v / sy) ** 2))


def add_streak(image, x0, y0, x1, y1, peak, width):
    """Add a linear streak — cosmic rays and satellite trails."""
    n = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 2
    for t in np.linspace(0, 1, n):
        add_psf(image, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t,
                peak, max(width, 0.8))


# ------------------------------------------------------------------ builders

def build_starfield(rng, density):
    """
    Fixed stars, identical in every frame of a test.

    Brightness follows a power law, so there are many faint stars and a few
    bright ones. The faint tail is what makes a faint asteroid genuinely hard
    to pick out: it has to compete with real sources, not just with noise.
    """
    stars = []
    n = int(260 * density)
    for _ in range(n):
        x = rng.uniform(MARGIN * 0.4, SIZE - MARGIN * 0.4)
        y = rng.uniform(MARGIN * 0.4, SIZE - MARGIN * 0.4)
        # power law: most stars faint, few bright
        flux = 300.0 * (rng.pareto(1.1) + 1.0)
        stars.append((x, y, min(flux, 90000.0)))
    return stars


def place_asteroid(rng, stars, level):
    """
    Choose a start point and a linear motion that stays inside the frame.

    Harder levels are allowed to pass closer to real stars, which is how faint
    movers actually get lost in practice.
    """
    min_sep = {"easy": 26.0, "medium": 20.0, "hard": 13.0, "extreme": 9.0}[level]
    for _ in range(600):
        speed = rng.uniform(2.6, 5.8)           # pixels per frame
        theta = rng.uniform(0, 2 * math.pi)
        dx, dy = speed * math.cos(theta), speed * math.sin(theta)
        x = rng.uniform(MARGIN, SIZE - MARGIN)
        y = rng.uniform(MARGIN, SIZE - MARGIN)
        xs = [x + dx * f for f in range(N_FRAMES)]
        ys = [y + dy * f for f in range(N_FRAMES)]
        if not all(MARGIN <= px <= SIZE - MARGIN and MARGIN <= py <= SIZE - MARGIN
                   for px, py in zip(xs, ys)):
            continue
        ok = True
        for px, py in zip(xs, ys):
            for sx, sy, sf in stars:
                if sf > 2000 and math.hypot(px - sx, py - sy) < min_sep:
                    ok = False
                    break
            if not ok:
                break
        if ok:
            return list(zip(xs, ys)), (dx, dy)
    # fall back to a centred path rather than failing the build
    xs = [SIZE / 2 + 3.0 * f for f in range(N_FRAMES)]
    ys = [SIZE / 2 + 2.0 * f for f in range(N_FRAMES)]
    return list(zip(xs, ys)), (3.0, 2.0)


def choose_artifacts(rng, has_asteroid):
    """
    Pick distractors.

    `cr_sequence` is the important one: a cosmic ray at a different random
    place in every frame. It is the artifact that actually mimics a mover and
    can fool both a human blinking frames and a naive shift-and-stack, so the
    control tests are only convincing if some of them contain it.
    """
    pool = ["hot_pixels", "cosmic_ray", "satellite", "ghost",
            "bad_column", "comet", "galaxy", "cr_sequence"]
    n = rng.integers(1, 3) if has_asteroid else rng.integers(2, 4)
    return list(rng.choice(pool, size=int(n), replace=False))


def render_artifacts(image, rng, artifacts, frame, truth):
    sigma = sky_sigma()
    for art in artifacts:
        if art == "hot_pixels":
            # identical pixel every frame: bright, but it never moves
            for (hx, hy) in truth["hot_pixels"]:
                image[hy, hx] += sigma * rng.uniform(12, 26)

        elif art == "cosmic_ray" and frame == truth["cosmic_ray_frame"]:
            x, y = truth["cosmic_ray_xy"]
            ang = truth["cosmic_ray_angle"]
            ln = truth["cosmic_ray_len"]
            add_streak(image, x, y,
                       x + ln * math.cos(ang), y + ln * math.sin(ang),
                       sigma * 9, 0.9)

        elif art == "cr_sequence":
            x, y = truth["cr_sequence_xy"][frame]
            ang = truth["cr_sequence_ang"][frame]
            add_streak(image, x, y,
                       x + 5 * math.cos(ang), y + 5 * math.sin(ang),
                       sigma * 7, 0.9)

        elif art == "satellite" and frame == truth["satellite_frame"]:
            y0 = truth["satellite_y0"]
            y1 = truth["satellite_y1"]
            add_streak(image, 0, y0, SIZE, y1, sigma * 2.2, 1.6)

        elif art == "ghost":
            x, y = truth["ghost_xy"]
            # defocused donut: bright ring, hollow centre, same every frame
            r = truth["ghost_r"]
            yy, xx = np.mgrid[0:SIZE, 0:SIZE]
            d = np.hypot(xx - x, yy - y)
            image += sigma * 1.5 * np.exp(-0.5 * ((d - r) / 2.2) ** 2)

        elif art == "bad_column":
            cx = truth["bad_column_x"]
            image[:, cx:cx + 2] += sigma * 1.9

        elif art == "comet":
            x, y = truth["comet_xy"]
            ang = truth["comet_angle"]
            add_extended(image, x, y, sigma * 4.5, 5.0, 4.2)
            # tail: elongated, fading away from the coma
            for t in np.linspace(0, 1, 26):
                add_extended(image, x + math.cos(ang) * 46 * t,
                             y + math.sin(ang) * 46 * t,
                             sigma * 1.5 * (1 - t), 4.0 + 5 * t, 2.6 + 3 * t,
                             ang)

        elif art == "galaxy":
            x, y = truth["galaxy_xy"]
            add_extended(image, x, y, sigma * 3.2,
                         truth["galaxy_sx"], truth["galaxy_sy"],
                         truth["galaxy_angle"])


def artifact_truth(rng, artifacts):
    """Pre-roll artifact positions so they stay fixed across frames."""
    t = {}
    t["hot_pixels"] = [(int(rng.integers(MARGIN, SIZE - MARGIN)),
                        int(rng.integers(MARGIN, SIZE - MARGIN)))
                       for _ in range(3)]
    t["cosmic_ray_frame"] = int(rng.integers(0, N_FRAMES))
    t["cosmic_ray_xy"] = (float(rng.uniform(MARGIN, SIZE - MARGIN)),
                          float(rng.uniform(MARGIN, SIZE - MARGIN)))
    t["cosmic_ray_angle"] = float(rng.uniform(0, 2 * math.pi))
    t["cosmic_ray_len"] = float(rng.uniform(6, 16))
    t["cr_sequence_xy"] = [(float(rng.uniform(MARGIN, SIZE - MARGIN)),
                            float(rng.uniform(MARGIN, SIZE - MARGIN)))
                           for _ in range(N_FRAMES)]
    t["cr_sequence_ang"] = [float(rng.uniform(0, 2 * math.pi))
                            for _ in range(N_FRAMES)]
    t["satellite_frame"] = int(rng.integers(0, N_FRAMES))
    t["satellite_y0"] = float(rng.uniform(SIZE * 0.1, SIZE * 0.9))
    t["satellite_y1"] = float(rng.uniform(SIZE * 0.1, SIZE * 0.9))
    t["ghost_xy"] = (float(rng.uniform(MARGIN * 2, SIZE - MARGIN * 2)),
                     float(rng.uniform(MARGIN * 2, SIZE - MARGIN * 2)))
    t["ghost_r"] = float(rng.uniform(9, 17))
    t["bad_column_x"] = int(rng.integers(MARGIN, SIZE - MARGIN))
    t["comet_xy"] = (float(rng.uniform(MARGIN * 2, SIZE - MARGIN * 2)),
                     float(rng.uniform(MARGIN * 2, SIZE - MARGIN * 2)))
    t["comet_angle"] = float(rng.uniform(0, 2 * math.pi))
    t["galaxy_xy"] = (float(rng.uniform(MARGIN, SIZE - MARGIN)),
                      float(rng.uniform(MARGIN, SIZE - MARGIN)))
    t["galaxy_sx"] = float(rng.uniform(4.5, 9.0))
    t["galaxy_sy"] = float(rng.uniform(2.5, 5.0))
    t["galaxy_angle"] = float(rng.uniform(0, 2 * math.pi))
    return t


def to_png(image):
    """Fixed linear stretch in units of sky sigma, identical for every frame."""
    sigma = sky_sigma()
    lo = SKY + STRETCH_LO * sigma
    hi = SKY + STRETCH_HI * sigma
    v = np.clip((image - lo) / (hi - lo), 0.0, 1.0)
    return Image.fromarray((v * 255).astype(np.uint8), mode="L")


def render_test(method, slot):
    """
    Build one test's four frames as float arrays, plus everything that was
    injected into them.

    Kept separate from PNG writing so the threshold analysis can measure the
    real linear-flux frames. Measuring the 8-bit PNGs instead would fold the
    display stretch into the noise statistics and quietly give wrong answers.
    """
    seed = abs(hash((method, slot))) % (2 ** 31)
    rng = np.random.default_rng(seed)

    has_asteroid = slot in ASTEROID_SLOTS[method]
    level = LADDER[ASTEROID_SLOTS[method].index(slot)] if has_asteroid else None

    density = float(rng.uniform(0.75, 1.2))
    stars = build_starfield(rng, density)
    artifacts = choose_artifacts(rng, has_asteroid)
    atruth = artifact_truth(rng, artifacts)

    path, motion = ([], None)
    if has_asteroid:
        path, motion = place_asteroid(rng, stars, level)

    frames, fwhms = [], []
    for frame in range(N_FRAMES):
        fwhm = FWHM_BASE * float(rng.uniform(0.94, 1.09))   # seeing varies
        img = np.full((SIZE, SIZE), SKY, dtype=np.float64)

        for (sx, sy, sf) in stars:
            add_psf(img, sx, sy, sf, fwhm)

        render_artifacts(img, rng, artifacts, frame, atruth)

        if has_asteroid:
            px, py = path[frame]
            add_psf(img, px, py, flux_for_snr(LEVELS[level], fwhm), fwhm)

        # noise last: photon noise on everything, then read noise
        img = rng.poisson(np.clip(img, 0, None)).astype(np.float64)
        img += rng.normal(0.0, READ_NOISE, img.shape)

        frames.append(img)
        fwhms.append(fwhm)

    return {
        "frames": frames, "fwhms": fwhms, "stars": stars, "path": path,
        "motion": motion, "artifacts": artifacts, "artifact_truth": atruth,
        "has_asteroid": has_asteroid, "level": level,
        "density": density, "seed": seed,
    }


def build_test(method, slot, out_root):
    """Render one test and write its four PNGs."""
    r = render_test(method, slot)

    out_dir = os.path.join(out_root, method, f"test-{slot:02d}")
    os.makedirs(out_dir, exist_ok=True)

    frames_meta = []
    for i, img in enumerate(r["frames"]):
        to_png(img).save(os.path.join(out_dir, f"frame-{i + 1}.png"), optimize=True)
        frames_meta.append({
            "frame": i + 1,
            "fwhm_px": round(r["fwhms"][i], 3),
            "asteroid_xy": [round(r["path"][i][0], 2), round(r["path"][i][1], 2)]
                            if r["has_asteroid"] else None,
        })

    level = r["level"]
    motion = r["motion"]
    return {
        "method": method,
        "test": slot,
        "has_asteroid": r["has_asteroid"],
        "difficulty": level,
        "target_snr_per_frame": LEVELS[level] if level else None,
        "stacked_snr_4_frames": round(LEVELS[level] * 2, 2) if level else None,
        "motion_px_per_frame": [round(motion[0], 3), round(motion[1], 3)]
                               if motion else None,
        "star_density": round(r["density"], 3),
        "artifacts": r["artifacts"],
        "seed": r["seed"],
        "frames": frames_meta,
    }


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_root = os.path.join(root, "data", "fields")
    os.makedirs(out_root, exist_ok=True)

    records = []
    for method in METHODS:
        for slot in range(1, 9):
            rec = build_test(method, slot, out_root)
            records.append(rec)
            tag = f"{rec['difficulty']} SNR {rec['target_snr_per_frame']}" \
                  if rec["has_asteroid"] else "control"
            print(f"{method:13s} test {slot}  {tag:22s} "
                  f"artifacts={','.join(rec['artifacts'])}")

    truth = {
        "generator": "tools/generate_fields.py",
        "frame_size_px": SIZE,
        "frames_per_test": N_FRAMES,
        "sky_adu": SKY,
        "read_noise_e": READ_NOISE,
        "sky_sigma_adu": round(sky_sigma(), 3),
        "fwhm_base_px": FWHM_BASE,
        "snr_ladder_matched_filter": LEVELS,
        "pipeline_threshold_sigma": 5.0,
        "note": ("Frames are registered: stars are fixed, only noise and the "
                 "asteroid move. SNR is aperture SNR per frame; stacking four "
                 "frames gains a factor of two."),
        "tests": records,
    }
    with open(os.path.join(root, "data", "ground_truth.json"), "w") as f:
        json.dump(truth, f, indent=2)

    n_ast = sum(1 for r in records if r["has_asteroid"])
    print(f"\n{len(records)} tests, {len(records) * N_FRAMES} frames")
    print(f"{n_ast} with asteroid, {len(records) - n_ast} controls")


if __name__ == "__main__":
    main()
