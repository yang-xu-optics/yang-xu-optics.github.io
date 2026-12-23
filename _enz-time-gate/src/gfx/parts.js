// The things that stand on the optical table. Every part is built around the beam axis (local y = 0) and
// reaches down to the table top at local y = -H.
import {
  Group, Mesh, InstancedMesh, BufferGeometry, BoxGeometry, CylinderGeometry, LatheGeometry, PlaneGeometry, SphereGeometry, TubeGeometry, TorusGeometry, CatmullRomCurve3, Vector2, Vector3, Matrix4, Euler, Quaternion,
  MeshStandardMaterial, MeshPhysicalMaterial, ShaderMaterial, AdditiveBlending, DoubleSide, Color, BufferAttribute, MathUtils
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mats, lit, canvasTex, glowMat, COL, FONT, NOISE } from './materials.js';

export const H = 2.05;                                        // beam height above the table
export { BoxGeometry as BoxGeo } from 'three';

// collects simple shapes and merges them into one mesh per material
export class Kit {
  constructor() { this.m = new Map(); }
  add(mat, geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...r)), new Vector3(...s))); if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g); return this;
  }
  done(group = new Group(), { cast = true, receive = true } = {}) { for (const [mat, list] of this.m) { const me = new Mesh(mergeGeometries(list), mat); me.castShadow = cast && !mat.transparent; me.receiveShadow = receive && !mat.transparent; group.add(me); } return group; }
}
const cyl = (r, h, seg = 32, r2 = r) => new CylinderGeometry(r2, r, h, seg);
const rbox = (w, h, d, r = .06, s = 3) => new RoundedBoxGeometry(w, h, d, s, r);
const ring = (ri, ro, d, seg = 56) => { const b = .03; return new LatheGeometry([[ri, -d / 2], [ro - b, -d / 2], [ro, -d / 2 + b], [ro, d / 2 - b], [ro - b, d / 2], [ri, d / 2], [ri, -d / 2]].map(p => new Vector2(...p)), seg); };
const X90 = [0, 0, Math.PI / 2];                               // turns a y-axis shape so that it points along x

// post, holder and clamped foot under a part whose lowest point is at local y = y0
export function post(k, x = 0, z = 0, y0 = -1.2, foot = 0) {
  const M = mats(), top = y0, bot = -H, hold = Math.min(1.0, (top - bot) * .62);
  k.add(M.steel, cyl(.13, top - bot, 20), [x, (top + bot) / 2, z]).add(M.black, cyl(.235, hold, 24), [x, bot + hold / 2 + .1, z]).add(M.black, cyl(.36, .12, 28), [x, bot + .06, z])
    .add(M.dark, rbox(.42, .1, 1.05, .04), [x + Math.sin(foot) * .32, bot + .05, z + Math.cos(foot) * .32], [0, foot, 0]).add(M.steel, cyl(.085, .14, 6), [x + Math.sin(foot) * .62, bot + .13, z + Math.cos(foot) * .62])
    .add(M.brass, cyl(.05, .2, 10), [x + .27, bot + hold * .82, z], [0, 0, Math.PI / 2]);
  return k;
}

export function table(w = 46, d = 32, cx = 0, cz = -3) {
  const g = new Group(), n = 128, M = mats();
  const holes = (rough) => canvasTex(n, n, (c) => {
    c.fillStyle = rough ? '#8c8c8c' : '#3a4452'; c.fillRect(0, 0, n, n); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { const v = r(); c.fillStyle = rough ? `rgba(${v > .5 ? '255,255,255' : '0,0,0'},.05)` : `rgba(${v > .5 ? '190,210,240' : '0,0,0'},.035)`; c.fillRect(r() * n, r() * n, 1 + r() * 5, 1); }
    const q = c.createRadialGradient(n / 2, n / 2, 9, n / 2, n / 2, 19); q.addColorStop(0, rough ? '#fff' : '#05070a'); q.addColorStop(.62, rough ? '#fff' : '#0a0d12'); q.addColorStop(.78, rough ? '#3c3c3c' : '#6f7f95'); q.addColorStop(1, rough ? 'rgba(140,140,140,0)' : 'rgba(58,68,82,0)'); c.fillStyle = q; c.beginPath(); c.arc(n / 2, n / 2, 19, 0, 7); c.fill();
  }, { srgb: !rough, repeat: [w, d], aniso: 16 });
  const top = new Mesh(new PlaneGeometry(w, d), new MeshStandardMaterial({ color: '#3a4351', map: holes(false), roughnessMap: holes(true), roughness: .74, metalness: .5, envMapIntensity: .55, transparent: true, opacity: .9 })); top.rotation.x = -Math.PI / 2; top.position.set(cx, 0, cz); top.receiveShadow = true; top.renderOrder = -1; g.add(top); g.top = top;
  const k = new Kit(); for (const [a, b, x, z] of [[w + .16, .16, 0, d / 2], [w + .16, .16, 0, -d / 2], [.16, d + .16, w / 2, 0], [.16, d + .16, -w / 2, 0]]) k.add(M.dark, rbox(a, 1.5, b, .05), [cx + x, -.75, cz + z]); k.done(g, { cast: false }); return g;
}

export function laser(len = 5) {
  const M = mats(), k = new Kit(), g = new Group(), w = 2.7, h = 1.75;
  k.add(M.shell, rbox(w, h, len, .16, 4), [0, .05, -len / 2]).add(M.black, rbox(w + .02, .34, len + .02, .08), [0, -h / 2 + .14, -len / 2]);
  for (let i = 0; i < 9; i++) k.add(M.black, new BoxGeometry(.03, .72, .16), [w / 2 + .005, .18, -len * .34 - i * .26]);
  k.add(M.black, ring(.17, .42, .22), [0, 0, .06], [Math.PI / 2, 0, 0]).add(M.steel, ring(.15, .3, .1), [0, 0, .17], [Math.PI / 2, 0, 0]);
  for (const sx of [-1, 1]) for (const z of [-.6, -len + .6]) k.add(M.black, cyl(.2, H - h / 2 + .02, 18), [sx * (w / 2 - .42), -(H + h / 2) / 2 + .03, z]);
  k.done(g);
  const led = new Mesh(new SphereGeometry(.05, 12, 8), lit('#49ffa0', 2.2)); led.position.set(-w / 2 + .3, .55, .02); g.add(led);
  const lab = new Mesh(new PlaneGeometry(2.0, .5), new MeshStandardMaterial({ transparent: true, roughness: .6, metalness: .1, map: canvasTex(512, 128, (c, W, HH) => { c.fillStyle = '#10151d'; c.beginPath(); c.roundRect(4, 4, W - 8, HH - 8, 16); c.fill(); c.fillStyle = '#eaf1ff'; c.font = `600 44px ${FONT}`; c.textBaseline = 'middle'; c.fillText('OPA', 26, 46); c.fillStyle = '#ff7a55'; c.font = `500 28px ${FONT}`; c.fillText('1550 nm · 100 fs · 1 kHz', 26, 92); }) })); lab.rotation.x = -Math.PI / 2; lab.rotation.z = Math.PI / 2; lab.position.set(.1, h / 2 + .055, -len * .4); g.add(lab); return g;
}

// round mirror in a two-knob mount; the reflecting face looks along +x before the group is turned
export function mirror(r = .78) {
  const M = mats(), k = new Kit(), o = r * .62; k.add(M.black, ring(r + .01, r + .15, .26), [-.06, 0, 0], X90).add(M.mirror, cyl(r, .1, 56), [.01, 0, 0], X90).add(M.dark, cyl(r - .02, .06, 56), [-.1, 0, 0], X90).add(M.black, rbox(.14, o * 2 + .36, o * 2 + .36, .06), [-.36, 0, 0]);
  for (const [y, z] of [[o, -o], [-o, o]]) k.add(M.steel, cyl(.06, .46, 12), [-.5, y, z], X90).add(M.brass, cyl(.13, .22, 18), [-.76, y, z], X90);
  post(k, -.12, 0, -r - .1, Math.PI / 2); return k.done();
}
export function splitter() {
  const M = mats(), k = new Kit(), g = new Group(); k.add(M.black, rbox(1.5, .14, 1.5, .05), [0, -.72, 0]); post(k, 0, 0, -.76); k.done(g);
  const body = new Mesh(rbox(1.18, 1.18, 1.18, .03), M.glassBody), gl = new Mesh(rbox(1.18, 1.18, 1.18, .03), M.glassGlint); g.add(body, gl);
  const d = new Mesh(new PlaneGeometry(1.18 * Math.SQRT2, 1.16), new MeshStandardMaterial({ color: '#ffcf8a', metalness: .9, roughness: .1, transparent: true, opacity: .3, side: DoubleSide, depthWrite: false })); d.rotation.y = -Math.PI / 4; g.add(d); return g;
}
// translation stage with a roof mirror; `carriage` slides along x
export function delayStage(z0, z1) {
  const M = mats(), g = new Group(), k = new Kit(), zc = (z0 + z1) / 2, w = Math.abs(z1 - z0) + .9, L = 5.6;
  k.add(M.dark, rbox(L, .3, w, .06), [0, -H + .15, zc]).add(M.steel, rbox(L - .3, .1, .16, .03), [0, -H + .35, zc - w * .3]).add(M.steel, rbox(L - .3, .1, .16, .03), [0, -H + .35, zc + w * .3]).add(M.black, rbox(.3, .72, w * .92, .06), [L / 2 - .1, -H + .4, zc]).add(M.black, rbox(.3, .72, w * .92, .06), [-L / 2 + .1, -H + .4, zc]).add(M.steel, cyl(.08, L - .5, 14), [0, -H + .4, zc], X90).add(M.brass, cyl(.26, .5, 24), [L / 2 + .3, -H + .42, zc], X90).add(M.black, cyl(.3, .16, 24), [L / 2 + .58, -H + .42, zc], X90);
  for (let i = 0; i < 26; i++) k.add(M.steel, new BoxGeometry(.015, .005, i % 5 ? .1 : .2), [-L / 2 + .5 + i * .18, -H + .303, zc + w / 2 - .12]);
  k.done(g); const c = new Group(), q = new Kit(), s = Math.abs(z1 - z0) / 2 * Math.SQRT2 + .52;
  q.add(M.blue, rbox(1.5, .16, w * .86, .05), [-.2, -H + .5, zc]).add(M.black, rbox(.5, H - 1.2, .5, .05), [.1, -H + .55 + (H - 1.2) / 2, zc]).add(M.black, rbox(1.35, .14, w * .8, .05), [-.12, -.74, zc]);
  for (const sg of [-1, 1]) q.add(M.black, rbox(.14, 1.42, s + .1, .04), [.02 - (s / 2) * Math.SQRT1_2 + .1, 0, zc + sg * (s / 2) * Math.SQRT1_2 + sg * .05], [0, sg * Math.PI / 4, 0]).add(M.mirror, rbox(.05, 1.3, s, .01, 1), [-(s / 2) * Math.SQRT1_2 + .02, 0, zc + sg * (s / 2) * Math.SQRT1_2 - sg * .02], [0, sg * Math.PI / 4, 0]);
  q.done(c); g.add(c); g.carriage = c; return g;
}

export function lens(r = 1.12, thick = .5, accent = 'steel') {
  const M = mats(), g = new Group(), k = new Kit(), R = (r * r + thick * thick / 4) / thick, pts = [], N = 14; for (let i = 0; i <= N; i++) { const y = r * i / N; pts.push(new Vector2(y, Math.sqrt(R * R - y * y) - (R - thick / 2) + .03)); } for (let i = N; i >= 0; i--) { const y = r * i / N; pts.push(new Vector2(y, -(Math.sqrt(R * R - y * y) - (R - thick / 2) + .03))); }
  const geo = new LatheGeometry(pts, 56); geo.rotateZ(Math.PI / 2); g.add(new Mesh(geo, M.glassBody), new Mesh(geo, M.glassGlint));
  k.add(M.black, ring(r + .01, r + .2, .42), [0, 0, 0], X90).add(M[accent], ring(r + .195, r + .225, .12), [0, 0, 0], X90); post(k, 0, 0, -r - .16); k.done(g); return g;
}

// the object: a chrome-on-glass test chart whose bars are clear, or any drawing the visitor makes
export function chart(size = 2.24) {
  const M = mats(), g = new Group(), k = new Kit(), s = size + .34;
  for (const [w, h, y, z] of [[.3, .2, s / 2 + .06, 0], [.3, .2, -s / 2 - .06, 0]]) k.add(M.black, rbox(w, h, s + .32, .05), [0, y, z]); for (const z of [-1, 1]) k.add(M.black, rbox(.3, s + .3, .2, .05), [0, 0, z * (s / 2 + .06)]); post(k, 0, 0, -s / 2 - .1); k.done(g);
  const body = new Mesh(new BoxGeometry(.1, s, s), M.glassBody), glint = new Mesh(new BoxGeometry(.1, s, s), M.glassGlint); g.add(body, glint);
  const tex = canvasTex(512, 512, () => {}, { srgb: false }), chrome = new Mesh(new PlaneGeometry(size, size), new MeshStandardMaterial({ color: '#8d9db4', metalness: 1, roughness: .2, alphaMap: tex, transparent: true, side: DoubleSide })); chrome.rotation.y = -Math.PI / 2; chrome.position.x = -.06; g.add(chrome);
  const rim = new Mesh(ringPlane(size, s), new MeshStandardMaterial({ color: '#8d9db4', metalness: 1, roughness: .22, side: DoubleSide })); rim.rotation.y = -Math.PI / 2; rim.position.x = -.06; g.add(rim);
  // map: Float32Array n×n of what is clear (0…1), row 0 on top
  g.setMap = (map, n) => { tex.repaint((c, W) => { const im = c.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = 255 * (1 - map[i]); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } const t = document.createElement('canvas'); t.width = t.height = n; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, W, W); }); }; return g;
}
const ringPlane = (inner, outer) => { const a = inner / 2, b = outer / 2, q = []; const rect = (x0, y0, x1, y1) => q.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0); rect(-b, a, b, b); rect(-b, -b, b, -a); rect(-b, -a, -a, a); rect(a, -a, b, a); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(q), 3)); g.computeVertexNormals(); return g; };

// spiral phase plate: a disc whose thickness climbs with the angle, twice around for ℓ = 2
export function phasePlate(r = 1.14, l = 2) {
  const M = mats(), g = new Group(), k = new Kit(), NA = 180, NR = 10, pos = [], idx = []; const step = .2;
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const a = i / NA * Math.PI * 2, rr = r * (j / NR), u = (a / (2 * Math.PI) * l) % 1; pos.push(.08 + step * (i === NA ? 1 : u) * Math.min(1, j / 2), rr * Math.sin(a), -rr * Math.cos(a)); }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new MeshPhysicalMaterial({ color: '#7fb6ff', metalness: .05, roughness: .12, transparent: true, opacity: .42, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [200, 620], side: DoubleSide, depthWrite: false }); g.add(new Mesh(geo, mat));
  const back = new Mesh(cyl(r, .12, 56), M.glassGlint); back.rotation.z = Math.PI / 2; g.add(back); k.add(M.black, ring(r + .01, r + .2, .4), [0, 0, 0], X90).add(M.blue, ring(r + .195, r + .225, .12), [0, 0, 0], X90); post(k, 0, 0, -r - .16); k.done(g); return g;
}

// ground-glass diffuser; `grit` sets how coarse the surface looks
export function diffuser(grit = 600, r = 1.2) {
  const M = mats(), g = new Group(), k = new Kit(), coarse = grit < 1000;
  const tex = canvasTex(512, 512, (c, W) => { const im = c.createImageData(W, W); let s = grit; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < W * W; i++) { const v = 150 + 105 * rn(); im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } c.putImageData(im, 0, 0); c.globalAlpha = .5; for (let i = 0; i < (coarse ? 2600 : 900); i++) { const q = 1 + rn() * (coarse ? 5 : 2.4); c.fillStyle = rn() > .5 ? '#fff' : '#8b8f98'; c.beginPath(); c.ellipse(rn() * W, rn() * W, q, q * (.4 + rn() * .6), rn() * 3, 0, 7); c.fill(); } }, { srgb: false });
  const mat = new MeshStandardMaterial({ color: '#d7e3f5', transparent: true, opacity: coarse ? .62 : .46, roughness: .92, metalness: 0, map: tex, bumpMap: tex, bumpScale: coarse ? 2.2 : 1, side: DoubleSide, depthWrite: false }), disc = new Mesh(new CylinderGeometry(r, r, .12, 64), mat); disc.rotation.z = Math.PI / 2; g.add(disc); const gl = new Mesh(new CylinderGeometry(r, r, .13, 64), M.glassGlint); gl.rotation.z = Math.PI / 2; g.add(gl);
  // the disc lights up when the pulse goes through it
  const glow = new Mesh(new PlaneGeometry(2 * r, 2 * r), glowMat({ uniforms: { uA: { value: 0 }, uC: { value: new Color(COL.fog) }, uF: { value: coarse ? 34 : 70 } }, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: NOISE + 'varying vec2 v; uniform float uA, uF; uniform vec3 uC; void main(){ float r = length(v); if (r > 1. || uA < .002) discard; float n = vnoise(v * uF) * .6 + vnoise(v * uF * 2.3) * .4; vec3 c = mix(uC, vec3(1.), .35 * smoothstep(.5, .9, n)); gl_FragColor = vec4(c * uA * exp(-r * r * 2.2) * (.35 + 1.5 * n * n), 1.); }' })); glow.rotation.y = Math.PI / 2; glow.position.x = .08; g.add(glow); g.glow = glow.material.uniforms.uA; g.spin = a => { for (const d of [disc, gl, glow]) d.rotation.x = a; };
  k.add(M.black, ring(r + .01, r + .22, .4), [0, 0, 0], X90).add(coarse ? M.brass : M.steel, ring(r + .215, r + .245, .12), [0, 0, 0], X90); post(k, 0, 0, -r - .18); k.done(g); return g;
}

// glass tank with polystyrene beads in water; `step(dt)` keeps them in Brownian motion
export function tank(L = 1.7, S = 2.9, count = 420) {
  const M = mats(), g = new Group(), k = new Kit(), w = .09; k.add(M.black, rbox(L + .5, .16, S + .5, .05), [0, -S / 2 - .09, 0]); post(k, 0, 0, -S / 2 - .14); k.done(g);
  for (const [a, b, c, x, y, z] of [[w, S, S, -L / 2, 0, 0], [w, S, S, L / 2, 0, 0], [L, S, w, 0, 0, -S / 2], [L, S, w, 0, 0, S / 2], [L, w, S, 0, -S / 2, 0]]) { const q = new BoxGeometry(a, b, c), m1 = new Mesh(q, M.glassBody), m2 = new Mesh(q, M.glassGlint); m1.position.set(x, y, z); m2.position.set(x, y, z); g.add(m1, m2); }
  const top = S * .42, water = new Mesh(new PlaneGeometry(L - w, S - w), M.glassGlint); water.rotation.x = -Math.PI / 2; water.position.y = top; g.add(water);
  const beads = new InstancedMesh(new SphereGeometry(1, 12, 8), new MeshStandardMaterial({ color: '#8fa3c4', roughness: .4, metalness: 0, emissive: new Color(COL.fog), emissiveIntensity: 0 }), count), P = new Float32Array(count * 4); let s = 77; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647, m = new Matrix4();
  const lim = [L / 2 - .12, S / 2 - .12]; for (let i = 0; i < count; i++) { P[i * 4] = (rn() * 2 - 1) * lim[0]; P[i * 4 + 1] = -lim[1] + rn() * (top - .06 + lim[1]); P[i * 4 + 2] = (rn() * 2 - 1) * lim[1]; P[i * 4 + 3] = .022 + .026 * rn(); }
  const place = () => { for (let i = 0; i < count; i++) { const r = P[i * 4 + 3]; m.makeScale(r, r, r); m.setPosition(P[i * 4], P[i * 4 + 1], P[i * 4 + 2]); beads.setMatrixAt(i, m); } beads.instanceMatrix.needsUpdate = true; }; place(); beads.frustumCulled = false; g.add(beads);
  g.beads = beads; g.step = (dt, k = 1) => { const a = Math.sqrt(Math.min(dt, .05)) * .22 * k; for (let i = 0; i < count; i++) { for (let j = 0; j < 3; j++) P[i * 4 + j] += (rn() + rn() + rn() - 1.5) * a; const x = i * 4; P[x] = MathUtils.clamp(P[x], -lim[0], lim[0]); P[x + 1] = MathUtils.clamp(P[x + 1], -lim[1], top - .06); P[x + 2] = MathUtils.clamp(P[x + 2], -lim[1], lim[1]); } place(); };
  g.count = n => { beads.count = Math.min(count, n); }; g.size = [L, S, top]; return g;
}

// the ENZ film: a glass slide with a coat of ITO far thinner than the light's wavelength
export function film(s = 2.0) {
  const M = mats(), g = new Group(), k = new Kit(); for (const y of [-1, 1]) k.add(M.black, rbox(.24, .16, s + .34, .05), [-.05, y * (s / 2 + .08), 0]).add(M.black, rbox(.24, s + .3, .16, .05), [-.05, 0, y * (s / 2 + .08)]); post(k, -.05, 0, -s / 2 - .1); k.done(g);
  const glass = new BoxGeometry(.1, s, s), b = new Mesh(glass, M.glassBody); b.position.x = -.07; g.add(b);
  const coat = new Mesh(new BoxGeometry(.03, s, s), new MeshPhysicalMaterial({ color: '#1fa79a', metalness: .35, roughness: .3, specularIntensity: .5, transparent: true, opacity: .5, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [260, 540], emissive: new Color('#0d8f86'), emissiveIntensity: .22, side: DoubleSide, depthWrite: false })); coat.position.x = .01; g.add(coat); g.coat = coat.material;
  // the flash where the two pulses overlap, with a ring running outwards
  const fl = new Mesh(new PlaneGeometry(s * .98, s * .98), glowMat({ uniforms: { uA: { value: 0 }, uR: { value: 0 }, uIR: { value: 0 }, uC: { value: new Color(COL.green) }, uC2: { value: new Color(COL.gate) } }, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform float uA, uR, uIR; uniform vec3 uC, uC2; void main(){ float r = length(v), k = (r - uR) * 11.; float core = exp(-r * r * 60.), ring = exp(-k * k) * (1. - uR) * step(.001, uR); vec3 c = uC * (core * 3.2 * uA + ring * .9) + uC2 * exp(-r * r * 26.) * uIR * .9; gl_FragColor = vec4(c, 1.); }' })); fl.rotation.y = Math.PI / 2; fl.position.x = .04; g.add(fl); g.flash = fl.material.uniforms; return g;
}

export function camera(kind = 'cmos') {
  const M = mats(), g = new Group(), k = new Kit(), ir = kind === 'ir', w = ir ? 1.7 : 1.35, L = ir ? 2.0 : 1.35, col = ir ? M.blue : M.red;
  k.add(col, rbox(L, w, w, .1, 4), [L / 2 + .35, 0, 0]).add(M.black, rbox(.1, w * .92, w * .92, .04), [.34, 0, 0]).add(M.black, ring(.44, .66, .5), [.12, 0, 0], X90).add(M.steel, ring(.6, .69, .1), [-.06, 0, 0], X90).add(M.hole, cyl(.44, .02, 32), [.2, 0, 0], X90);
  if (ir) for (let i = 0; i < 8; i++) k.add(M.black, rbox(.07, w + .16, w + .16, .02, 1), [L * .42 + .3 + i * .17, 0, 0]); else k.add(M.black, rbox(.4, w + .04, w + .04, .06), [L + .12, 0, 0]);
  k.add(M.black, cyl(.12, .3, 14), [L + .5, -.2, 0], X90); post(k, L / 2 + .35, 0, -w / 2 - .02); k.done(g);
  const lens = new Mesh(new SphereGeometry(.5, 28, 10, 0, 7, 0, .9), M.glassGlint); lens.rotation.z = Math.PI / 2; lens.position.x = .42; g.add(lens);
  const led = new Mesh(new SphereGeometry(.045, 10, 8), lit(ir ? '#b48cff' : '#4dff83', 2.4)); led.position.set(L + .1, w / 2 + .02, w * .3); g.add(led); g.led = led.material; g.depth = L;
  const cable = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(L + .6, -.2, 0), new Vector3(L + 1.2, -.4, .1), new Vector3(L + 1.7, -1.5, .4), new Vector3(L + 2.6, -H + .08, .9), new Vector3(L + 4.4, -H + .08, .6), new Vector3(L + 7, -H + .08, 1.6)]), 48, .07, 8), M.black); cable.castShadow = true; g.add(cable); return g;
}
export function dump() { const M = mats(), k = new Kit(); k.add(M.black, cyl(.62, 1.0, 36), [.5, 0, 0], X90).add(M.steel, ring(.4, .64, .08), [-.02, 0, 0], X90).add(M.hole, cyl(.4, .02, 32), [.0, 0, 0], X90); for (let i = 0; i < 5; i++) k.add(M.dark, ring(.6, .72, .06), [.24 + i * .17, 0, 0], X90); post(k, .5, 0, -.6); return k.done(); }

// ------------------------------------------------------------------------------------------- floating screens
const RAMP = { violet: ['#000004', '#2a1470', '#7a4bff', '#c8b0ff', '#ffffff'], green: ['#000201', '#04401a', '#18d653', '#b6ffc9', '#ffffff'], cyan: ['#000204', '#07394f', '#22bfe6', '#b5f1ff', '#ffffff'], grey: ['#000000', '#3b3f46', '#878d97', '#cfd4dc', '#ffffff'] };
export const rampStops = RAMP;
export const SCREENS = []; // every floating screen, whether it is shown or not
export function screen(size = 4.2, ramp = 'violet', title = '', sub = '') {
  const g = new Group(), u = { uTex: { value: null }, uTex2: { value: null }, uMix: { value: 0 }, uOn: { value: 1 }, uGain: { value: 1 }, uTime: { value: 0 }, uC: { value: RAMP[ramp].map(c => new Color(c)) }, uEdge: { value: new Color(RAMP[ramp][2]) }, uFlash: { value: 0 }, uIn: { value: 1 } }; // uOn: brightness of the picture, uIn: the whole screen fades in
  const m = new ShaderMaterial({ uniforms: u, transparent: true, side: DoubleSide, fog: false, vertexShader: 'varying vec2 vUv; varying float vY; void main(){ vUv = uv; vY = (modelMatrix * vec4(position, 1.)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`varying vec2 vUv; varying float vY; uniform sampler2D uTex, uTex2; uniform float uMix, uOn, uGain, uTime, uFlash, uIn; uniform vec3 uC[5]; uniform vec3 uEdge;
      vec3 ramp(float v){ v = clamp(v, 0., 1.) * 4.; vec3 c = mix(uC[0], uC[1], clamp(v, 0., 1.)); c = mix(c, uC[2], clamp(v - 1., 0., 1.)); c = mix(c, uC[3], clamp(v - 2., 0., 1.)); return mix(c, uC[4], clamp(v - 3., 0., 1.)); }
      void main(){ vec2 p = vUv; vec2 q = vec2(p.x, 1. - p.y); float v = mix(texture2D(uTex, q).r, texture2D(uTex2, q).r, uMix) * uGain; v = pow(clamp(v, 0., 1.), .85);
        vec3 c = ramp(v * uOn) * .93; vec2 e = min(p, 1. - p); float ed = min(e.x, e.y); c += uEdge * (.9 * (1. - smoothstep(.002, .007, ed)) + .08 * exp(-ed * 26.)); c *= .955 + .045 * sin(p.y * 620.); c += uEdge * uFlash * .25; c *= vY < 0. ? .72 * exp(min(0., vY + 3.) * .34) : 1.; /* reflection in the table: fades with the distance */ gl_FragColor = vec4(c, mix(.78, .97, clamp(v * 2., 0., 1.)) * uIn); }` });
  const pl = new Mesh(new PlaneGeometry(size, size), m); pl.renderOrder = 3; g.add(pl); g.u = u; g.plane = pl;
  const tag = canvasTex(1024, 150, () => {}, {}), tm = new Mesh(new PlaneGeometry(size, size * 150 / 1024), glowMat({ uniforms: { t: { value: tag }, a: u.uIn }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float a; void main(){ vec4 c = texture2D(t, v); gl_FragColor = vec4(c.rgb * c.a * a, 1.); }' })); g.add(tm); g.tag = tm; const text = ['', '']; g.up = 0;
  // title above the picture. k > 1 enlarges it for small windows; from 1.3 on the second line is left out
  g.tagScale = (k = 1) => { const one = k > 1.3; if (one !== g.one) { g.one = one; g.label(...text); } tm.scale.set(k, k, 1); tm.position.set(size * (k - 1) / 2, size / 2 + size * 150 / 2048 * k + .06 + g.up - (one ? size * .02 * k : 0), 0); };
  g.label = (a, b) => { text[0] = a; text[1] = b; tag.repaint(c => { c.textBaseline = 'alphabetic'; c.fillStyle = '#f2f6ff'; c.font = `600 62px ${FONT}`; c.fillText(a, 8, g.one ? 118 : 66); if (g.one) return; c.fillStyle = RAMP[ramp][3]; c.font = `500 42px ${FONT}`; c.fillText(b, 8, 124); }); }; g.label(title, sub); g.tagScale();
  // the area it takes up in the window, title included; null when it is hidden
  g.area = stage => { for (let o = g; o; o = o.parent) if (!o.visible) return null; const s = size / 2, top = tm.position.y + size * 150 / 2048 * tm.scale.y, r = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; for (const [x, y] of [[-s, -s], [s, -s], [-s, top], [s, top]]) { const p = stage.project(corner.set(x, y, 0).applyMatrix4(g.matrixWorld), spot); r.x0 = Math.min(r.x0, p.x); r.x1 = Math.max(r.x1, p.x); r.y0 = Math.min(r.y0, p.y); r.y1 = Math.max(r.y1, p.y); } return r; };
  // the faint cone of light that carries the picture from the camera up to its screen
  const cone = new Mesh(new BufferGeometry(), glowMat({ uniforms: { uC: { value: new Color(RAMP[ramp][2]) }, uA: { value: .5 }, uIn: u.uIn }, vertexShader: 'attribute float k; varying float vK; void main(){ vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vK; uniform vec3 uC; uniform float uA, uIn; void main(){ gl_FragColor = vec4(uC * uA * uIn * .085 * (1. - vK * .55), 1.); }' })); cone.frustumCulled = false; g.cone = cone;
  g.link = (from, parent) => { g.updateMatrixWorld(true); const s = size / 2, c = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(g.matrixWorld)), p = [], k = []; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; p.push(...from.toArray(), ...a.toArray(), ...b.toArray()); k.push(0, 1, 1); } cone.geometry.dispose(); cone.geometry = new BufferGeometry(); cone.geometry.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); cone.geometry.setAttribute('k', new BufferAttribute(new Float32Array(k), 1)); parent.add(cone); };
  SCREENS.push(g); return g;
}
const corner = new Vector3(), spot = {};
