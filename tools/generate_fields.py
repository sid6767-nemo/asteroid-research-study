"""
Synthetic telescope fields for the four-method detection study.

Design
------
4 methods x 8 tests x 4 frames = 128 frames.

Per method: 5 tests contain several moving asteroids (3-8 each) and 3 contain
only false-positive artifacts. All four methods run the identical TEST_PLAN, so
a test number means the same conditions everywhere, while the star field,
positions and motions are drawn fresh per method. A participant who does the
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

import hashlib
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

# The test plan. Every method runs this identical plan, so a given test number
# means the same conditions in all four: the same count of asteroids and the
# same set of brightnesses. Only the star field, positions and motions are
# drawn fresh per method, so nobody can carry an answer from one method to
# the next.
#
#   n      asteroids in the field (3-8)
#   snr    MEAN per-frame matched-filter significance of the ordinary ones
#   fixed  optional (snr, tier) asteroids added to the ordinary ones, counted
#          within n, with exact strengths
#
# Tests 3, 5 and 6 are controls: artifacts only, no asteroid. Among the
# asteroid tests, difficulty ascends 1 -> 8. The ordinary asteroids are all
# "decently easy": the faintest asteroid ever validated on real data with
# Sid's score (2015 RM287, score 2.43) sits near 12 sigma per frame, and every
# ordinary asteroid here is at or above ~7, clearing the 0.35 floor with
# margin. Test 8 additionally plants two that do not (see below).
TEST_PLAN = {
    1: {"n": 6, "snr": 25.0},
    2: {"n": 4, "snr": 17.0},
    3: None,
    4: {"n": 7, "snr": 13.0},
    5: None,
    6: None,
    7: {"n": 3, "snr": 10.0},
    # Test 8 is the deliberate stress test: three ordinary asteroids plus two
    # that sit at the edge of what the score can separate from noise. One is
    # borderline (~5 sigma: scores ~0.44, clears the 0.35 floor 4 times in 5)
    # and one is below the noise (~3 sigma: scores ~0.2, inside the top tail of
    # empty sky, so the gate should refuse it). Fixed values, not drawn, so
    # every method faces exactly the same two.
    8: {"n": 5, "snr": 8.0,
        "fixed": [(5.0, "borderline"), (3.0, "below_noise")]},
}
# Brightness spread within one field: each asteroid is 0.85-1.15x the mean,
# rescaled so the field's mean is exactly the planned value.
SNR_SPREAD = (0.85, 1.15)
MIN_ASTEROID_SEP = 45.0     # px between two asteroids, at every frame
STAR_CLEARANCE = 18.0       # px kept clear of bright stars

# Display stretch, in units of sky sigma. Fixed across every frame so that a
# faint object looks equally faint everywhere; a per-image autostretch would
# silently rescale difficulty.
STRETCH_LO = -3.0
STRETCH_HI = 25.0


def sky_sigma():
    """Per-pixel noise: photon noise on the sky plus read noise."""
    return math.sqrt(SKY + READ_NOISE ** 2)


# ---------------------------------------------------------------- primitives

def stable_seed(*parts):
    """
    Same value in every process and on every machine.

    Python's built-in hash() of a str is randomised per run, so seeding from
    it makes a "reproducible" generator produce different fields each time.
    """
    h = hashlib.sha256("|".join(map(str, parts)).encode()).digest()
    return int.from_bytes(h[:4], "big")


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


def place_asteroids(rng, stars, speeds):
    """
    Choose n linear tracks that stay inside the frame.

    Each track keeps clear of bright stars and of every other asteroid at all
    four frames, so a participant's mark can only ever mean one object.
    """
    bright = [(sx, sy) for sx, sy, sf in stars if sf > 2000]
    tracks = []
    for speed in speeds:
        placed = False
        for _try in range(2000):
            theta = rng.uniform(0, 2 * math.pi)
            dx, dy = speed * math.cos(theta), speed * math.sin(theta)
            x = rng.uniform(MARGIN, SIZE - MARGIN)
            y = rng.uniform(MARGIN, SIZE - MARGIN)
            path = [(x + dx * f, y + dy * f) for f in range(N_FRAMES)]
            if not all(MARGIN <= px <= SIZE - MARGIN and MARGIN <= py <= SIZE - MARGIN
                       for px, py in path):
                continue
            if any(math.hypot(px - sx, py - sy) < STAR_CLEARANCE
                   for px, py in path for sx, sy in bright):
                continue
            if any(math.hypot(px - qx, py - qy) < MIN_ASTEROID_SEP
                   for other in tracks for (px, py), (qx, qy) in zip(path, other["path"])):
                continue
            tracks.append({"path": path, "motion": (dx, dy)})
            placed = True
            break
        if not placed:
            raise RuntimeError("could not place asteroid without overlap")
    return tracks


def planned_speeds(slot, n):
    """
    How fast each asteroid moves, in px/frame, identical in every method.

    Speed decides how far an asteroid jumps between frames, and bigger jumps are
    easier to see by blinking. Drawing it per method made Method A's asteroids
    move ~12% faster than Method C's by chance, which tilted the comparison.
    Only the direction is still drawn per method.
    """
    r = np.random.default_rng(stable_seed("speed", slot))
    return [float(v) for v in r.uniform(2.6, 5.8, size=n)]


def shared_rng(kind, slot):
    """A generator seeded by the test number alone, for things every method must share."""
    return np.random.default_rng(stable_seed(kind, slot))


def planned_snrs(slot, n, mean_snr):
    """
    The brightnesses for a test, identical in every method.

    Seeded from the test number only (not the method), then rescaled so the
    mean is exactly the plan. That is what lets all four methods honestly be
    called "tested under the same conditions".
    """
    r = np.random.default_rng(stable_seed("brightness", slot))
    m = r.uniform(SNR_SPREAD[0], SNR_SPREAD[1], size=n)
    m = m / m.mean()
    return [float(mean_snr * v) for v in m]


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

    Kept separate from PNG writing so analysis can measure the real
    linear-flux frames. Measuring the 8-bit PNGs instead would fold the
    display stretch into the noise statistics.
    """
    seed = stable_seed("field", method, slot)
    rng = np.random.default_rng(seed)

    plan = TEST_PLAN[slot]
    has_asteroid = plan is not None

    # same crowding and the same kinds of artifact in every method; star and
    # artifact positions are still drawn per method
    density = float(shared_rng("density", slot).uniform(0.75, 1.2))
    stars = build_starfield(rng, density)
    artifacts = choose_artifacts(shared_rng("artifacts", slot), has_asteroid)
    atruth = artifact_truth(rng, artifacts)

    asteroids = []
    if has_asteroid:
        fixed = plan.get("fixed", [])
        snrs = [(v, "regular") for v in
                planned_snrs(slot, plan["n"] - len(fixed), plan["snr"])] + list(fixed)
        for i, tr in enumerate(place_asteroids(rng, stars, planned_speeds(slot, plan["n"]))):
            asteroids.append({"id": i + 1, "snr": snrs[i][0], "tier": snrs[i][1],
                              "path": tr["path"], "motion": tr["motion"]})

    frames, fwhms = [], []
    for frame in range(N_FRAMES):
        fwhm = FWHM_BASE * float(rng.uniform(0.94, 1.09))   # seeing varies
        img = np.full((SIZE, SIZE), SKY, dtype=np.float64)

        for (sx, sy, sf) in stars:
            add_psf(img, sx, sy, sf, fwhm)

        render_artifacts(img, rng, artifacts, frame, atruth)

        for a in asteroids:
            px, py = a["path"][frame]
            add_psf(img, px, py, flux_for_snr(a["snr"], fwhm), fwhm)

        # noise last: photon noise on everything, then read noise
        img = rng.poisson(np.clip(img, 0, None)).astype(np.float64)
        img += rng.normal(0.0, READ_NOISE, img.shape)

        frames.append(img)
        fwhms.append(fwhm)

    return {
        "frames": frames, "fwhms": fwhms, "stars": stars,
        "asteroids": asteroids, "artifacts": artifacts,
        "artifact_truth": atruth, "has_asteroid": has_asteroid,
        "plan": plan, "density": density, "seed": seed,
    }


# Where each artifact actually is. Saved to ground_truth.json so the data can
# be audited (and a loud false spot traced to its cause) without re-deriving it.
ART_KEYS = {
    "hot_pixels": ["hot_pixels"],
    "cosmic_ray": ["cosmic_ray_frame", "cosmic_ray_xy", "cosmic_ray_angle", "cosmic_ray_len"],
    "cr_sequence": ["cr_sequence_xy", "cr_sequence_ang"],
    "satellite": ["satellite_frame", "satellite_y0", "satellite_y1"],
    "ghost": ["ghost_xy", "ghost_r"],
    "bad_column": ["bad_column_x"],
    "comet": ["comet_xy", "comet_angle"],
    "galaxy": ["galaxy_xy", "galaxy_sx", "galaxy_sy", "galaxy_angle"],
}


def artifact_detail(artifacts, atruth):
    def clean(v):
        if isinstance(v, (list, tuple)):
            return [clean(x) for x in v]
        return round(float(v), 2) if isinstance(v, float) else v
    return {a: {k: clean(atruth[k]) for k in ART_KEYS[a]} for a in artifacts}


def build_test(method, slot, out_root):
    """Render one test and write its four PNGs."""
    r = render_test(method, slot)

    out_dir = os.path.join(out_root, method, f"test-{slot:02d}")
    os.makedirs(out_dir, exist_ok=True)

    for i, img in enumerate(r["frames"]):
        to_png(img).save(os.path.join(out_dir, f"frame-{i + 1}.png"), optimize=True)

    asteroids = [{
        "id": a["id"],
        "tier": a["tier"],
        "snr_per_frame": round(a["snr"], 2),
        "snr_stacked_4_frames": round(a["snr"] * 2, 2),
        "motion_px_per_frame": [round(a["motion"][0], 3), round(a["motion"][1], 3)],
        "path": [[round(px, 2), round(py, 2)] for px, py in a["path"]],
    } for a in r["asteroids"]]

    return {
        "method": method,
        "test": slot,
        "has_asteroid": r["has_asteroid"],
        "n_asteroids": len(asteroids),
        "mean_snr_per_frame": r["plan"]["snr"] if r["plan"] else None,   # ordinary asteroids only
        "asteroids": asteroids,
        "star_density": round(r["density"], 3),
        "artifacts": r["artifacts"],
        "artifact_detail": artifact_detail(r["artifacts"], r["artifact_truth"]),
        "seed": r["seed"],
        "fwhm_px": [round(f, 3) for f in r["fwhms"]],
    }


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_root = os.path.join(root, "data", "fields")
    os.makedirs(out_root, exist_ok=True)

    records = []
    for method in METHODS:
        for slot in sorted(TEST_PLAN):
            rec = build_test(method, slot, out_root)
            records.append(rec)
            tag = (f"{rec['n_asteroids']} asteroids, mean {rec['mean_snr_per_frame']:g} sigma"
                   if rec["has_asteroid"] else "control")
            print(f"{method:13s} test {slot}  {tag:30s} "
                  f"artifacts={','.join(rec['artifacts'])}")

    truth = {
        "generator": "tools/generate_fields.py",
        "frame_size_px": SIZE,
        "frames_per_test": N_FRAMES,
        "sky_adu": SKY,
        "read_noise_e": READ_NOISE,
        "sky_sigma_adu": round(sky_sigma(), 3),
        "fwhm_base_px": FWHM_BASE,
        "test_plan": {str(k): v for k, v in TEST_PLAN.items()},
        "snr_spread": list(SNR_SPREAD),
        "pipeline_threshold_sigma": 5.0,
        "note": ("Frames are registered: stars are fixed, only noise and the "
                 "asteroids move. SNR is per-frame matched-filter significance; "
                 "stacking four frames gains a factor of two. Every method runs "
                 "the same plan: same asteroid count and brightnesses per test."),
        "tests": records,
    }
    with open(os.path.join(root, "data", "ground_truth.json"), "w") as f:
        json.dump(truth, f, indent=2)

    n_ast = sum(r["n_asteroids"] for r in records)
    print(f"\n{len(records)} tests, {len(records) * N_FRAMES} frames, "
          f"{n_ast} injected asteroids")


if __name__ == "__main__":
    main()
