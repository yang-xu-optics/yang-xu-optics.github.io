// "The time gate" view: the pulse behind the scatterer, frozen and cut into time slices like a loaf of bread.
// The gate is a slab of amber light that can be slid along the arrival time; what lies inside it turns green.
import { Group, Mesh, PlaneGeometry, BoxGeometry, InstancedBufferGeometry, ShaderMaterial, GLSL3, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, DoubleSide, Color, Vector2, Vector3, MeshBasicMaterial, LineSegments, EdgesGeometry, LineBasicMaterial, AdditiveBlending } from 'three';
import * as P from './parts.js';
import { Twins, tex2, tex3 } from './light.js';
import { glowMat, canvasTex, COL, FONT } from './materials.js';
import { SCAT, SLICES, times, pulseI, arrival, gateW, PULSE, DT, T0 } from '../optics.js';
import { clamp } from './stage.js';

export const N = 23, SP = .0068, S = 3.05, YC = 2.35;         // slices shown, scene units per femtosecond, size and height of a slice
const T1 = T0 + (N - 1) * DT, mid = (T0 + T1) / 2;
export const xOf = t => (t - mid) * SP;
const back = -S / 2 - .75;                                     // the arrival curve stands behind the stack

export class LoafScene {
  constructor(stage) {
    this.stage = stage; const root = this.root = new Group(); stage.scene.add(root); root.visible = false; const base = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.instanceCount = N;
    const u = this.u = { uSl: { value: null }, uW: { value: new Float32Array(N) }, uB: { value: new Float32Array(N) }, uG: { value: new Float32Array(N) }, uFlip: { value: 1 }, uC: { value: new Color(COL.signal) }, uD: { value: new Color(COL.fog) }, uE: { value: new Color(COL.green) }, uIn: { value: 1 }, uSp: { value: 1 } };
    this.stack = new Mesh(g, new ShaderMaterial({ glslVersion: GLSL3, uniforms: u, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, fog: false,
      vertexShader: /* glsl */`uniform float uFlip, uIn, uSp, uW[${N}], uB[${N}], uG[${N}]; out vec2 v; flat out float vL, vW, vB, vG;
        void main(){ int id = uFlip > .5 ? ${N - 1} - gl_InstanceID : gl_InstanceID; vL = float(id); vW = uW[id]; vB = uB[id]; vG = uG[id]; v = position.xy; float k = 1. + .035 * vG, ap = clamp(uIn * 1.6 - vL / ${N}. * .6, 0., 1.); ap = ap * ap * (3. - 2. * ap); vec3 p = vec3((${T0.toFixed(1)} + vL * ${DT.toFixed(1)} - ${mid.toFixed(1)}) * ${SP} * uSp - (1. - ap) * 3., ${YC} + position.y * ${(S / 2).toFixed(3)} * k, position.x * ${(S / 2).toFixed(3)} * k); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */`precision highp float; precision highp sampler2DArray; in vec2 v; flat in float vL, vW, vB, vG; out vec4 o; uniform sampler2DArray uSl; uniform vec3 uC, uD, uE; uniform float uIn;
        void main(){ vec2 q = vec2(v.x * .5 + .5, .5 - v.y * .5); float I = texture(uSl, vec3(q, vL)).r * vW; vec2 e = 1. - abs(v); float d = min(e.x, e.y), fr = 1. - smoothstep(.004, .022, d);
          vec3 base = mix(uD, uC, vB), c = mix(base, uE, vG); vec3 col = c * I * (1.1 + .9 * vG) + vec3(1.) * I * I * I * (.22 + .5 * vG); col += c * fr * (.16 + .5 * vW + 1.2 * vG); col += c * .035 * (vW + vG);
          float a = clamp(.10 + .30 * vG + I * 1.15 + fr * .5, 0., .96); o = vec4(col, a) * smoothstep(0., .25, uIn); }` })); this.stack.frustumCulled = false; this.stack.renderOrder = 5; root.add(this.stack);

    // arrival curve: first light, scattered light and gate, drawn by one shader on a sheet behind the stack
    const w = (T1 - T0) * SP + 1.2, h = 3.5; this.cu = { uW: { value: w }, uH: { value: h }, uSp: { value: SP }, uTau: { value: 0 }, uWid: { value: PULSE }, uMean: { value: 640 }, uDiff: { value: 1 }, uC: { value: new Color(COL.signal) }, uD: { value: new Color(COL.fog) }, uG: { value: new Color(COL.gate) }, uE: { value: new Color(COL.green) }, uIn: { value: 1 } };
    this.curve = new Mesh(new PlaneGeometry(w, h), glowMat({ uniforms: this.cu, vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: /* glsl */`varying vec2 v; uniform float uW, uH, uSp, uTau, uWid, uMean, uDiff, uIn; uniform vec3 uC, uD, uG, uE;
      float ln(float y, float f, float px){ return 1. - smoothstep(0., px * 1.6, abs(y - f)); }
      void main(){ float t = v.x / uSp + ${mid.toFixed(1)}, y = (v.y + uH * .5) / uH, px = length(vec2(dFdx(y), dFdy(y))) + 1e-5; float p = exp(-2.7726 * t * t / 1e4) * .80, th = uMean / 4., x = max(t, 0.) / th, d = uDiff * x * x * x * exp(-x) / 1.344, g = exp(-5.545 * (t - uTau) * (t - uTau) / (uWid * uWid));
        float sl = length(vec2(dFdx(p), dFdy(p))) + px, sd = length(vec2(dFdx(d), dFdy(d))) + px, sg = length(vec2(dFdx(g), dFdy(g))) + px; vec3 c = vec3(0.); float base = smoothstep(0., .01, y);
        c += uC * (step(y, p) * (.16 + .5 * y) + 1.1 * ln(y, p, max(sl, px) ) * step(.004, p)); c += uD * (step(y, d) * (.13 + .42 * y) + 1.0 * ln(y, d, max(sd, px)) * step(.004, d)); c += uG * (step(y, g * .94) * .07 + .7 * ln(y, g * .94, max(sg, px)) * step(.01, g)); float in_ = g * max(p, d); c += uE * step(y, in_) * (.35 + .7 * g);
        c += vec3(.35, .5, .75) * (.5 * (1. - smoothstep(0., px * 1.5, y - px)) + .05 * step(fract(y * 4.), px * 4.)); float ex = 1. - smoothstep(uW * .5 - .5, uW * .5, abs(v.x)); gl_FragColor = vec4(c * ex * base * uIn, 1.); }` })); this.curve.position.set(0, .06 + h / 2, back); this.curve.renderOrder = 3; root.add(this.curve);

    // ruler on the table
    const rw = (T1 - T0) * SP + 1.2, rt = canvasTex(2048, 200, () => {}, {}), X = t => (xOf(t) + rw / 2) / rw * 2048; this.paint = () => rt.repaint(c => { c.strokeStyle = '#8fa6c8'; c.fillStyle = '#c9d7ee'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 14); c.lineTo(2048, 14); c.stroke(); for (let t = -100; t <= T1; t += 50) { c.globalAlpha = t % 300 ? (t % 100 ? .35 : .6) : 1; c.beginPath(); c.moveTo(X(t), 14); c.lineTo(X(t), t % 300 ? (t % 100 ? 30 : 42) : 60); c.stroke(); } c.globalAlpha = 1; c.font = `600 50px ${FONT}`; c.textAlign = 'center'; for (let t = 0; t <= T1; t += 300) c.fillText(t + (t ? '' : ' fs'), X(t), 112); c.font = `500 40px ${FONT}`; c.fillStyle = '#8fa6c8'; c.textAlign = 'left'; c.fillText('arrival time after the first light (femtoseconds)', X(0) + 0, 172); }); this.paint();
    this.rule = new Mesh(new PlaneGeometry(rw, rw * 200 / 2048), glowMat({ uniforms: { t: { value: rt } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; void main(){ vec4 c = texture2D(t, v); gl_FragColor = vec4(c.rgb * c.a * .8, 1.); }' })); this.rule.rotation.x = -Math.PI / 2; this.rule.position.set(0, .03, S / 2 + .72); root.add(this.rule);

    // the gate: a slab of light
    const gs = S + .5; this.gu = { uG: { value: new Color(COL.gate) }, uHot: { value: 0 }, uT: { value: 0 } }; this.slab = new Group(); const body = new Mesh(new BoxGeometry(1, gs, gs), glowMat({ uniforms: this.gu, vertexShader: 'varying vec3 p, n, w; void main(){ p = position; n = normal; vec4 q = modelMatrix * vec4(position, 1.); w = cameraPosition - q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: /* glsl */`varying vec3 p, n, w; uniform vec3 uG; uniform float uHot, uT; void main(){ float x = p.x * 2., prof = exp(-x * x * 1.4); float side = abs(n.x) > .5 ? .30 : prof; vec2 e = ${(gs / 2).toFixed(3)} - abs(p.yz); float ed = exp(-min(e.x, e.y) * 5.); float fr = 1. - abs(dot(normalize(n), normalize(w))); float a = side * (.055 + .05 * fr) + .05 * ed * side; a *= 1. + .8 * uHot + .12 * sin(uT * 3. + p.y * 2.); gl_FragColor = vec4(uG * a * 1.5, 1.); }` }));
    body.renderOrder = 7; const line = new LineSegments(new EdgesGeometry(new BoxGeometry(1, gs, gs)), new LineBasicMaterial({ color: new Color(COL.gate).multiplyScalar(.85), transparent: true, blending: AdditiveBlending, depthWrite: false })); line.renderOrder = 8; this.slab.add(body, line); this.slab.position.y = YC; root.add(this.slab); this.body = body; this.edges = line.material;
    this.grab = new Mesh(new BoxGeometry(1.2, gs + .4, gs + .4), new MeshBasicMaterial({ visible: false })); this.grab.userData.part = 'gateSlab'; this.slab.add(this.grab);

    // two screens on the right: everything added up, and what the gate lets through
    this.A = P.screen(3.3, 'violet', 'Everything added up', 'what an ordinary camera sees'); this.B = P.screen(3.3, 'green', 'Only the gated slices', 'what the time gate sees'); root.add(this.A, this.B); this.blank = tex2(new Uint8Array(4), 2); for (const s of [this.A, this.B]) { s.u.uTex.value = s.u.uTex2.value = this.blank; }
    root.add(this.A.cone, this.B.cone);
    this.twins = new Twins(stage.scene, [this.stack, this.curve, this.A.plane, this.B.plane, body]); this.tau = 0; this.width = PULSE; this.set(0, PULSE); this.intro = 1;
  }
  // a, b: { p, s, ry } for the two screens
  place(a, b) { for (const [q, w] of [[this.A, a], [this.B, b]]) { q.position.set(...w.p); q.rotation.y = w.ry; q.scale.setScalar(w.s / 3.3); q.tagScale(w.k); } this.placed = true; this.link(); }
  relabel() { this.A.label('Everything added up', 'what an ordinary camera sees'); this.B.label('Only the gated slices', 'what the time gate sees'); }
  // faint cones of light: from the whole stack to the first screen, from the gated slices to the second
  link() { if (!this.placed) return; this.A.link(new Vector3(xOf(700), YC + S / 2, 0), this.root); this.B.link(new Vector3(xOf(this.tau), YC + S / 2 + .1, 0), this.root); }
  setScatterer(kind) { const s = SCAT[kind]; this.scat = kind; const d = times.map(t => s.diff ? arrival(t + DT / 2, s.mean) : 0), sd = d.reduce((a, b) => a + b, 0) || 1, sp = times.reduce((a, t) => a + pulseI(t), 0); let mx = 0; const e = [], b = []; for (let i = 0; i < SLICES; i++) { const q = d[i] * s.diff * sp / sd, p = pulseI(times[i]); e[i] = p + q; b[i] = p / (p + q + 1e-9); mx = Math.max(mx, e[i]); } for (let i = 0; i < N; i++) { this.u.uW.value[i] = Math.min(1, (e[i] / mx) ** .4 * 1.02); this.u.uB.value[i] = b[i]; } this.cu.uMean.value = s.mean; this.cu.uDiff.value = s.diff ? .62 : 0; }
  setImages(m) { if (m.slices) { this.sl?.dispose(); this.u.uSl.value = this.sl = tex3(m.slices, m.ns, SLICES); } if (m.direct) { this.td?.dispose(); this.A.u.uTex.value = this.td = tex2(m.direct, m.n); } if (m.gated) { this.tg?.dispose(); this.B.u.uTex.value = this.tg = tex2(m.gated, m.n); this.level = m.level; } }
  set(tau, width) { this.tau = tau; this.width = width; for (let i = 0; i < N; i++) this.u.uG.value[i] = gateW(times[i] - tau, width) > .02 ? gateW(times[i] - tau, width) ** .5 : 0; const x = xOf(tau), w = width * SP * 1.25; this.slab.position.x = x; this.body.scale.x = w; this.slab.children[1].scale.x = w; this.grab.scale.x = Math.max(1, w / 1.1); this.cu.uTau.value = tau; this.cu.uWid.value = width; this.link(); }
  update(dt, time) {
    this.intro = Math.min(1, this.intro + dt / 1.5); this.u.uIn.value = this.intro; this.cu.uIn.value = this.intro; this.gu.uT.value = time; const c = this.stage.camera.position; this.u.uFlip.value = c.x < 0 ? 1 : 0; this.B.cone.material.uniforms.uA.value = .15 + .75 * clamp(this.level ?? 1); this.A.cone.material.uniforms.uA.value = .4; this.hot = (this.hot ?? 0) + ((this.want ? 1 : 0) - (this.hot ?? 0)) * Math.min(1, dt * 8); this.gu.uHot.value = this.hot; this.root.updateMatrixWorld(); this.twins.update(this.root.visible);
  }
  // delay under a point of the window: used to drag the slab with the pointer
  tauAt(px) { const v = new Vector3(), a = this.stage.project(v.set(xOf(-300), YC, S / 2)), x0 = a.x, b = this.stage.project(v.set(xOf(900), YC, S / 2)), x1 = b.x; let lo = -300, hi = 900; if (x1 < x0) return null; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (this.stage.project(v.set(xOf(m), YC, S / 2)).x < px) lo = m; else hi = m; } return Math.round((lo + hi) / 20) * 10; }
}
