/* Audit: for every field, find the loudest NON-asteroid spots under both
 * engines and name what caused each. Run it in the browser console on the
 * study page (it needs sonify.js and the PNGs):
 *
 *   eval(await (await fetch('tools/audit_browser.js')).text());
 *   await window.__audit(['conventional']);     // then 'sid', 'blink', 'automatic'
 *   window.__aud                                // accumulated rows
 *
 * "plain" is the conventional engine; "roam" is the interactive shift-and-stack
 * score. A false spot is anything farther than 14 px from an asteroid's
 * frame-1 position. Causes come from ground_truth.json's artifact_detail. */
window.__aud = [];
window.__audit = async function (methods) {
  const truth = await (await fetch('data/ground_truth.json', { cache: 'reload' })).json();
  const pad = (n) => String(n).padStart(2, '0'), F = Sonify.FLOOR_MIN, out = [];
  const recs = truth.tests.filter((t) => methods.includes(t.method));
  // the dev server caches aggressively; make sure these are the current frames
  await Promise.all(recs.flatMap((t) => [1, 2, 3, 4].map((i) =>
    fetch(`data/fields/${t.method}/test-${pad(t.test)}/frame-${i}.png`, { cache: 'reload' }).then((r) => r.arrayBuffer()))));
  for (const rec of recs) {
    const eng = await new Sonify.Engine().load([1, 2, 3, 4].map((i) => `data/fields/${rec.method}/test-${pad(rec.test)}/frame-${i}.png`));
    const ast0 = rec.asteroids.map((a) => a.path[0]);
    const nearAst = (x, y, r = 14) => ast0.some((p) => Math.hypot(p[0] - x, p[1] - y) < r);
    const ad = rec.artifact_detail || {}, anchors = [];
    if (ad.hot_pixels) ad.hot_pixels.hot_pixels.forEach((p) => anchors.push(['hot_pixel', p[0], p[1]]));
    if (ad.cosmic_ray) anchors.push(['cosmic_ray_f' + (ad.cosmic_ray.cosmic_ray_frame + 1), ...ad.cosmic_ray.cosmic_ray_xy]);
    if (ad.cr_sequence) ad.cr_sequence.cr_sequence_xy.forEach((p, i) => anchors.push(['cr_sequence_f' + (i + 1), p[0], p[1]]));
    if (ad.ghost) anchors.push(['ghost', ...ad.ghost.ghost_xy]);
    if (ad.comet) anchors.push(['comet', ...ad.comet.comet_xy]);
    if (ad.galaxy) anchors.push(['galaxy', ...ad.galaxy.galaxy_xy]);

    // brightest stars: peaks of the static (median) sky
    const W = eng.W, H = eng.H, S = eng.STATIC, peaks = [];
    for (let y = 40; y < H - 40; y += 2) for (let x = 40; x < W - 40; x += 2) {
      const v = S[y * W + x]; if (v < 200) continue;
      let ok = true;
      for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -2; dx <= 2; dx++) if (S[(y + dy) * W + x + dx] > v) { ok = false; break; }
      if (ok) peaks.push([v, x, y]);
    }
    peaks.sort((a, b) => b[0] - a[0]);
    const stars = peaks.slice(0, 20).map((p) => [p[1], p[2]]);

    const cause = (x, y) => {
      let best = null, bd = 1e9;
      for (const a of anchors) { const d = Math.hypot(a[1] - x, a[2] - y); if (d < bd) { bd = d; best = a[0]; } }
      if (bd < 12) return best;
      if (ad.satellite) {
        const y0 = ad.satellite.satellite_y0, y1 = ad.satellite.satellite_y1, dy = y1 - y0, L = Math.hypot(512, dy);
        if (Math.abs(dy * x - 512 * y + 512 * y0) / L < 6) return 'satellite_f' + (ad.satellite.satellite_frame + 1);
      }
      if (ad.bad_column && Math.abs(x - ad.bad_column.bad_column_x) < 4) return 'bad_column';
      for (const s of stars) if (Math.hypot(s[0] - x, s[1] - y) < 12) return 'bright_star';
      return 'noise';
    };

    // conventional score over the whole field
    const step = 3, grid = [], gw = Math.floor((H - 60) / step) + 1;
    for (let j = 0; j < gw; j++) { grid.push([]); for (let i = 0; i < gw; i++) grid[j].push(eng.plain(30 + i * step, 30 + j * step).score); }
    const maxima = [];
    for (let j = 2; j < gw - 2; j++) for (let i = 2; i < gw - 2; i++) {
      const v = grid[j][i]; if (v < 0.3) continue;
      let ok = true;
      for (let dj = -2; dj <= 2 && ok; dj++) for (let di = -2; di <= 2; di++) if (grid[j + dj][i + di] > v) { ok = false; break; }
      const x = 30 + i * step, y = 30 + j * step;
      if (ok && !nearAst(x, y)) maxima.push([v, x, y]);
    }
    maxima.sort((a, b) => b[0] - a[0]);
    const falsePlain = maxima.slice(0, 3).map((m) => ({ s: +m[0].toFixed(2), cause: cause(m[1], m[2]) }));

    // shift-and-stack score at every plausible start: loud spots, artifacts, stars
    const cand = [...maxima.slice(0, 20).map((m) => [m[1], m[2]]), ...anchors.map((a) => [a[1], a[2]]), ...stars.slice(0, 10)]
      .filter((c) => c[0] > 25 && c[0] < 487 && c[1] > 25 && c[1] < 487 && !nearAst(c[0], c[1]));
    const fr = cand.map((c) => ({ s: eng.roam(c[0], c[1]).score, x: c[0], y: c[1] })).sort((a, b) => b.s - a.s);
    const falseRoam = fr.slice(0, 3).map((f) => ({ s: +f.s.toFixed(2), cause: cause(f.x, f.y) }));

    out.push({
      m: rec.method, t: rec.test, n: rec.n_asteroids,
      astPlainMin: ast0.length ? +Math.min(...ast0.map((p) => eng.plain(p[0], p[1]).score)).toFixed(2) : null,
      astRoamMin: ast0.length ? +Math.min(...ast0.map((p) => eng.roam(p[0], p[1]).score)).toFixed(2) : null,
      falsePlain, falseRoam, roamAboveFloor: fr.filter((f) => f.s >= F).length, cands: cand.length,
    });
  }
  window.__aud = window.__aud.concat(out);
  return out.length;
};
