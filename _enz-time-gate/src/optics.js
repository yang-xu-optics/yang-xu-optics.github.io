// Wave model of the experiment: an image is carried by a femtosecond pulse through a scatterer and is then
// sliced in time by a gate pulse. Used by the worker for everything on screen that is marked "model".
//
//   signal at the film, at the time t after the first light:
//     E(x,t) = a·A(x)·p(t)  +  Σ over time of  sqrt(D·P(t)·B(x)) · S(x,t)
//   A   the object (complex: amplitude and phase)          p   the 100-fs pulse
//   B   |A|² blurred by the lateral spread in the scatterer   P   arrival-time distribution of scattered light
//   S   a fully developed speckle field that is independent from one pulse length to the next
//
//   ordinary camera:  ∫ |E|² dt              time gate:  V(x) · ∫ |E_gate(t−τ)|⁴ |E|² dt
//
// It is a model for explaining, not a fit: grain size, spread and delays are chosen so that the picture
// quality comes out close to the values measured in the papers.

export const TAU = Math.PI * 2;

// ------------------------------------------------------------------------------------------ random numbers
export function rng(seed) {
  let a = seed >>> 0, spare = null;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0);
    const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f;
  };
  return { u, n };
}

// ---------------------------------------------------------------------------------------------------- FFT
export class FFT2 {
  constructor(n) {
    this.n = n; const bits = Math.log2(n); if (bits % 1) throw new Error('FFT size must be a power of two');
    this.rev = new Uint32Array(n); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(TAU * i / n); this.sin[i] = Math.sin(TAU * i / n); }
    this.br = new Float64Array(n); this.bi = new Float64Array(n);
  }
  // in-place transform of one line held in br/bi
  _line(sign) {
    const { n, br, bi, cos, sin } = this;
    for (let len = 2, step = n >> 1; len <= n; len <<= 1, step >>= 1) {
      const half = len >> 1;
      for (let i = 0; i < n; i += len) for (let j = 0, k = 0; j < half; j++, k += step) {
        const c = cos[k], s = sign * sin[k], p = i + j, q = p + half;
        const xr = br[q] * c - bi[q] * s, xi = br[q] * s + bi[q] * c;
        br[q] = br[p] - xr; bi[q] = bi[p] - xi; br[p] += xr; bi[p] += xi;
      }
    }
  }
  rows(re, im, sign, active) {
    const { n, rev, br, bi } = this;
    for (let y = 0; y < n; y++) {
      if (active && !active[y]) continue;
      const o = y * n; for (let x = 0; x < n; x++) { const r = rev[x]; br[r] = re[o + x]; bi[r] = im[o + x]; }
      this._line(sign); for (let x = 0; x < n; x++) { re[o + x] = br[x]; im[o + x] = bi[x]; }
    }
  }
  cols(re, im, sign) {
    const { n, rev, br, bi } = this;
    for (let x = 0; x < n; x++) {
      for (let y = 0, o = x; y < n; y++, o += n) { const r = rev[y]; br[r] = re[o]; bi[r] = im[o]; }
      this._line(sign); for (let y = 0, o = x; y < n; y++, o += n) { re[o] = br[y]; im[o] = bi[y]; }
    }
  }
  forward(re, im) { this.rows(re, im, -1); this.cols(re, im, -1); }
  inverse(re, im, active) { this.rows(re, im, 1, active); this.cols(re, im, 1); const s = 1 / (this.n * this.n); for (let i = 0; i < re.length; i++) { re[i] *= s; im[i] *= s; } }
}
const cache = new Map();
export const fft = n => { if (!cache.has(n)) cache.set(n, new FFT2(n)); return cache.get(n); };

// Gaussian blur of a real map (sigma in pixels), by FFT
export function blur(map, n, sigma) {
  if (sigma < 0.2) return Float32Array.from(map);
  const F = fft(n), re = Float64Array.from(map), im = new Float64Array(n * n); F.forward(re, im);
  const g = new Float64Array(n); for (let i = 0; i < n; i++) { const k = (i < n / 2 ? i : i - n) / n; g[i] = Math.exp(-2 * Math.PI * Math.PI * k * k * sigma * sigma); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const w = g[x] * g[y]; re[y * n + x] *= w; im[y * n + x] *= w; }
  F.inverse(re, im); const out = new Float32Array(n * n); for (let i = 0; i < out.length; i++) out[i] = Math.max(0, re[i]); return out;
}

// ------------------------------------------------------------------------------------------- speckle fields
// Unit-variance circular Gaussian speckle whose grain is set by a round pupil. The field lives in k-space, so it can
// be evolved in time (Ornstein–Uhlenbeck): `mix(rho)` keeps the share rho of the old field.
export class Speckle {
  constructor(n, grain, R) {
    this.n = n; this.R = R; this.kc = Math.min(n / 2 - 1, n / (2 * grain)); const idx = [], act = new Uint8Array(n);
    for (let y = 0; y < n; y++) { const ky = y < n / 2 ? y : y - n; for (let x = 0; x < n; x++) { const kx = x < n / 2 ? x : x - n; if (kx * kx + ky * ky <= this.kc * this.kc) { idx.push(y * n + x); act[y] = 1; } } }
    this.idx = Uint32Array.from(idx); this.act = act; this.kr = new Float32Array(idx.length); this.ki = new Float32Array(idx.length); this.amp = n * n / Math.sqrt(idx.length * 2);
    this.re = new Float64Array(n * n); this.im = new Float64Array(n * n); this.mix(0);
  }
  mix(rho) { const s = Math.sqrt(1 - rho * rho), { kr, ki, R } = this; for (let i = 0; i < kr.length; i++) { kr[i] = rho * kr[i] + s * R.n(); ki[i] = rho * ki[i] + s * R.n(); } }
  field() {
    const { re, im, idx, kr, ki, amp, n } = this; re.fill(0); im.fill(0);
    for (let i = 0; i < idx.length; i++) { re[idx[i]] = kr[i] * amp; im[idx[i]] = ki[i] * amp; }
    fft(n).inverse(re, im, this.act); return this;
  }
}

// ------------------------------------------------------------------------------------------------ the pulse
export const PULSE = 100;                                    // fs, full width at half maximum of the intensity
const g2 = (t, w) => Math.exp(-4 * Math.LN2 * t * t / (w * w));
export const pulseI = t => g2(t, PULSE);                      // signal pulse, intensity
export const gateW = (t, w = PULSE) => g2(t, w) ** 2;         // gate: |E_gate|⁴, the square of its intensity
// arrival times of the scattered light: a hump that rises after the first light and dies out slowly
export const arrival = (t, mean, k = 4) => { if (t <= 0) return 0; const th = mean / k, x = t / th; let f = 1; for (let i = 1; i < k; i++) f *= x / i; return f * Math.exp(-x) / th; };

// Scatterers. `diff`: scattered light : unscattered light (energy), `mean`: its mean delay in fs, `spread`: sideways
// spread, as a share of the picture width, `grain`: speckle size (same unit), `floor`: light that is scattered but still early.
export const SCAT = {
  none:   { diff: 0,    mean: 300, spread: 0.000, grain: 0.011 },
  g1500:  { diff: 3.0,  mean: 420, spread: 0.020, grain: 0.011 },
  g600:   { diff: 19,   mean: 560, spread: 0.190, grain: 0.011 },
  gboth:  { diff: 37,   mean: 690, spread: 0.330, grain: 0.011 },
  // the same ground glasses in the experiment with twisted light: the ring keeps its shape there and only gets speckled
  t1500:  { diff: 0.8,  mean: 420, spread: 0.020, grain: 0.011 },
  t600:   { diff: 3.2,  mean: 560, spread: 0.045, grain: 0.011 },
  tboth:  { diff: 5.5,  mean: 690, spread: 0.060, grain: 0.011 },
  b175:   { diff: 4.0,  mean: 740, spread: 0.028, grain: 0.011 },
  b350:   { diff: 4.4,  mean: 760, spread: 0.030, grain: 0.011 },
  b525:   { diff: 4.8,  mean: 780, spread: 0.032, grain: 0.011 },
  fog:    { diff: 24,   mean: 640, spread: 0.220, grain: 0.012 }
};

export const scatOf = (kind, twisted = false) => SCAT[twisted && kind[0] === 'g' ? 't' + kind.slice(1) : kind];

// time axis used everywhere: slices from T0 on, one every DT (fs)
export const T0 = -120, DT = 60, SLICES = 32;
export const times = Float32Array.from({ length: SLICES }, (_, i) => T0 + i * DT);

export class Bench {
  // amp: |A| on an n×n grid (0…1); phase: optional; s: scatterer parameters
  constructor(n, seed = 7) { this.n = n; this.R = rng(seed); this.speckles = []; this.setObject(new Float32Array(n * n).fill(0)); this.setScatterer(SCAT.none); }
  setObject(amp, phase = null) {
    const n = this.n; this.ar = new Float32Array(n * n); this.ai = new Float32Array(n * n); this.inten = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { this.ar[i] = amp[i] * (phase ? Math.cos(phase[i]) : 1); this.ai[i] = phase ? amp[i] * Math.sin(phase[i]) : 0; this.inten[i] = amp[i] * amp[i]; }
    this._blur();
  }
  setScatterer(s, coarse = 1) { this.s = s; this.coarse = coarse; this._blur(); this._weights(); this.speckles.length = 0; }
  _blur() {
    if (!this.s) return; const n = this.n; this.early = null; if (!this.s.diff) { this.B = null; return; }
    // light that leaves later has spread further sideways: keep two maps and mix them
    this.B = [blur(this.inten, n, this.s.spread * 0.7 * n), blur(this.inten, n, this.s.spread * 1.6 * n)];
  }
  _weights() { const w = this.w = new Float32Array(SLICES); let sum = 0; for (let i = 0; i < SLICES; i++) { w[i] = this.s.diff ? arrival(times[i] + DT / 2, this.s.mean) : 0; sum += w[i]; } if (sum) for (let i = 0; i < SLICES; i++) w[i] *= this.s.diff / sum; }
  // one speckle field per pulse length; a slice in between is the mixture of its two neighbours
  _speckle(i) { while (this.speckles.length <= i) this.speckles.push(new Speckle(this.n, this.s.grain * this.n * 1.0, this.R).field()); return this.speckles[i]; }
  evolve(rho) { for (const s of this.speckles) { s.mix(rho); s.field(); } }

  // complex field of slice m -> (re, im); returns false when nothing is there
  slice(m, re, im) {
    const n2 = this.n * this.n, t = times[m], a = Math.sqrt(pulseI(t)), w = this.w[m];
    const has = a > 1e-3 || w > 0; if (!has) { re.fill(0); im.fill(0); return false; }
    for (let i = 0; i < n2; i++) { re[i] = a * this.ar[i]; im[i] = a * this.ai[i]; }
    if (w > 0 && this.B) {
      const p = m * DT / PULSE, i0 = Math.floor(p), f = p - i0, S0 = this._speckle(i0), S1 = this._speckle(i0 + 1), c0 = Math.cos(f * Math.PI / 2), c1 = Math.sin(f * Math.PI / 2);
      const late = Math.min(1, Math.max(0, times[m] / (2 * this.s.mean))), [b0, b1] = this.B, norm = NORM * w;
      for (let i = 0; i < n2; i++) { const q = Math.sqrt(norm * ((1 - late) * b0[i] + late * b1[i])); re[i] += q * (c0 * S0.re[i] + c1 * S1.re[i]); im[i] += q * (c0 * S0.im[i] + c1 * S1.im[i]); }
    }
    return true;
  }
  // all slices as intensities: Float32Array(SLICES · n²)
  slices() { const n2 = this.n * this.n, out = new Float32Array(SLICES * n2), re = new Float32Array(n2), im = new Float32Array(n2); for (let m = 0; m < SLICES; m++) if (this.slice(m, re, im)) { const o = m * n2; for (let i = 0; i < n2; i++) out[o + i] = re[i] * re[i] + im[i] * im[i]; } return out; }
}
// energy of the unscattered pulse in units of one slice: keeps `diff` an energy ratio
const NORM = times.reduce((s, t) => s + pulseI(t), 0);

export function direct(sl, n) { const n2 = n * n, out = new Float32Array(n2); for (let m = 0; m < SLICES; m++) { const o = m * n2; for (let i = 0; i < n2; i++) out[i] += sl[o + i]; } return out; }
// roll-off of the conversion away from the axis (vignetting); r in units of the half width of the picture
export const vignette = (r2, w = 0.62) => Math.exp(-2 * r2 / (w * w * 2));
export function gated(sl, n, tau = 0, width = PULSE, vig = 0) {
  const n2 = n * n, out = new Float32Array(n2);
  for (let m = 0; m < SLICES; m++) { const g = gateW(times[m] - tau, width); if (g < 1e-4) continue; const o = m * n2; for (let i = 0; i < n2; i++) out[i] += g * sl[o + i]; }
  if (vig) for (let y = 0, i = 0; y < n; y++) { const v = (y + .5) / n * 2 - 1; for (let x = 0; x < n; x++, i++) { const u = (x + .5) / n * 2 - 1; out[i] *= vignette(u * u + v * v, vig); } }
  return out;
}

// ----------------------------------------------------------------------------------------- picture quality
export function percentile(a, p) { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
export function normalise(a, p = 0.998) { const m = percentile(a, p) || 1, out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = Math.min(1, a[i] / m); return out; }
export function pcc(a, b) { let ma = 0, mb = 0; const n = a.length; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sa = 0, sb = 0, sab = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sa += x * x; sb += y * y; sab += x * y; } return sab / Math.sqrt(sa * sb || 1); }
export function psnr(a, b) { let e = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; e += d * d; } return 10 * Math.log10(a.length / (e || 1e-12)); }

// Picture at the focus of a cylindrical lens that squeezes the beam from top to bottom: a Fourier transform along y.
// `zoom` magnifies the focus. The intensity is computed on every STEP-th line, which is fine enough, and added to `out`
// (n columns × n / STEP lines); `cylinderFull` fills in the lines between.
const STEP = 4, wave = new Map();
export function cylinder(re, im, n, out, w = 1, zoom = 22) {
  const m = n / STEP; let C = wave.get(n + '|' + zoom); if (!C) { const c = new Float32Array(m * n), s = new Float32Array(m * n); for (let j = 0; j < m; j++) { const f = ((j + .5) * STEP - n / 2) / zoom / n; for (let y = 0; y < n; y++) { const p = -TAU * f * (y - n / 2 + .5); c[j * n + y] = Math.cos(p); s[j * n + y] = Math.sin(p); } } wave.set(n + '|' + zoom, C = { c, s }); }
  const ar = new Float32Array(n), ai = new Float32Array(n), k = w / n; for (let x = 0; x < n; x++) {
    for (let y = 0, i = x; y < n; y++, i += n) { ar[y] = re[i]; ai[y] = im[i]; }
    for (let j = 0; j < m; j++) { const o = j * n; let a = 0, b = 0; for (let y = 0; y < n; y++) { const c = C.c[o + y], s = C.s[o + y]; a += ar[y] * c - ai[y] * s; b += ar[y] * s + ai[y] * c; } out[o + x] += k * (a * a + b * b); }
  }
}
export function cylinderFull(q, n) {
  const m = n / STEP, out = new Float32Array(n * n), at = (j, x) => q[Math.min(m - 1, Math.max(0, j)) * n + x];
  for (let y = 0; y < n; y++) { const v = (y + .5) / STEP - .5, j = Math.floor(v), t = v - j; for (let x = 0; x < n; x++) { const a = at(j - 1, x), b = at(j, x), c = at(j + 1, x), d = at(j + 2, x); out[y * n + x] = Math.max(0, b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))); } } return out;
}
// share of the light that carries each twist (azimuthal order): adds to `out` (orders lo…hi)
export function twist(re, im, n, out, lo, hi, w = 1) {
  const NA = 96, c = n / 2 - .5; for (let r = 2; r < n * .42; r += 1.5) {
    const vr = new Float64Array(NA), vi = new Float64Array(NA);
    for (let k = 0; k < NA; k++) { const a = TAU * k / NA, x = c + r * Math.cos(a), y = c - r * Math.sin(a), x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * n + x0; const f = (p) => (p[i] * (1 - fx) + p[i + 1] * fx) * (1 - fy) + (p[i + n] * (1 - fx) + p[i + n + 1] * fx) * fy; vr[k] = f(re); vi[k] = f(im); }
    for (let l = lo; l <= hi; l++) { let a = 0, b = 0; for (let k = 0; k < NA; k++) { const p = -l * TAU * k / NA, cs = Math.cos(p), sn = Math.sin(p); a += vr[k] * cs - vi[k] * sn; b += vr[k] * sn + vi[k] * cs; } out[l - lo] += w * r * (a * a + b * b) / (NA * NA); }
  }
}
