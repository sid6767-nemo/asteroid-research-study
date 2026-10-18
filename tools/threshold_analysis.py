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


# ------------------------------------------- 2. recovery by test number
print("\n\nASTEROID RECOVERY AT THE PIPELINE'S 5-SIGMA THRESHOLD")
print("(per asteroid; single frame vs ideal 4-frame shift-and-stack)\n")

by_test = {}
for method in G.METHODS:
    for slot, plan in G.TEST_PLAN.items():
        if plan is None:
            continue
        r = G.render_test(method, slot)
        frames, fwhms = r["frames"], r["fwhms"]
        for a in r["asteroids"]:
            path = a["path"]
            d = by_test.setdefault(slot, {"single": [], "stacked": [], "snr": []})
            d["snr"].append(a["snr"])

            # single frame: a >=5 sigma matched-filter peak on the asteroid
            for img, fwhm, (ax, ay) in zip(frames, fwhms, path):
                f = matched_filter(img, fwhm)
                s_ = robust_sigma(f)
                d["single"].append(
                    f[int(ay) - 2:int(ay) + 3, int(ax) - 2:int(ax) + 3].max() / s_
                    >= PIPELINE_K)

            # stacked: align the frames on this asteroid's own track
            ref = path[0]
            acc = np.zeros_like(frames[0])
            for img, (ax, ay) in zip(frames, path):
                acc += np.roll(np.roll(img, int(round(ref[1] - ay)), 0),
                               int(round(ref[0] - ax)), 1)
            acc /= len(frames)
            f = matched_filter(acc, float(np.mean(fwhms)))
            s_ = robust_sigma(f)
            d["stacked"].append(
                f[int(ref[1]) - 2:int(ref[1]) + 3, int(ref[0]) - 2:int(ref[0]) + 3].max()
                / s_ >= PIPELINE_K)

print(f"{'test':>5} {'asteroids':>10} {'mean SNR':>9} {'single-frame':>14} {'stacked x4':>12}")
print("-" * 56)
for slot in sorted(by_test):
    d = by_test[slot]
    print(f"{slot:>5} {len(d['snr']):10d} {np.mean(d['snr']):9.1f} "
          f"{100 * np.mean(d['single']):13.0f}% {100 * np.mean(d['stacked']):11.0f}%")
