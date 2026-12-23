// Test objects drawn as plain arrays (no canvas needed, so that the worker and the tests can use them).
import { TAU } from './optics.js';

const S = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const segDist = (x, y, [ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
// strokes of a few digits in a 1 × 1.6 box, y down
const DIGIT = {
  '2': [[0, .35, .12, .1], [.12, .1, .5, 0], [.5, 0, .88, .1], [.88, .1, 1, .4], [1, .4, .85, .72], [.85, .72, 0, 1.6], [0, 1.6, 1, 1.6]],
  '1': [[.2, .3, .55, 0], [.55, 0, .55, 1.6]],
  '3': [[0, .1, .5, 0], [.5, 0, 1, .4], [1, .4, .5, .75], [.5, .75, 1, 1.15], [1, 1.15, .5, 1.6], [.5, 1.6, 0, 1.5]]
};
// a list of rectangles [x0,y0,x1,y1] and strokes {d:[segments], w} in picture units (0…1, y down)
export function draw(n, rects, strokes = [], soft = 1.2) {
  const out = new Float32Array(n * n), e = soft / n;
  for (const [x0, y0, x1, y1] of rects) for (let j = Math.max(0, Math.floor((y0 - 2 * e) * n)); j < Math.min(n, Math.ceil((y1 + 2 * e) * n)); j++) for (let i = Math.max(0, Math.floor((x0 - 2 * e) * n)); i < Math.min(n, Math.ceil((x1 + 2 * e) * n)); i++) {
    const x = (i + .5) / n, y = (j + .5) / n, v = S(-e, e, x - x0) * S(-e, e, x1 - x) * S(-e, e, y - y0) * S(-e, e, y1 - y); if (v > out[j * n + i]) out[j * n + i] = v;
  }
  for (const { d, w } of strokes) for (const s of d) {
    const bx0 = Math.min(s[0], s[2]) - w - 2 * e, bx1 = Math.max(s[0], s[2]) + w + 2 * e, by0 = Math.min(s[1], s[3]) - w - 2 * e, by1 = Math.max(s[1], s[3]) + w + 2 * e;
    for (let j = Math.max(0, Math.floor(by0 * n)); j < Math.min(n, Math.ceil(by1 * n)); j++) for (let i = Math.max(0, Math.floor(bx0 * n)); i < Math.min(n, Math.ceil(bx1 * n)); i++) { const v = S(w + e, w - e, segDist((i + .5) / n, (j + .5) / n, s)); if (v > out[j * n + i]) out[j * n + i] = v; }
  }
  return out;
}
export const digit = (c, x, y, h) => DIGIT[c].map(([a, b, p, q]) => [x + a * h / 1.6, y + b * h / 1.6, x + p * h / 1.6, y + q * h / 1.6]);

// one element of a USAF-1951 style chart: three horizontal and three vertical bars, each five times as long as it is wide
export function bars(cx, cy, w, vertical = true) {
  const L = 5 * w, r = []; for (let k = -1; k <= 1; k++) r.push([cx - L / 2, cy + 2 * k * w - w / 2, cx + L / 2, cy + 2 * k * w + w / 2]);
  if (vertical) for (let k = -1; k <= 1; k++) r.push([cx + 7 * w + 2 * k * w - w / 2, cy - L / 2, cx + 7 * w + 2 * k * w + w / 2, cy + L / 2]);
  return r;
}
// the object of the imaging experiment: group 2, element 2 in the middle (bars ≈ 111 µm wide), its neighbours around it
export function usaf(n) {
  const w = .0555, cx = .455, cy = .5;                      // the picture is 2 mm wide
  const rects = [...bars(cx, cy, w), ...bars(cx - .015, .085, w * 1.1225), ...bars(cx + .012, .905, w / 1.1225)];
  const strokes = [{ d: digit('2', .115, cy - .055, .11), w: .0095 }, { d: digit('1', .13, .03, .11), w: .0095 }, { d: digit('3', .115, .86, .1), w: .0095 }];
  return draw(n, rects, strokes);
}
// a beam with a twisted wavefront: amplitude of a ring, phase ℓ·φ
export function vortex(n, l, w = .2) {
  const amp = new Float32Array(n * n), ph = new Float32Array(n * n), c = n / 2 - .5, a = Math.abs(l), peak = a ? Math.pow(a / 2, a / 2) * Math.exp(-a / 2) : 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i - c) / n, y = (j - c) / n, r = Math.hypot(x, y) / w; amp[j * n + i] = Math.pow(r, a) * Math.exp(-r * r) / peak; ph[j * n + i] = l * Math.atan2(-y, x); }
  return { amp, ph };
}
// illumination of the object: a wide, slightly uneven laser beam
export function illuminate(a, n, w = 1.15) { const o = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) / n * 2 - 1, y = (j + .5) / n * 2 - 1; o[j * n + i] = a[j * n + i] * Math.exp(-(x * x + y * y) / (w * w * 2)); } return o; }
export { TAU };
