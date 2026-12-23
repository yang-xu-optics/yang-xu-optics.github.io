// Runs the wave model and the small network away from the page's main thread.
import { Bench, SCAT, scatOf, SLICES, times, PULSE, direct, gated, vignette, normalise, percentile, pcc, psnr, cylinder, cylinderFull, twist, rng, gateW } from './optics.js';
import { loadNet, runNet } from './net.js';

const u8 = (a, k = 1) => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] * k * 255 + .5 > 255 ? 255 : Math.max(0, a[i] * k * 255 + .5); return o; };
const half = (a, n) => { const m = n / 2, o = new Float32Array(m * m); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = 2 * y * n + 2 * x; o[y * m + x] = (a[i] + a[i + 1] + a[i + n] + a[i + n + 1]) / 4; } return o; };
const noise = (a, s, seed) => { const R = rng(seed), o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.min(1, Math.max(0, a[i] + s * R.n())); return o; };
const fade = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const post = (m, t = []) => self.postMessage(m, t);
export const NOISE = .034;                                    // camera noise of the gated picture, share of full scale

let S = null;                                                 // the last still: kept so that the gate can be moved without redoing the light
function still(m) {
  const n = m.n ?? 256, B = new Bench(n, m.seed ?? 11), vig = m.vig ?? .85, top = m.phase ? .9999 : .998; B.setObject(m.amp, m.phase); B.setScatterer(SCAT.none);
  const s0 = B.slices(), ref = direct(s0, n), refG = gated(s0, n, 0, PULSE, vig), kr = percentile(ref, top) || 1, kg = percentile(refG, top) || 1;
  B.setScatterer(scatOf(m.scat, !!m.phase)); const sl = m.scat === 'none' ? s0 : B.slices(); S = { n, sl, vig, kg, kr, refD: normalise(ref), refG: normalise(refG), B, noise: m.noise ?? NOISE, tau: m.tau ?? 0, width: m.width ?? PULSE };
  const D = direct(sl, n), Dn = normalise(D), out = { type: 'still', id: m.id, n, obj: u8(ref, 1 / kr), direct: u8(Dn), ns: n / 2, qD: [psnr(Dn, S.refD), pcc(Dn, S.refD)], rowD: Dn };
  // slices for the light in flight, each at its own exposure; and what the camera has collected up to that moment
  const n2 = n * n, q = n2 / 4, a = new Uint8Array(q * SLICES), c = new Uint8Array(q * SLICES), sum = new Float32Array(q); for (let i = 0; i < SLICES; i++) { const h = half(sl.subarray(i * n2, (i + 1) * n2), n), k = percentile(h, .995); a.set(u8(h, k ? 1 / k : 0), i * q); for (let j = 0; j < q; j++) sum[j] += h[j]; const p = percentile(sum, .998); c.set(u8(sum, p ? 1 / p : 0), i * q); }
  out.slices = a; out.build = c; Object.assign(out, gate(S.tau, S.width));
  if (m.phase) Object.assign(out, twisted(B, n, vig)); post(out, [out.slices.buffer, out.build.buffer]);
}
function gate(tau, width) { const { n, sl, vig, kg, refG, noise: NZ } = S, g = gated(sl, n, tau, width, vig), o = new Float32Array(g.length); for (let i = 0; i < g.length; i++) o[i] = g[i] / kg; const shown = noise(o, NZ, 5), p = percentile(o, .998), nn = noise(normalise(g), NZ, 6); return { gated: u8(shown), rowG: shown, level: p, qG: [psnr(nn, noise(refG, NZ, 8)), pcc(nn, noise(refG, NZ, 8))], tau, width }; }
// twisted light: picture behind a cylindrical lens, and the share of light in every twist
function twisted(B, n, vig) {
  const re = new Float32Array(n * n), im = new Float32Array(n * n), cD = new Float32Array(n * n / 4), cG = new Float32Array(n * n / 4), lo = -6, hi = 10, tD = new Float64Array(hi - lo + 1), tG = new Float64Array(hi - lo + 1), V = new Float32Array(n * n); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const u = (x + .5) / n * 2 - 1, v = (y + .5) / n * 2 - 1; V[i] = Math.sqrt(vignette(u * u + v * v, vig)); }
  for (let m = 0; m < SLICES; m++) { if (!B.slice(m, re, im)) continue; cylinder(re, im, n, cD); twist(re, im, n, tD, lo, hi); const g = gateW(times[m] - S.tau, S.width); if (g > 1e-3) { for (let i = 0; i < re.length; i++) { re[i] *= V[i]; im[i] *= V[i]; } cylinder(re, im, n, cG, g); twist(re, im, n, tG, lo, hi, g); } }
  const nm = a => { const s = a.reduce((p, q) => p + q, 0) || 1; return Array.from(a, v => v / s); }; return { cylD: u8(normalise(cylinderFull(cD, n), .9995)), cylG: u8(noise(normalise(cylinderFull(cG, n), .9995), NOISE * .5, 9)), twist: { lo, direct: nm(tD), gated: nm(tG) } };
}

// ------------------------------------------------------------------------------------ scatterers that move
let L = null;
function live(m) {
  const n = 128, B = new Bench(n, 21), vig = .85; B.setObject(m.amp, m.phase); B.setScatterer(SCAT.none); const s0 = B.slices(), kg = percentile(gated(s0, n, 0, PULSE, vig), m.phase ? .9999 : .998); B.setScatterer(scatOf(m.scat, !!m.phase)); B.slices();
  L = { id: m.id, n, B, vig, kg, rho: m.rho ?? .86, pause: !!m.pause, R: rng(3), k: 0, mD: new Float32Array(n * n), qD: new Float32Array(n * n), mG: new Float32Array(n * n), qG: new Float32Array(n * n), exp: 0, trace: m.probe ?? [64, 64], binD: m.binD, binG: m.binG, V: Float32Array.from({ length: n * n }, (_, i) => { const u = (i % n + .5) / n * 2 - 1, v = ((i / n | 0) + .5) / n * 2 - 1; return vignette(u * u + v * v, vig); }) }; clearTimeout(L.timer); loop(m.id);
}
const hist = (map, [a, w, c], M, floor) => { const h = new Float32Array(c); let t = 0; for (let i = 0; i < map.length; i++) { if (M[i] < floor) continue; const k = Math.floor((map[i] - a) / w); if (k >= 0 && k < c) h[k]++; t++; } if (t) for (let k = 0; k < c; k++) h[k] /= t; return h; };
function loop(id) {
  if (!L || L.id !== id) return; const t0 = performance.now(), { n, B, kg, R, V } = L, n2 = n * n; if (!L.pause) {
    B.evolve(L.rho); const D = new Float32Array(n2), Gt = new Float32Array(n2), re = L.re ??= new Float32Array(n2), im = L.im ??= new Float32Array(n2);
    for (let m = 0; m < SLICES; m++) { if (!B.slice(m, re, im)) continue; const g = gateW(times[m]); for (let i = 0; i < n2; i++) { const v = re[i] * re[i] + im[i] * im[i]; D[i] += v; if (g > 1e-4) Gt[i] += g * v; } }
    if (!L.exp) L.exp = percentile(D, .998); L.k++; const w = 1 / Math.min(L.k, 200), F = new Float32Array(n2), Dn = new Float32Array(n2); for (let i = 0; i < n2; i++) { Dn[i] = Math.max(0, D[i] / L.exp * .86 + .006 * R.n()); F[i] = Math.max(0, Gt[i] * V[i] / kg * .92 + .022 * R.n() * Math.sqrt(.12 + Gt[i] * V[i] / kg)); L.mD[i] += (Dn[i] - L.mD[i]) * w; L.qD[i] += (Dn[i] * Dn[i] - L.qD[i]) * w; L.mG[i] += (F[i] - L.mG[i]) * w; L.qG[i] += (F[i] * F[i] - L.qG[i]) * w; }
    const sD = new Float32Array(n2), sG = new Float32Array(n2), wD = new Float32Array(n2), wG = new Float32Array(n2); for (let i = 0; i < n2; i++) { sD[i] = L.mD[i] > .012 ? L.qD[i] / (L.mD[i] ** 2) - 1 : 0; sG[i] = L.mG[i] > .05 ? L.qG[i] / (L.mG[i] ** 2) - 1 : 0; wD[i] = sD[i] * fade(.02, .10, L.mD[i]); wG[i] = sG[i] * fade(.06, .16, L.mG[i]); }
    const p = L.trace[1] * n + L.trace[0], msg = { type: 'live', id, n, frame: L.k, direct: u8(Dn), gated: u8(F), sigD: u8(wD, 1 / (L.binD?.[3] ?? 1)), sigG: u8(wG, 1 / (L.binD?.[3] ?? 1)), hD: hist(sD, L.binD, L.mD, .012), hG: hist(sG, L.binG, L.mG, .05), pD: Dn[p], pG: F[p] }; post(msg, [msg.direct.buffer, msg.gated.buffer, msg.sigD.buffer, msg.sigG.buffer]);
  } L.timer = setTimeout(() => loop(id), Math.max(4, 50 - (performance.now() - t0)));
}

const H = {
  still, live,
  gate: m => { if (!S) return; const o = { type: 'gate', id: m.id, n: S.n, ...gate(m.tau, m.width ?? PULSE) }; S.tau = m.tau; S.width = m.width ?? PULSE; post(o); },
  stop: () => { if (L) clearTimeout(L.timer); L = null; }, pause: m => { if (L) L.pause = m.on; }, rho: m => { if (L && Math.abs(L.rho - m.rho) > .001) { L.rho = m.rho; L.k = Math.min(L.k, 30); } },
  // the visitor's own picture: ordinary camera, time gate, small network
  own: async m => {
    still({ ...m, vig: .62, noise: .012, type: 'still' }); await loadNet(m.base); const g = normalise(half(gate(0, PULSE).rowG, S.n)), t = performance.now(), r = runNet(g, m.acts), ms = performance.now() - t, ref = half(S.refD, S.n);
    post({ type: 'own', id: m.id, gated128: u8(g), net: u8(r.out), acts: r.acts, qN: [psnr(r.out, ref), pcc(r.out, ref)], qG2: [psnr(g, ref), pcc(g, ref)], ms });
  }
};
self.onmessage = e => { Promise.resolve(H[e.data.type](e.data)).catch(err => post({ type: 'error', text: String(err?.stack ?? err) })); };
