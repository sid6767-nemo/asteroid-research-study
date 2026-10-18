"""Check the generated fields: measured SNR vs target, and a visual ramp."""
import math, os, sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import generate_fields as G

def measure_snr(img, x, y, fwhm):
    """Matched-filter significance — the same quantity the generator targets."""
    import threshold_analysis as T
    f = T.matched_filter(img, fwhm)
    s = T.robust_sigma(f)
    return f[int(y)-2:int(y)+3, int(x)-2:int(x)+3].max() / s

print("level     target   measured (10 realisations)")
print("-" * 48)
for level, target in G.LEVELS.items():
    vals = []
    for trial in range(10):
        rng = np.random.default_rng(5000 + trial)
        fwhm = G.FWHM_BASE
        img = np.full((G.SIZE, G.SIZE), G.SKY, dtype=np.float64)
        x = y = G.SIZE / 2
        G.add_psf(img, x, y, G.flux_for_snr(target, fwhm), fwhm)
        img = rng.poisson(np.clip(img, 0, None)).astype(np.float64)
        img += rng.normal(0, G.READ_NOISE, img.shape)
        vals.append(measure_snr(img, x, y, fwhm))
    print(f"{level:9s} {target:6.1f}   {np.mean(vals):6.2f} +/- {np.std(vals):4.2f}")

# visual ramp: 110px crop centred on the asteroid at each difficulty
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import json
truth = json.load(open(os.path.join(root, "data", "ground_truth.json")))
crop = 110
tiles = []
for level in G.LADDER:
    rec = next(r for r in truth["tests"] if r["difficulty"] == level)
    f = rec["frames"][0]
    p = os.path.join(root, "data", "fields", rec["method"],
                     f"test-{rec['test']:02d}", "frame-1.png")
    im = Image.open(p)
    cx, cy = f["asteroid_xy"]
    box = (int(cx - crop/2), int(cy - crop/2), int(cx + crop/2), int(cy + crop/2))
    tiles.append((level, rec, im.crop(box).resize((220, 220), Image.NEAREST)))

sheet = Image.new("L", (220 * 4, 220), 0)
for i, (_, _, t) in enumerate(tiles):
    sheet.paste(t, (220 * i, 0))
sheet.save(os.path.join(root, "data", "_difficulty_ramp.png"))
print("\nramp crops (asteroid dead centre of each tile):",
      " | ".join(f"{l} {r['method']}/t{r['test']}" for l, r, _ in tiles))

# one full frame for overall realism
rec = next(r for r in truth["tests"] if r["difficulty"] == "easy")
Image.open(os.path.join(root, "data", "fields", rec["method"],
           f"test-{rec['test']:02d}", "frame-1.png")).save(
           os.path.join(root, "data", "_sample_full.png"))
print("full sample:", rec["method"], "test", rec["test"])
