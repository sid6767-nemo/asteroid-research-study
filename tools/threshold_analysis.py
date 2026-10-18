"""
How the detection threshold behaves on this dataset.

Answers two questions with numbers rather than intuition:
  1. How often does pure noise alone produce a detection? (false positives)
  2. Which difficulty levels are recoverable, single-frame vs stacked?

Both are run with a matched filter, which is what DAOStarFinder is doing in
scripts/06_detect.py: correlate with the PSF, then threshold at k*sigma.
"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import generate_fields as G

KS = [3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0]
PIPELINE_K = 5.0          # scripts/06_detect.py: threshold=5.0*std


def matched_filter(img, fwhm):
    """Correlate with a normalised Gaussian PSF via FFT."""
    sigma = fwhm / 2.3548
    r = int(math.ceil(sigma * 4))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    psf = np.exp(-(xx ** 2 + yy ** 2) / (2 * sigma ** 2))
    psf /= psf.sum()
    k = np.zeros_like(img)
    k[:psf.shape[0], :psf.shape[1]] = psf
    k = np.roll(k, (-r, -r), axis=(0, 1))
    return np.real(np.fft.ifft2(np.fft.fft2(img - np.median(img)) * np.fft.fft2(k)))


def robust_sigma(a):
    return 1.4826 * np.median(np.abs(a - np.median(a)))


def local_maxima(a):
    """True where a pixel is >= all 8 neighbours."""
    m = np.ones_like(a, dtype=bool)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            m &= a >= np.roll(np.roll(a, dy, 0), dx, 1)
    m[:2, :] = m[-2:, :] = m[:, :2] = m[:, -2:] = False
    return m


# ------------------------------------------------- 1. noise-only false rate
print("FALSE POSITIVES FROM NOISE ALONE")
print("(sky + read noise, no sources injected at all)\n")

n_res = (G.SIZE / G.FWHM_BASE) ** 2       # independent resolution elements
counts = {k: [] for k in KS}
rng = np.random.default_rng(99)
N_TRIALS = 20
for _ in range(N_TRIALS):
    img = np.full((G.SIZE, G.SIZE), G.SKY)
    img = rng.poisson(img).astype(float) + rng.normal(0, G.READ_NOISE, img.shape)
    f = matched_filter(img, G.FWHM_BASE)
    s = robust_sigma(f)
    peaks = local_maxima(f)
    for k in KS:
        counts[k].append(int(np.sum(peaks & (f > k * s))))

print(f"{'k':>5} {'measured/frame':>16} {'theory/frame':>14}   over all 128 frames")
print("-" * 68)
for k in KS:
    mean = float(np.mean(counts[k]))
    # one-sided Gaussian tail across independent resolution elements
    theory = n_res * 0.5 * math.erfc(k / math.sqrt(2))
    flag = "  <-- pipeline" if k == PIPELINE_K else ""
    print(f"{k:5.1f} {mean:16.2f} {theory:14.2f}   {mean * 128:8.1f}{flag}")


# ------------------------------------------- 2. recovery by difficulty level
print("\n\nASTEROID RECOVERY AT THE PIPELINE'S 5-SIGMA THRESHOLD")
print("(single frame vs ideal 4-frame shift-and-stack)\n")

by_level = {lvl: {"single": [], "stacked": []} for lvl in G.LADDER}

for method in G.METHODS:
    for slot in G.ASTEROID_SLOTS[method]:
        r = G.render_test(method, slot)
        lvl = r["level"]
        frames, fwhms, path = r["frames"], r["fwhms"], r["path"]

        # single frame: is there a >=5 sigma peak on the asteroid?
        for img, fwhm, (ax, ay) in zip(frames, fwhms, path):
            f = matched_filter(img, fwhm)
            s = robust_sigma(f)
            y0, y1 = int(ay) - 2, int(ay) + 3
            x0, x1 = int(ax) - 2, int(ax) + 3
            by_level[lvl]["single"].append(f[y0:y1, x0:x1].max() / s >= PIPELINE_K)

        # stack along the true trajectory: align each frame on the asteroid
        ref = path[0]
        acc = np.zeros_like(frames[0])
        for img, (ax, ay) in zip(frames, path):
            acc += np.roll(np.roll(img, int(round(ref[1] - ay)), 0),
                           int(round(ref[0] - ax)), 1)
        acc /= len(frames)
        f = matched_filter(acc, float(np.mean(fwhms)))
        s = robust_sigma(f)
        y0, y1 = int(ref[1]) - 2, int(ref[1]) + 3
        x0, x1 = int(ref[0]) - 2, int(ref[0]) + 3
        by_level[lvl]["stacked"].append(f[y0:y1, x0:x1].max() / s >= PIPELINE_K)

print(f"{'level':>9} {'SNR/frame':>10} {'single-frame':>14} {'stacked x4':>12}")
print("-" * 50)
for lvl in G.LADDER:
    d = by_level[lvl]
    sing = 100 * np.mean(d["single"])
    stak = 100 * np.mean(d["stacked"])
    print(f"{lvl:>9} {G.LEVELS[lvl]:10.1f} {sing:13.0f}% {stak:11.0f}%")

print("\nSingle-frame is over all 4 frames of all 4 tests at that level "
      "(16 chances); stacked is one chance per test (4).")
