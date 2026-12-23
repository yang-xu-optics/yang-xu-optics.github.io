// The small U-Net of this page (training/train_toy_unet.py), run in plain JavaScript.
// 96,665 parameters and 128 × 128 pixels: a toy next to DeepTimeGate's 124 million, but the same idea.
let W = null, loading = null;
export const loadNet = base => loading ??= (async () => {
  const [man, bin] = await Promise.all([fetch(base + 'toy-unet.json').then(r => r.json()), fetch(base + 'toy-unet.bin').then(r => r.arrayBuffer())]), q = new Int8Array(bin); W = { size: man.size };
  for (const l of man.layers) { const per = l.inp * l.k * l.k, w = new Float32Array(l.out * per); for (let o = 0; o < l.out; o++) for (let i = 0; i < per; i++) w[o * per + i] = q[l.at + o * per + i] * l.scale[o]; W[l.name] = { ...l, w, b: Float32Array.from(l.bias) }; } return W;
})();
const leaky = true;
function conv(x, c, n, L, act = leaky) {
  const { out: O, k, w, b } = L, n2 = n * n, y = new Float32Array(O * n2);
  for (let o = 0; o < O; o++) {
    const yo = y.subarray(o * n2, (o + 1) * n2); yo.fill(b[o]);
    for (let i = 0; i < c; i++) {
      const xi = x.subarray(i * n2, (i + 1) * n2), p = (o * c + i) * k * k; if (k === 1) { const a = w[p]; for (let j = 0; j < n2; j++) yo[j] += a * xi[j]; continue; }
      const a0 = w[p], a1 = w[p + 1], a2 = w[p + 2], a3 = w[p + 3], a4 = w[p + 4], a5 = w[p + 5], a6 = w[p + 6], a7 = w[p + 7], a8 = w[p + 8];
      for (let r = 0; r < n; r++) {
        const m = r * n, u = r > 0 ? m - n : -1, d = r < n - 1 ? m + n : -1;
        if (u >= 0 && d >= 0) { yo[m] += a1 * xi[u] + a2 * xi[u + 1] + a4 * xi[m] + a5 * xi[m + 1] + a7 * xi[d] + a8 * xi[d + 1]; for (let s = 1; s < n - 1; s++) yo[m + s] += a0 * xi[u + s - 1] + a1 * xi[u + s] + a2 * xi[u + s + 1] + a3 * xi[m + s - 1] + a4 * xi[m + s] + a5 * xi[m + s + 1] + a6 * xi[d + s - 1] + a7 * xi[d + s] + a8 * xi[d + s + 1]; const e = n - 1; yo[m + e] += a0 * xi[u + e - 1] + a1 * xi[u + e] + a3 * xi[m + e - 1] + a4 * xi[m + e] + a6 * xi[d + e - 1] + a7 * xi[d + e]; }
        else for (let s = 0; s < n; s++) { let v = a4 * xi[m + s]; const l = s > 0, h = s < n - 1; if (l) v += a3 * xi[m + s - 1]; if (h) v += a5 * xi[m + s + 1]; if (u >= 0) { v += a1 * xi[u + s]; if (l) v += a0 * xi[u + s - 1]; if (h) v += a2 * xi[u + s + 1]; } if (d >= 0) { v += a7 * xi[d + s]; if (l) v += a6 * xi[d + s - 1]; if (h) v += a8 * xi[d + s + 1]; } yo[m + s] += v; }
      }
    }
    if (act) for (let j = 0; j < n2; j++) if (yo[j] < 0) yo[j] *= .1;
  } return y;
}
const pool = (x, c, n) => { const m = n / 2, y = new Float32Array(c * m * m); for (let i = 0; i < c; i++) for (let r = 0; r < m; r++) for (let s = 0; s < m; s++) { const p = i * n * n + 2 * r * n + 2 * s; y[i * m * m + r * m + s] = (x[p] + x[p + 1] + x[p + n] + x[p + n + 1]) / 4; } return y; };
const upcat = (x, c, m, z, cz) => { const n = 2 * m, n2 = n * n, y = new Float32Array((c + cz) * n2); for (let i = 0; i < c; i++) for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) y[i * n2 + r * n + s] = x[i * m * m + (r >> 1) * m + (s >> 1)]; y.set(z, c * n2); return y; };
// img: Float32Array 128 × 128 (0…1). `keep`: also return the feature maps of every stage (for the 3D network)
export function runNet(img, keep = false) {
  const n = W.size, n2 = n * n, x = new Float32Array(2 * n2); for (let i = 0; i < n2; i++) { x[i] = Math.sqrt(Math.max(0, img[i])); const u = (i % n + .5) / n * 2 - 1, v = ((i / n | 0) + .5) / n * 2 - 1; x[n2 + i] = (u * u + v * v) / 2; }
  const two = (nm, x, c, n) => conv(conv(x, c, n, W[nm + 'a']), W[nm + 'a'].out, n, W[nm + 'b']); const [c0, c1, c2, c3] = [W.e0a.out, W.e1a.out, W.e2a.out, W.ba.out];
  const e0 = two('e0', x, 2, n), e1 = two('e1', pool(e0, c0, n), c0, n / 2), e2 = two('e2', pool(e1, c1, n / 2), c1, n / 4), b = two('b', pool(e2, c2, n / 4), c2, n / 8);
  const d2 = two('d2', upcat(b, c3, n / 8, e2, c2), c3 + c2, n / 4), d1 = two('d1', upcat(d2, c2, n / 4, e1, c1), c2 + c1, n / 2), d0 = two('d0', upcat(d1, c1, n / 2, e0, c0), c1 + c0, n), o = conv(d0, c0, n, W.out, false); for (let i = 0; i < n2; i++) o[i] = 1 / (1 + Math.exp(-o[i]));
  return { out: o, acts: keep ? [[e0, c0, n], [e1, c1, n / 2], [e2, c2, n / 4], [b, c3, n / 8], [d2, c2, n / 4], [d1, c1, n / 2], [d0, c0, n]] : null };
}
