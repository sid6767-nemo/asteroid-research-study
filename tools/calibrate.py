"""
Calibration curve: how does one asteroid's strength map to the score that
Sid's method gives it?

Writes single-asteroid fields at a ladder of matched-filter significances to
data/previews/calib/ (git-ignored), plus truth.json. They are then scored by
the browser engine in sonify.js, because that is the code the participants
actually hear. Re-implementing the score here would risk measuring a
different thing.
"""
import hashlib, json, math, os, sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import generate_fields as G

SNRS = [2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 12.0, 15.0, 20.0, 30.0]
REALISATIONS = 5


def stable_seed(*parts):
    """Same value in every process. (Python's built-in hash() of a str is
    randomised per run, so it must not be used to seed anything reproducible.)"""
    h = hashlib.sha256("|".join(map(str, parts)).encode()).digest()
    return int.from_bytes(h[:4], "big")


def render(snr, r):
    rng = np.random.default_rng(stable_seed("calib", snr, r))
    stars = G.build_starfield(rng, 1.0)
    speed, theta = rng.uniform(3.0, 5.0), rng.uniform(0, 2 * math.pi)
    dx, dy = speed * math.cos(theta), speed * math.sin(theta)
    for _ in range(200):
        x0 = rng.uniform(G.MARGIN + 20, G.SIZE - G.MARGIN - 20)
        y0 = rng.uniform(G.MARGIN + 20, G.SIZE - G.MARGIN - 20)
        path = [(x0 + dx * f, y0 + dy * f) for f in range(G.N_FRAMES)]
        if all(G.MARGIN <= px <= G.SIZE - G.MARGIN and G.MARGIN <= py <= G.SIZE - G.MARGIN
               for px, py in path) and all(
                   math.hypot(px - sx, py - sy) > 18
                   for px, py in path for sx, sy, sf in stars if sf > 2000):
            break
    frames = []
    for f in range(G.N_FRAMES):
        fwhm = G.FWHM_BASE * float(rng.uniform(0.94, 1.09))
        img = np.full((G.SIZE, G.SIZE), G.SKY)
        for sx, sy, sf in stars:
            G.add_psf(img, sx, sy, sf, fwhm)
        G.add_psf(img, path[f][0], path[f][1], G.flux_for_snr(snr, fwhm), fwhm)
        img = rng.poisson(np.clip(img, 0, None)).astype(float)
        img += rng.normal(0, G.READ_NOISE, img.shape)
        frames.append(img)
    return frames, path


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = os.path.join(root, "data", "previews", "calib")
    truth = []
    for snr in SNRS:
        for r in range(REALISATIONS):
            frames, path = render(snr, r)
            d = os.path.join(out, f"snr-{snr:g}-{r}")
            os.makedirs(d, exist_ok=True)
            for i, img in enumerate(frames):
                G.to_png(img).save(os.path.join(d, f"frame-{i + 1}.png"))
            truth.append({"dir": f"snr-{snr:g}-{r}", "snr": snr, "r": r,
                          "xy": [round(path[0][0], 2), round(path[0][1], 2)]})
    json.dump(truth, open(os.path.join(out, "truth.json"), "w"))
    print(f"{len(truth)} calibration fields -> {out}")


if __name__ == "__main__":
    main()
