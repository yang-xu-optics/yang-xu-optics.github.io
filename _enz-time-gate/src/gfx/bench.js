// The experiment on the table: layout, the light travelling through it, and what the two cameras show.
import { Group, Vector3, Points, Mesh, MeshBasicMaterial } from 'three';
import * as P from './parts.js';
import { H } from './parts.js';
import { Train, guide, Fog, Paths, Spill, Dust, Helix, Twins, K, tex2, tex3 } from './light.js';
import { COL } from './materials.js';
import { SCAT, scatOf, SLICES, times, pulseI, arrival, gateW, PULSE } from '../optics.js';
import { smooth, clamp } from './stage.js';

// crossing angle of the two beams, drawn much larger than in the laboratory. Momentum conservation puts the
// upconverted beam (2 gate photons + 1 signal photon) at two thirds of it.
export const TH = 36 * Math.PI / 180;
const at = (r, a) => new Vector3(r * Math.cos(a), H, r * Math.sin(a));
export const G = { xL: -10.6, zLaser: -8.4, zBS: -6.8, zRet: -5.3, xObj: -8.0, xPh: -9.15, xSc: -5.9, xL1: -2.9, xL2: 2.9, xIR: 7.3, rL3: 4.6, rCM: 8.3, rLG: 4.4, rDump: 6.4, aS: TH * 2 / 3, aS2: TH / 3 };
G.rM3 = -G.zRet / Math.sin(TH); G.xM3 = -G.rM3 * Math.cos(TH);
G.sFilm = -G.zLaser - G.xL;                                    // path of the signal: laser → mirror → film
const toBS = G.zBS - G.zLaser;
// position of the delay stage for a given delay, from equal path lengths in both arms
export const stageX = tau => ((G.sFilm + tau * K) - (toBS - G.xL + (G.zRet - G.zBS) - G.xM3 + G.rM3)) / 2;
export const T_END = G.sFilm + G.xIR + 6.4;

const Y = new Vector3(0, 1, 0), TOP = { laser: [0, 1.0, -2.2], splitter: [0, .7, 0], m1: [0, 1.3, 0], chart: [0, 1.45, 0], phase: [0, 1.4, 0], tank: [0, 1.5, 0], d600: [0, 1.45, 0], d1500: [0, 1.45, 0], l1: [0, 1.4, 0], film: [0, 1.25, 0], l2: [0, 1.4, 0], ir: [1.2, 1.0, 0], stage: [.4, .75, (G.zBS + G.zRet) / 2], m3: [0, 1.0, 0], lg: [0, 1.15, 0], l3: [0, 1.15, 0], cmos: [.9, .8, 0], dump: [.5, .75, 0] };
export const LAYOUT = {
  two: { A: { p: [3.9, 7.0, -7.6], ry: -.5, s: 1.3, t: ['Ordinary camera', 'infrared, 1550 nm'] }, B: { p: [11.4, 6.6, -1.2], ry: -.62, s: 1.3, t: ['Behind the time gate', 'green, 517 nm'] } }
};
export class BenchScene {
  constructor(stage) {
    this.stage = stage; const root = this.root = new Group(); stage.scene.add(root); const parts = this.parts = {}, put = (name, g, x, z, ry = 0) => { g.position.set(x, H, z); g.rotation.y = ry; root.add(g); parts[name] = g; return g; };
    put('laser', P.laser(), G.xL, G.zLaser - .25); put('splitter', P.splitter(), G.xL, G.zBS); put('expA', P.lens(.56, .34), G.xL, -4.9, Math.PI / 2); put('expB', P.lens(1.14, .46), G.xL, -2.6, Math.PI / 2); put('m1', P.mirror(1.12), G.xL, 0, Math.PI / 4);
    put('chart', P.chart(), G.xObj, 0); put('phase', P.phasePlate(), G.xPh, 0); parts.phase.visible = false;
    put('d600', P.diffuser(600), G.xSc + .55, 0); put('d1500', P.diffuser(1500), G.xSc - .55, 0); put('tank', P.tank(), G.xSc, 0);
    put('l1', P.lens(1.14, .56), G.xL1, 0); put('film', P.film(), 0, 0); put('l2', P.lens(1.14, .56), G.xL2, 0); put('ir', P.camera('ir'), G.xIR, 0);
    put('stage', P.delayStage(G.zBS, G.zRet), stageX(0), 0); parts.stage.position.x = stageX(0) + .55; put('m3', P.mirror(.8), G.xM3, G.zRet, -TH / 2);
    const lg = at(-G.rLG, TH), l3 = at(G.rL3, G.aS), cm = at(G.rCM, G.aS), du = at(G.rDump, TH);
    put('lg', P.lens(.92, .44), lg.x, lg.z, -TH); put('l3', P.lens(.92, .46), l3.x, l3.z, -G.aS); put('cmos', P.camera('cmos'), cm.x, cm.z, -G.aS); put('dump', P.dump(), du.x, du.z, -TH);

    // screens above the two cameras, and a few more that only some views use
    const scr = this.screens = { A: P.screen(4.3, 'violet', 'Ordinary camera', 'infrared, 1550 nm'), B: P.screen(4.3, 'green', 'Behind the time gate', 'green, 517 nm'), O: P.screen(4.3, 'grey', 'The object', 'what is really there'), C: P.screen(4.3, 'violet', '', ''), D: P.screen(4.3, 'green', '', ''), N: P.screen(4.3, 'cyan', 'After the small network', 'running in your browser') };
    for (const q of Object.values(scr)) { root.add(q, q.cone); q.visible = q.cone.visible = false; q.born = 0; q.lit = Infinity; } this.placeScreens();

    // light
    const V = (x, z) => new Vector3(x, H, z), O = V(0, 0), g = this.guides = new Group(), add = m => { g.add(m); return m; }; root.add(g); const cS = '#ff4a2a', cG = COL.gate, cF = COL.green;
    add(guide(V(G.xL, G.zLaser), V(G.xL, -4.9), .3, .3, cS, .32)); add(guide(V(G.xL, -4.9), V(G.xL, -2.6), .3, .95, cS, .2)); add(guide(V(G.xL, -2.6), V(G.xL, 0), .95, .95, cS, .14)); add(guide(V(G.xL, 0), V(G.xSc, 0), .95, .95, cS, .14));
    this.gAfter = [add(guide(V(G.xSc, 0), V(G.xL1, 0), .95, .95, cS, .12)), add(guide(V(G.xL1, 0), O, .95, .03, cS, .22)), add(guide(O, V(G.xL2, 0), .03, .95, cS, .2)), add(guide(V(G.xL2, 0), V(G.xIR, 0), .95, .4, cS, .16))];
    this.gGate = [add(guide(V(G.xL, G.zBS), V(0, G.zBS), .26, .26, cG, .3)), add(guide(V(0, G.zBS), V(0, G.zRet), .26, .26, cG, .3)), add(guide(V(0, G.zRet), V(G.xM3, G.zRet), .26, .26, cG, .3)), add(guide(at(-G.rM3, TH), at(-G.rLG, TH), .26, .3, cG, .3)), add(guide(at(-G.rLG, TH), O, .3, .16, cG, .34)), add(guide(O, at(G.rDump, TH), .16, .44, cG, .22))];
    this.gGreen = [add(guide(O, at(G.rL3, G.aS), .02, .44, cF, .5)), add(guide(at(G.rL3, G.aS), at(G.rCM, G.aS), .44, .24, cF, .44)), add(guide(O, at(3.1, G.aS2), .015, .22, cF, .2))]; this.gGreen[2].u.uEnd.value = 1;

    const tr = this.trains = {}, train = (n, o) => { const t = new Train(o); root.add(t.mesh); return (tr[n] = t); }, X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
    const tank = [G.xSc - .85, G.xSc + .85];
    train('s1', { origin: V(G.xL, G.zLaser), dir: Z, win: [0, -G.zLaser], s0: 0, knots: [[0, .36], [3.5, .36], [5.8, 1.0], [9, 1.0]], power: .8, count: 7 });
    train('s2', { origin: O, dir: X, win: [G.xL, G.xIR + .1], s0: G.sFilm, knots: [[G.xL, 1.06], [G.xL1, 1.06], [0, .04], [G.xL2, 1.06], [G.xIR, .42]], objX: G.xObj, scat: tank });
    train('g1', { origin: V(G.xL, G.zBS), dir: X, win: [0, 5], s0: toBS, knots: [[0, .34]], color: COL.gate, count: 7, power: .95 });
    train('g2', { origin: V(0, G.zBS), dir: Z, win: [0, G.zRet - G.zBS], s0: 0, knots: [[0, .34]], color: COL.gate, count: 7, power: .95 });
    train('g3', { origin: V(0, G.zRet), dir: new Vector3(-1, 0, 0), win: [0, 5], s0: 0, knots: [[0, .34]], color: COL.gate, count: 7, power: .95 });
    train('g4', { origin: O, dir: at(1, TH).setY(0), win: [-G.rM3, G.rDump], s0: 0, knots: [[-G.rM3, .34], [-G.rLG, .38], [0, .2], [G.rDump, .6]], color: COL.gate, count: 7, power: .95 });
    train('f1', { origin: O, dir: at(1, G.aS).setY(0), win: [0, G.rCM + .05], s0: G.sFilm, knots: [[0, .03], [G.rL3, .6], [G.rCM, .34]], color: COL.green, count: 7, power: 1.5, fat: .9 }); tr.f1.u.uImg.value = 1;
    train('f2', { origin: O, dir: at(1, G.aS2).setY(0), win: [0, 3.1], s0: G.sFilm, knots: [[0, .03], [3.1, .34]], color: COL.green, count: 5, power: .4, fat: .9 }); tr.f2.u.uImg.value = 1; tr.f2.u.uFar.value = 1;
    for (const n of ['s1', 'g1', 'g2', 'g3', 'g4', 'f1', 'f2']) { const t = tr[n], c = t.t.count; for (let i = 0; i < c; i++) t.t.array[i] = (i - (c - 1) / 2) * 42; }
    this.fog = new Fog(...parts.tank.size); parts.tank.add(this.fog.mesh); this.paths = new Paths(1.7); parts.tank.add(this.paths.mesh);
    this.spill = { signal: new Spill('#ff4a2a', 6), gate: new Spill('#ff9a2a', 4.4), fog: new Spill(COL.fog, 9), green: new Spill(COL.green, 6) }; for (const s of Object.values(this.spill)) root.add(s.mesh);
    const du2 = new Dust(); this.dust = du2; root.add(new Points(du2.g, du2.mat));

    // wavefronts of the twisted beam (drawn as a standing ribbon so that the eye can follow the turn)
    const hx = this.helix = [new Helix({ a: V(G.xPh + .25, 0), b: V(G.xSc - .95, 0), r0: .95, r1: .95, lambda: .62, color: '#ff5a3c', power: .62 }), new Helix({ a: O.clone().addScaledVector(at(1, G.aS).setY(0), .3), b: at(G.rCM - .1, G.aS), r0: .06, r1: .62, lambda: .62 / 3, color: COL.green, power: .5, seg: 44 })]; for (const h of hx) { root.add(h.mesh); h.mesh.visible = false; }

    this.twins = new Twins(stage.scene, [...Object.values(tr).map(t => t.mesh), ...g.children, ...Object.values(scr).map(q => q.plane), hx[1].mesh, this.paths.mesh, this.fog.mesh]); // the ribbon near the edge of the table has no mirror image: it would run into the legend

    // boxes that can be clicked
    this.pick = []; const box = (name, w, h, d, dx = 0, dy = -.2) => { const m = new Mesh(new P.BoxGeo(w, h, d), new MeshBasicMaterial({ visible: false })); m.position.set(dx, dy, 0); m.userData.part = name; parts[name].add(m); this.pick.push(m); };
    box('laser', 2.8, 2.2, 5.2); this.pick.at(-1).position.z = -2.5; box('splitter', 1.6, 2, 1.6); box('m1', 1.4, 3, 2.6); box('chart', .7, 3.2, 3); box('phase', .7, 3, 3); box('tank', 1.9, 3.4, 3.1); box('d600', .6, 3.2, 2.9); box('d1500', .6, 3.2, 2.9); box('l1', .7, 3, 2.8); box('film', .6, 3, 2.6); box('ir', 3, 2.4, 2, 1.2); box('stage', 5.8, 2.6, 2.6, 0, -.6); this.pick.at(-1).position.z = (G.zBS + G.zRet) / 2; box('m3', 1.2, 2.6, 2); box('lg', .7, 2.8, 2.4); box('l3', .7, 2.8, 2.4); box('cmos', 2.4, 2.2, 1.7, .9); box('dump', 1.4, 2, 1.5, .5);

    this.tau = 0; this.T = 0; this.blank = tex2(new Uint8Array(4), 2); for (const s of Object.values(scr)) { s.u.uTex.value = this.blank; s.u.uTex2.value = this.blank; } for (const t of Object.values(tr)) t.u.uObj.value = this.blank;
    this.setDelay(0); this.setScatterer('fog'); stage.shadows();
  }
  // what: { A: { p: [x, y, z], ry, s, t: [title, sub], from }, … }; screens that are not named disappear
  placeScreens(what = LAYOUT.two) {
    const cm = at(G.rCM + 1.1, G.aS), src = { A: new Vector3(G.xIR + 1.3, H + .85, 0), B: new Vector3(cm.x, H + .7, cm.z), O: new Vector3(G.xObj, H + 1.35, 0) }; this.layout = what;
    for (const [k, q] of Object.entries(this.screens)) { const w = what[k]; if (w && !q.visible) q.born = performance.now(); q.visible = q.cone.visible = !!w; if (!w) continue; q.position.set(...w.p); q.rotation.set(w.rx ?? 0, w.ry ?? 0, 0); q.scale.setScalar(w.s ?? 1); if (w.t) q.label(...w.t); q.tagScale(w.k); const from = w.from === null ? null : src[w.from ?? k]; if (from) q.link(from, this.root); else q.cone.visible = false; }
  }
  // A new view: frames and titles fade in at their new place, each picture as soon as there is a new one. Without this the
  // pictures of the last view would show up under the new titles until the wave model has answered.
  arrive() { const now = performance.now(); for (const q of Object.values(this.screens)) { q.born = now; q.lit = Infinity; q.u.uTex.value = q.u.uTex2.value = this.blank; } }
  fill(q, tex) { q.u.uTex.value = tex; if (q.lit === Infinity) q.lit = performance.now(); }
  // gate delay in fs: moves the stage and the gate pulses
  setDelay(tau) {
    this.tau = tau; const x = stageX(tau), c = this.parts.stage.carriage; c.position.x = x - this.parts.stage.position.x; const tr = this.trains, s1 = toBS + x - G.xL, s2 = s1 + G.zRet - G.zBS, s3 = s2 + x - G.xM3;
    tr.g1.u.uWin.value.set(0, x - G.xL); tr.g2.mesh.position.x = tr.g3.mesh.position.x = x; tr.g2.s0 = s1; tr.g3.s0 = s2; tr.g3.u.uWin.value.set(0, x - G.xM3); tr.g4.s0 = s3 + G.rM3; tr.f1.s0 = tr.f2.s0 = G.sFilm + tau * K;
    const [a, b, d] = this.gGate, V = (x, z) => new Vector3(x, H, z); a.u.B.value.copy(V(x, G.zBS)); b.u.A.value.copy(V(x, G.zBS)); b.u.B.value.copy(V(x, G.zRet)); d.u.A.value.copy(V(x, G.zRet)); this.moved = true; this._overlap();
  }
  setSample(kind) { const tw = kind === 'phase'; if (tw && this.sample !== kind) this.wound = performance.now(); this.sample = kind; this.parts.chart.visible = !tw; this.parts.phase.visible = tw; for (const h of this.helix) h.mesh.visible = tw; this.trains.s2.u.uObjX.value = tw ? G.xPh : G.xObj; for (const [k, g] of [['A', .84], ['B', .7], ['C', .9], ['D', .78]]) this.screens[k].u.uGain.value = tw ? g : 1; /* the ring is an even band of light: shown a little darker, or it would burn out */ this.stage.shadows(); }
  // point above a part where its name is pinned
  anchor(name, out = new Vector3()) { const p = this.parts[name], t = TOP[name] ?? [0, 1.4, 0]; return out.set(t[0], t[1], t[2]).applyAxisAngle(Y, p.rotation.y).add(p.position); }
  setScatterer(kind) {
    this.scat = kind; const s = scatOf(kind, this.sample === 'phase'), p = this.parts, tank = kind === 'fog' || kind[0] === 'b'; p.tank.visible = tank; p.d600.visible = kind === 'g600' || kind === 'gboth'; p.d1500.visible = kind === 'g1500' || kind === 'gboth';
    if (tank) p.tank.count({ b175: 150, b350: 280, b525: 420, fog: 420 }[kind]); const w = new Float32Array(SLICES), b = new Float32Array(SLICES), e = new Float32Array(SLICES); let sp = 0, sd = 0; const d = times.map(t => s.diff ? arrival(t, s.mean) : 0); for (let i = 0; i < SLICES; i++) { sp += pulseI(times[i]); sd += d[i]; }
    let mx = 0; for (let i = 0; i < SLICES; i++) { const q = sd ? d[i] * s.diff * sp / sd : 0, pp = pulseI(times[i]); e[i] = q + pp; b[i] = pp / (e[i] || 1); if (e[i] > mx) mx = e[i]; } for (let i = 0; i < SLICES; i++) w[i] = .9 * (e[i] / mx) ** .55;
    this.trains.s2.weights(w, b); const u = this.trains.s2.u; u.uHas.value = s.diff ? 1 : 0; const half = tank ? .85 : kind === 'gboth' ? .62 : .08, mid = kind === 'g600' ? .55 : kind === 'g1500' ? -.55 : 0; u.uS.value.set(G.xSc + mid - half, G.xSc + mid + half); this.slab = [G.xSc + mid - half, G.xSc + mid + half];
    this.gAfter.forEach((m, i) => { m.u.C.value.set(s.diff ? '#8a4bff' : '#ff4a2a'); m.u.P.value = [.12, .22, .2, .16][i]; }); this._overlap(); this.stage.shadows();
  }
  _overlap() { const s = scatOf(this.scat ?? 'none', this.sample === 'phase'); let a = 0, n = 0; const d = times.map(t => s.diff ? arrival(t, s.mean) : 0), sp = times.reduce((q, t) => q + pulseI(t), 0), sd = d.reduce((q, x) => q + x, 0) || 1; for (let i = 0; i < SLICES; i++) { const g = gateW(times[i] - this.tau, PULSE); a += g * (pulseI(times[i]) + d[i] * s.diff * sp / sd); n += gateW(times[i], PULSE) * pulseI(times[i]); } this.signal = a / n; }
  // pictures from the wave model
  put(k, t) { this.tx ??= {}; this.tx[k]?.dispose(); return (this.tx[k] = t); }
  show(k, data, n) { this.fill(this.screens[k], this.put('scr' + k, tex2(data, n))); }
  setImages(m) {
    const tr = this.trains;
    if (m.obj) { const t = this.put('obj', tex2(m.obj, m.n)); tr.s2.u.uObj.value = t; this.fill(this.screens.O, t); }
    if (m.slices) { tr.s2.u.uSl.value = this.put('sl', tex3(m.slices, m.ns, SLICES)); this.build = m.build; this.nb = m.ns; this.bt = this.put('build', tex2(new Uint8Array(m.ns * m.ns), m.ns)); this.bi = -1; this.screens.A.u.uTex2.value = this.bt; }
    if (m.direct) this.show('A', m.direct, m.n);
    if (m.gated) { this.show('B', m.gated, m.n); tr.f1.u.uObj.value = tr.f2.u.uObj.value = this.tx.scrB; }
    if (m.cylD) this.show('C', m.cylD, m.n); if (m.cylG) this.show('D', m.cylG, m.n);
  }
  // What the ordinary camera has added up so far while the light is still arriving. `t`: fs after the first light.
  collect(t) { const k = clamp((t - times[0]) / (times[1] - times[0]), 0, SLICES - 1.001), i = k | 0, f = Math.round((k - i) * 8) / 8, id = i + f; if (!this.build || id === this.bi) return; this.bi = id; const q = this.nb * this.nb, d = this.bt.image.data, a = this.build.subarray(i * q, (i + 1) * q), b = this.build.subarray((i + 1) * q, (i + 2) * q); for (let j = 0; j < q; j++) d[j] = a[j] + (b[j] - a[j]) * f; this.bt.needsUpdate = true; }
  // the whole experiment at the "time" T, measured as the distance the first light has travelled from the laser
  setTime(T, time = 0) {
    this.T = T; const tr = this.trains, st = this.stage, gl = st.glow, sp = this.spill, x = T - G.sFilm, amp = clamp(this.signal, 0, 1.6); for (const t of Object.values(tr)) t.set(T);
    tr.f1.u.uA.value = tr.f2.u.uA.value = Math.min(1.25, amp ** .6); const has = SCAT[this.scat].diff > 0, tank = this.parts.tank, [s0, s1] = this.slab;
    // light on the table and on the parts
    const inS = T > 0 && x < G.xIR, px = T < -G.zLaser ? G.xL : x, pz = T < -G.zLaser ? G.zLaser + T : 0, dimmed = has && x > s1 ? .25 : 1; gl.signal.position.set(px, H, pz); gl.signal.intensity = inS ? 13 * dimmed * smooth(0, .6, T) * smooth(G.xIR, G.xIR - .5, x) : 0; sp.signal.at(px, pz, inS ? .34 * dimmed : 0);
    const fx = Math.max(x - 2.1, s1 + .3), fa = has ? smooth(s0, s1 + .5, x) * smooth(G.xIR + 6, G.xIR + 1.5, x) : 0; gl.fog.position.set(Math.min(fx, G.xIR - .5), H + .2, 0); gl.fog.intensity = 24 * fa; sp.fog.at(Math.min(fx, G.xIR - .6), 0, .42 * fa);
    let g = T - toBS, gp = null; const X = stageX(this.tau), L1 = X - G.xL, L2 = G.zRet - G.zBS, L3 = X - G.xM3; if (g > 0) { if (g < L1) gp = [G.xL + g, G.zBS]; else if (g < L1 + L2) gp = [X, G.zBS + g - L1]; else if (g < L1 + L2 + L3) gp = [X - (g - L1 - L2), G.zRet]; else { const r = g - L1 - L2 - L3 - G.rM3; if (r < G.rDump) gp = [r * Math.cos(TH), r * Math.sin(TH)]; } } this.pSig = inS ? [px, pz] : null; this.pGate = gp; gl.gate.intensity = gp ? 12 : 0; if (gp) gl.gate.position.set(gp[0], H, gp[1]); sp.gate.at(gp?.[0] ?? 0, gp?.[1] ?? 0, gp ? .34 : 0);
    const r = x - this.tau * K, on = r > -.2 && r < G.rCM ? amp ** .6 : 0; gl.green.position.set(Math.max(r, 0) * Math.cos(G.aS), H, Math.max(r, 0) * Math.sin(G.aS)); gl.green.intensity = 26 * on * smooth(G.rCM, G.rCM - .4, r) * smooth(-.2, .1, r); sp.green.at(gl.green.position.x, gl.green.position.z, .5 * on);
    const f = this.parts.film.flash; f.uA.value = Math.exp(-((r / .28) ** 2)) * amp ** .6; f.uIR.value = Math.exp(-(((x - this.tau * K) / .3) ** 2)) * .8; f.uR.value = r > 0 && r < 2.2 ? r / 2.2 : 0;
    // the scatterer
    if (tank.visible) { this.fog.set(x - s0, s1 - s0, st.camera.position, time); this.fog.u.uA.value *= this.haze ?? 1; this.paths.u.uT.value = x - s0; tank.beads.material.emissiveIntensity = 1.4 * this.fog.u.uA.value; }
    for (const d of ['d600', 'd1500']) if (this.parts[d].visible) { const q = x - this.parts[d].position.x; this.parts[d].glow.value = q < -.4 ? .05 : .05 + 2.6 * smooth(-.4, .1, q) * Math.exp(-Math.max(0, q) * .55); }
    this.dust.u.uT.value = time; const now = performance.now(), wind = smooth(0, 700, now - (this.wound ?? 0)); for (const h of this.helix) { h.u.uT.value = time * .55; h.u.uP.value = h.power * wind; }
    // The screens keep the last picture until new light arrives; then they go dark and fill up again. The ordinary
    // camera shows what it has added up so far: a clean picture at first, soon swamped by the late light.
    const sA = this.screens.A.u, sB = this.screens.B.u, tA = (T - G.sFilm - G.xIR) / K, tB = (r - G.rCM) / K; if (this.expose && has) { this.collect(tA); sA.uMix.value = tA > -150 && tA < 1650 ? 1 : 0; sA.uOn.value = tA < -150 ? 1 - smooth(-700, -200, tA) : smooth(-130, 40, tA); sB.uOn.value = tB < -120 ? 1 - smooth(-700, -200, tB) : smooth(-100, 60, tB); } else { sA.uMix.value = 0; sA.uOn.value = sB.uOn.value = 1; }
    for (const [k, q] of Object.entries(this.screens)) { q.u.uIn.value = smooth(0, 450, now - q.born); const lit = smooth(0, 400, now - q.lit); q.u.uOn.value = k === 'A' || k === 'B' ? q.u.uOn.value * lit : lit; }
    sA.uFlash.value = .9 * Math.exp(-((tA / 160) ** 2)); sB.uFlash.value = 1.6 * Math.exp(-((tB / 160) ** 2)) * amp;
  }
  // called by every view that shows the bench, after the clock has been set
  finish(on = true) { this.root.updateMatrixWorld(); this.twins.update(on && this.root.visible); }
}
