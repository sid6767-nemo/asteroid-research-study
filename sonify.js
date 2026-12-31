/* sonify.js — the two audio methods, ported from asteroid-hunter.
 *
 * The score engine is a port of web/static/hunt.js (itself a port of
 * scripts/exp_hunt_score.py). Geometry, the min-over-frames rule, the
 * consistency penalty, the zero-velocity veto, the concentration factor, the
 * two-stage nominate-then-verify roam and FLOOR_MIN are
 * carried over unchanged, because changing them would mean the study is not
 * measuring the method it claims to.
 *
 * Method B search uses a quieter, steady tone below FLOOR_MIN in this pilot.
 * Geometry difference: units. hunt.js works in arcsec/day on real
 * timestamped exposures. These synthetic tests have no cadence, so velocity
 * is searched in PIXELS PER FRAME with T = [0,1,2,3]. The maths is identical;
 * only the axis labels change.
 *
 * Scores are computed from the 8-bit display PNGs. That is safe here because
 * the sky noise (~9 DN) is far above the quantisation step (1 DN), so
 * rounding is not what limits a faint detection.
 */
(function (global) {
  "use strict";

  // ---- geometry and constants: verbatim from hunt.js --------------------
  const PATCH = 9;
  const CORE_R = 2.5, ANN_IN = 6, ANN_OUT = 9, CONC_R = 7;
  const S_REF = 0.8;          // score -> loudness scale
  const FLOOR_MIN = 0.35;     // a press below this is refused, not recorded

  // velocity search grid, in px/frame (hunt.js: 70-1250 arcsec/day)
  const SPEED_MIN = 0.8, SPEED_MAX = 8.0, SPEED_STEP = 0.4, ANGLE_STEP = 4;

  const coreOff = [], annOff = [], patchOff = [], patchIsCore = [], patchInConc = [];
  for (let v = -PATCH; v <= PATCH; v++) {
    for (let u = -PATCH; u <= PATCH; u++) {
      const r = Math.hypot(u, v);
      patchOff.push([u, v]);
      patchIsCore.push(r <= CORE_R);
      patchInConc.push(r <= CONC_R);
      if (r <= CORE_R) coreOff.push([u, v]);
      if (r > ANN_IN && r <= ANN_OUT) annOff.push([u, v]);
    }
  }
  const N_CORE = coreOff.length, N_PATCH = patchOff.length;

  function median(arr) {
    const a = arr.filter((v) => !isNaN(v)).sort((p, q) => p - q);
    if (!a.length) return NaN;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : 0.5 * (a[m - 1] + a[m]);
  }

  function Engine() {
    this.W = 0; this.H = 0; this.NF = 0;
    this.DIFF = []; this.SIG = []; this.T = [];
    this.STATIC = null;
    this.bank = null;
  }

  /* Load the four frames and build difference images.
   *
   * The static sky is the per-pixel median across frames. Stars sit still so
   * the median keeps them and the subtraction removes them; the asteroid
   * moves, so it survives in each frame. This is the browser-side equivalent
   * of the pipeline's frame differencing. */
  Engine.prototype.load = async function (urls) {
    const imgs = await Promise.all(urls.map((u) => new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("frame failed: " + u));
      im.src = u;
    })));

    const W = imgs[0].naturalWidth, H = imgs[0].naturalHeight;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d", { willReadFrequently: true });

    const raw = imgs.map((im) => {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(im, 0, 0);
      const d = ctx.getImageData(0, 0, W, H).data;
      const f = new Float32Array(W * H);
      for (let i = 0, p = 0; i < f.length; i++, p += 4) f[i] = d[p];  // grayscale
      return f;
    });

    const NF = raw.length;
    const stat = new Float32Array(W * H);
    const tmp = new Array(NF);
    for (let i = 0; i < stat.length; i++) {
      for (let k = 0; k < NF; k++) tmp[k] = raw[k][i];
      stat[i] = median(tmp);
    }

    const DIFF = [], SIG = [];
    for (let k = 0; k < NF; k++) {
      const d = new Float32Array(W * H);
      for (let i = 0; i < d.length; i++) d[i] = raw[k][i] - stat[i];
      DIFF.push(d);
      // robust noise: 1.4826 * MAD, sampled for speed
      const s = [];
      for (let i = 0; i < d.length; i += 37) s.push(d[i]);
      const m = median(s);
      SIG.push(Math.max(1e-6, 1.4826 * median(s.map((v) => Math.abs(v - m)))));
    }

    this.W = W; this.H = H; this.NF = NF;
    this.DIFF = DIFF; this.SIG = SIG; this.STATIC = stat;
    this.T = Array.from({ length: NF }, (_, k) => k);   // frames, not days
    this.buildBank();
    return this;
  };

  Engine.prototype.buildBank = function () {
    const vx = [], vy = [], sp = [], an = [];
    for (let s = SPEED_MIN; s <= SPEED_MAX + 1e-9; s += SPEED_STEP) {
      for (let a = 0; a < 360; a += ANGLE_STEP) {
        const r = a * Math.PI / 180;
        vx.push(s * Math.cos(r)); vy.push(s * Math.sin(r));
        sp.push(s); an.push(a);
      }
    }
    this.bank = {
      vx: Float32Array.from(vx), vy: Float32Array.from(vy),
      sp: Float32Array.from(sp), an: Float32Array.from(an), n: vx.length,
    };
  };

  Engine.prototype.bilinear = function (f, x, y) {
    const W = this.W, H = this.H;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return NaN;
    const i = y0 * W + x0;
    const a = f[i], b = f[i + 1], c = f[i + W], d = f[i + W + 1];
    const fx = x - x0, fy = y - y0;
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy)
         + c * (1 - fx) * fy + d * fx * fy;
  };

  /* min-over-frames core signal in local noise units, with the consistency
   * factor. An asteroid is about equally bright in every frame; junk tracks
   * stitched from unrelated residuals are not. */
  Engine.prototype.rawS = function (x, y, vxf, vyf) {
    const cs = [], patches = [];
    for (let k = 0; k < this.NF; k++) {
      const cx = x + vxf * this.T[k], cy = y + vyf * this.T[k];
      const p = new Float32Array(N_PATCH);
      let coreBad = false;
      for (let j = 0; j < N_PATCH; j++) {
        p[j] = this.bilinear(this.DIFF[k], cx + patchOff[j][0], cy + patchOff[j][1]);
        if (patchIsCore[j] && isNaN(p[j])) coreBad = true;
      }
      if (coreBad) continue;
      const ann = annOff.map((o) => this.bilinear(this.DIFF[k], cx + o[0], cy + o[1]));
      const b = median(ann);
      const mad = median(ann.map((v) => Math.abs(v - b)));
      const noise = Math.max(1.4826 * mad, 0.6 * this.SIG[k]);
      let sum = 0;
      for (let j = 0; j < N_PATCH; j++) {
        if (patchIsCore[j]) sum += p[j] - b;
        p[j] -= b;
      }
      cs.push(sum / (noise * N_CORE));
      patches.push(p);
    }
    if (cs.length < 3) return { s: 0, patches: null };
    let s = Math.max(0, Math.min.apply(null, cs));
    if (s > 0) {
      const mean = cs.reduce((a, b) => a + b, 0) / cs.length;
      const sd = Math.sqrt(cs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / cs.length);
      s *= Math.max(0, 1 - sd / Math.max(mean, 1e-9));
    }
    return { s: s, patches: patches };
  };

  /* full score: static-source veto plus the concentration factor */
  Engine.prototype.scoreFull = function (x, y, vxf, vyf, sStatic) {
    if (sStatic === undefined) sStatic = this.rawS(x, y, 0, 0).s;
    const r = this.rawS(x, y, vxf, vyf);
    const s = Math.max(0, r.s - sStatic);     // anything static explains itself
    if (s === 0 || !r.patches) return { score: 0, conc: 0 };
    let coreSum = 0, outSum = 0;
    const tmp = new Float32Array(r.patches.length);
    for (let j = 0; j < N_PATCH; j++) {
      if (!patchInConc[j]) continue;
      let n = 0;
      for (let k = 0; k < r.patches.length; k++) {
        const v = r.patches[k][j];
        if (!isNaN(v)) tmp[n++] = v;
      }
      if (!n) continue;
      const sub = Array.prototype.slice.call(tmp, 0, n).sort((p, q) => p - q);
      const m = n >> 1;
      const med = Math.max(0, n % 2 ? sub[m] : 0.5 * (sub[m - 1] + sub[m]));
      outSum += med;
      if (patchIsCore[j]) coreSum += med;
    }
    const conc = outSum > 0 ? coreSum / outSum : 0;
    return { score: s * conc, conc: conc };
  };

  /* quick sweep over every velocity, core pixels only */
  Engine.prototype.sweep = function (x, y) {
    const B = this.bank, n = B.n;
    const minC = new Float32Array(n).fill(Infinity);
    const sum = new Float32Array(n), sum2 = new Float32Array(n);
    const nOK = new Uint8Array(n);
    for (let k = 0; k < this.NF; k++) {
      const f = this.DIFF[k], t = this.T[k], sg = this.SIG[k];
      for (let i = 0; i < n; i++) {
        const cx = x + B.vx[i] * t, cy = y + B.vy[i] * t;
        let s = 0, bad = false;
        for (let j = 0; j < N_CORE; j++) {
          const v = this.bilinear(f, cx + coreOff[j][0], cy + coreOff[j][1]);
          if (isNaN(v)) { bad = true; break; }
          s += v;
        }
        if (bad) continue;
        const c = s / (N_CORE * sg);
        nOK[i]++; sum[i] += c; sum2[i] += c * c;
        if (c < minC[i]) minC[i] = c;
      }
    }
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (nOK[i] < 3) continue;
      let s = Math.max(0, minC[i]);
      if (s > 0) {
        const mean = sum[i] / nOK[i];
        const sd = Math.sqrt(Math.max(0, sum2[i] / nOK[i] - mean * mean));
        s *= Math.max(0, 1 - sd / Math.max(mean, 1e-9));
      }
      out[i] = s;
    }
    return out;
  };

  /* two-stage roam: the sweep nominates, the full score verifies. Only the
   * verified value is played, so junk that fools the quick look cannot fool
   * the sound. */
  Engine.prototype.roam = function (x, y) {
    const s = this.sweep(x, y);
    const idx = Array.from(s.keys()).sort((a, b) => s[b] - s[a]).slice(0, 12);
    const sStatic = this.rawS(x, y, 0, 0).s;
    const B = this.bank;
    let best = { score: 0, conc: 0 }, bestSp = 0, bestAn = 0;
    for (const i of idx) {
      if (s[i] <= 0) break;
      const r = this.scoreFull(x, y, B.vx[i], B.vy[i], sStatic);
      if (r.score > best.score) { best = r; bestSp = B.sp[i]; bestAn = B.an[i]; }
    }
    if (best.score > 0) {
      for (const dsp of [-0.2, -0.1, 0, 0.1, 0.2]) {
        for (const dan of [-2, -1, 0, 1, 2]) {
          const sp = bestSp + dsp, a = (bestAn + dan) * Math.PI / 180;
          const r = this.scoreFull(x, y, sp * Math.cos(a), sp * Math.sin(a), sStatic);
          if (r.score > best.score) { best = r; bestSp = sp; bestAn = bestAn + dan; }
        }
      }
    }
    return { score: best.score, conc: best.conc, speed: bestSp, angle: bestAn };
  };

  /* Signal at (x, y) in ONE frame alone, with local background and noise: the
   * honest per-frame check Asteroid Hunter plays while you confirm a candidate
   * (hunt.js frameSignalAt). No stacking, no velocity. */
  Engine.prototype.frameSignal = function (x, y, k) {
    const p = new Float32Array(N_PATCH);
    let coreBad = false;
    for (let j = 0; j < N_PATCH; j++) {
      p[j] = this.bilinear(this.DIFF[k], x + patchOff[j][0], y + patchOff[j][1]);
      if (patchIsCore[j] && isNaN(p[j])) coreBad = true;
    }
    if (coreBad) return 0;
    const ann = annOff.map((o) => this.bilinear(this.DIFF[k], x + o[0], y + o[1]));
    const b = median(ann);
    const mad = median(ann.map((v) => Math.abs(v - b)));
    const noise = Math.max(1.4826 * mad, 0.6 * this.SIG[k]);
    let sum = 0;
    for (let j = 0; j < N_PATCH; j++) if (patchIsCore[j]) sum += p[j] - b;
    return Math.max(0, sum / (noise * N_CORE));
  };

  /* Conventional sonification: brightness straight to pitch and loudness, of
   * ONE frame at a time (the one on screen), so stepping frames changes the
   * sound the way stepping through exposures would. No stacking, no velocity search, and deliberately NO detection gate —
   * that absence is the baseline's defining property, and the reason it can
   * sing at pure noise. */
  Engine.prototype.plain = function (x, y, k) {
    if (k === undefined) k = 0;        // frame to listen to, 0-based
    const i = Math.round(y) * this.W + Math.round(x);
    if (i < 0 || i >= this.STATIC.length) return { score: 0, conc: 0 };
    let sum = 0, n = 0;
    for (let j = 0; j < N_CORE; j++) {
      const v = this.bilinear(this.DIFF[k], x + coreOff[j][0], y + coreOff[j][1]);
      if (!isNaN(v)) { sum += v; n++; }
    }
    if (!n) return { score: 0, conc: 0 };
    return { score: Math.max(0, sum / (n * this.SIG[k])), conc: 0 };
  };

  /* ---- audio: original mapping plus optional graduated search cue ---- */
  function Audio() {
    this.ac = null; this.osc = null; this.gain = null; this.cur = 0;
  }
  Audio.prototype.start = function () {
    if (this.ac) return;
    this.ac = new (window.AudioContext || window.webkitAudioContext)();
    this.osc = this.ac.createOscillator();
    this.gain = this.ac.createGain();
    this.osc.type = "sine";
    this.osc.frequency.value = 220;
    this.gain.gain.value = 0;
    this.osc.connect(this.gain);
    this.gain.connect(this.ac.destination);
    this.osc.start();
  };
  Audio.prototype.update = function (score, conc, graduatedSearch = false) {
    if (!this.ac) return;
    const a = 1 - Math.exp(-score / S_REF);
    this.cur += (a - this.cur) * 0.2;
    const t = this.ac.currentTime;
    const pulseRate = 2 + 12 * Math.min(1, conc / 0.5);
    const pulse = 0.65 + 0.35 * Math.sin(t * pulseRate * 6.28);
    // Only Method B search uses the current detection score to decide when to pulse.
    // Pitch still follows signal strength. Web Audio smooths volume changes over 30 ms.
    const modulation = graduatedSearch
      ? (score >= FLOOR_MIN ? pulse : 0.25)
      : (this.cur > 0.04 ? pulse : 1);
    this.gain.gain.setTargetAtTime(this.cur * 0.5 * modulation, t, 0.03);
    this.osc.frequency.setTargetAtTime(220 + this.cur * 660, t, 0.03);
  };
  Audio.prototype.stop = function () {
    if (!this.ac) return;
    try { this.osc.stop(); this.ac.close(); } catch (e) {}
    this.ac = null; this.osc = null; this.gain = null; this.cur = 0;
  };

  global.Sonify = { Engine, Audio, S_REF, FLOOR_MIN };
})(window);
