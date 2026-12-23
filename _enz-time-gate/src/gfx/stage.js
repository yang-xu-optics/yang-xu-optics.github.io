// Renderer, camera, light and post-processing: everything that is the same in all views.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, PlaneGeometry, BoxGeometry, SphereGeometry, ShaderMaterial, MeshBasicMaterial, Color, Vector2, Vector3,
  HemisphereLight, DirectionalLight, PointLight, PMREMGenerator, WebGLRenderTarget, HalfFloatType, PCFShadowMap, NoToneMapping, LinearSRGBColorSpace, FogExp2, BackSide, MathUtils
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// A pixel that is not a number, or infinite, would be smeared over the whole window by the glow and flash. No shader here
// should make one, but graphics cards differ in what they do at the limits: such a pixel counts as black. The test looks at
// the bits, because a compiler may drop a comparison that is only true for a number that is none.
const FINITE = /* glsl */`vec4 finite(vec4 c){ return any(equal(floatBitsToUint(c) & uvec4(0x7f800000u), uvec4(0x7f800000u))) ? vec4(0.) : c; }`;

// last step of every frame: exposure curve, a slight darkening of the corners, dithering against banding
const FINAL = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFade: { value: 1 }, uExposure: { value: 1.18 }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: /* glsl */`
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime, uFade, uExposure, uAspect; ${FINITE}
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    vec3 srgb(vec3 c){ return mix(1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, 12.92 * c, step(c, vec3(.0031308))); }
    void main(){
      vec3 c = finite(texture2D(tDiffuse, vUv)).rgb * uExposure;
      // each channel saturates on its own: bright beams burn out to a white core, their halo keeps its colour
      c = 1. - exp(-c * (1. + .25 * c));
      vec2 d = (vUv - .5) * vec2(min(uAspect, 1.4), 1.); c *= 1. - .55 * smoothstep(.32, .95, length(d));
      c = srgb(c * uFade);
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.7) - .5) / 170.;
      gl_FragColor = vec4(c, 1.);
    }`
};

// a dark studio with a few soft boxes: only seen as reflections in metal and glass
function studio() {
  const s = new Scene(), box = (w, h, x, y, z, c, i) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); return m; };
  s.add(new Mesh(new SphereGeometry(30, 24, 16), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; void main(){ float h = normalize(p).y; gl_FragColor = vec4(mix(vec3(.010,.014,.022), vec3(.05,.075,.12), smoothstep(-.3, .9, h)), 1.); }' })));
  box(14, 5, 0, 13, -3, '#dce9ff', 5.5); box(3, 12, -15, 5, 4, '#6f9dff', 5); box(2.4, 10, 15, 4, 6, '#ffb98a', 3.2); box(10, 1.6, 2, 5, 16, '#cfe0ff', 3.4); box(12, 1.2, -4, 3, -17, '#7fb0ff', 4);
  return s;
}

export class Stage {
  constructor(canvas, { low = false, still = false } = {}) {
    this.canvas = canvas; this.low = low; this.still = still;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = NoToneMapping; r.outputColorSpace = LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.shadowMap.autoUpdate = false; r.setClearColor(0x05080d, 1);
    this.dprMax = low ? 1 : Math.min(2, window.devicePixelRatio || 1); this.dpr = this.dprMax;
    this.scene = new Scene(); this.scene.fog = new FogExp2(new Color('#060b12'), .0135);
    this.camera = new PerspectiveCamera(34, 1, .3, 220);
    const pm = new PMREMGenerator(r), st = studio(); this.scene.environment = pm.fromScene(st, .035).texture; this.scene.environmentIntensity = .85; pm.dispose();

    // backdrop: a soft pool of light behind the bench
    this.back = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      depthTest: false, depthWrite: false, fog: false, uniforms: { uA: { value: 1 }, uTint: { value: new Color('#16304f') }, uShift: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, .99999, 1.); }',
      fragmentShader: /* glsl */`varying vec2 v; uniform float uA, uShift; uniform vec3 uTint;
        void main(){ vec2 p = vec2(v.x * uA, v.y); float d = length((p - vec2(.12, .42 + uShift)) * vec2(.62, 1.)); vec3 c = mix(vec3(.0030,.0045,.0075), vec3(.0060,.0095,.0165), smoothstep(-1., .7, v.y)); c += uTint * .34 * exp(-d * d * 2.4); gl_FragColor = vec4(c, 1.); }`
    })); this.back.frustumCulled = false; this.back.renderOrder = -1000; this.scene.add(this.back);

    this.scene.add(new HemisphereLight('#9db8e6', '#0a0d13', .34));
    const key = this.key = new DirectionalLight('#eaf0ff', 1.75); key.position.set(-9, 22, 10); key.target.position.set(0, 0, -2.5); key.castShadow = true; key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -19, right: 19, top: 17, bottom: -17, near: 2, far: 50 }); key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 5; this.scene.add(key, key.target);
    const rim = new DirectionalLight('#6f97ff', .5); rim.position.set(10, 9, -18); this.scene.add(rim);

    // light that travels with the pulses
    const pl = (c) => { const l = new PointLight(c, 0, 9, 1.8); this.scene.add(l); return l; };
    this.glow = { signal: pl('#ff5634'), gate: pl('#ffab2e'), fog: pl('#8a55ff'), green: pl('#35ff66') };

    this.composer = new EffectComposer(r, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: low ? 0 : this.dprMax > 1.6 ? 2 : 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), .62, .72, .82); this.composer.addPass(this.bloom); const hp = this.bloom.materialHighPassFilter, tex = 'texture2D( tDiffuse, vUv )'; if (!hp.fragmentShader.includes(tex)) throw new Error('bloom shader has changed'); hp.fragmentShader = hp.fragmentShader.replace('void main()', FINITE + '\nvoid main()').replace(tex, `finite( ${tex} )`);
    this.final = new ShaderPass(FINAL); this.composer.addPass(this.final);

    const c = this.controls = new OrbitControls(this.camera, canvas); c.enableDamping = true; c.dampingFactor = .07; c.enablePan = false; c.minDistance = 5; c.maxDistance = 70; c.maxPolarAngle = 1.5; c.minPolarAngle = .12; c.rotateSpeed = .62; c.zoomSpeed = .7;
    this.user = false; this.onuser = null; c.addEventListener('start', () => { this.user = true; this.move = null; this.onuser?.(); });
    this.pose = null; this.move = null; this.t = 0; this.fade = 1; this.margin = { l: 0, r: 0, t: 0, b: 0 }; this.size(4, 4);
  }
  size(w, h) {
    this.w = w; this.h = h; this._pixels();
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.back.material.uniforms.uA.value = w / h; this.final.uniforms.uAspect.value = w / h;
    if (this.pose && !this.user) this.goto(this.pose, 0);
  }
  // the resolution alone; the camera stays where it is
  setDpr(d) { if (Math.abs(d - this.dpr) < .01) return; this.dpr = d; this._pixels(); }
  // This empties the canvas: a new picture has to be drawn before the browser shows the next frame, or it flashes black.
  _pixels() { const { w, h, dpr, renderer: r } = this, b = Math.min(1, dpr); r.setPixelRatio(dpr); r.setSize(w, h, false); this.composer.setPixelRatio(dpr); this.composer.setSize(w, h); this.bloom.setSize(w * b, h * b); /* the glow is as wide on a fine display as on a coarse one, and costs no more */ }

  // A pose is a direction to look from (az, el) and either a point with half extents (at, ex, ey) or a list of points
  // (fit) that have to stay in the picture. The distance follows from the shape of the window and from the margins that
  // the overlays need, so the same pose works on a phone and on a wide screen. `ay`: where content sits that is lower
  // than the free space (0 bottom … 1 top).
  solve(p) {
    const m = this.margin, key = [this.w, this.h, m.l, m.r, m.t, m.b].join(); if (p.key === key) return p.done; const f = Math.tan(MathUtils.degToRad(p.fov ?? 34) / 2), asp = this.w / this.h, { az, el } = p;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), right = new Vector3(Math.cos(az), 0, -Math.sin(az)), up = new Vector3().crossVectors(dir, right), pm = p.m ?? {}, L = m.l / this.w + (pm.l ?? 0), R = m.r / this.w + (pm.r ?? 0); let T = m.t / this.h + (pm.t ?? 0), B = m.b / this.h + (pm.b ?? 0); if (T + B > .82) { const q = .82 / (T + B); T *= q; B *= q; } // very low windows
    const target = new Vector3(); let d, a = 0, b = 0; if (p.fit) {
      const q = p.fit.map(v => new Vector3(...v)); for (const v of q) target.addScaledVector(v, 1 / q.length); const c = q.map(v => { v.sub(target); return [v.dot(right), v.dot(up), v.dot(dir)]; }), fx = [-1 + 2 * L, 1 - 2 * R], fy = [-1 + 2 * B, 1 - 2 * T]; d = 30;
      for (let i = 0; i < 60; i++) { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y, z] of c) { const w = Math.max(.5, d - z) * f, X = (x - a) / (w * asp), Y = (y - b) / w; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
        const sx = (x1 - x0) / (fx[1] - fx[0]), sy = (y1 - y0) / (fy[1] - fy[0]), s = Math.max(sx, sy); d *= 1 + .7 * (s - 1); const free = Math.max(0, (fy[1] - fy[0]) - (y1 - y0)), want = fy[0] + free * (p.ay ?? .5) + (y1 - y0) / 2; a += .8 * ((x0 + x1) / 2 - (fx[0] + fx[1]) / 2) * d * f * asp; b += .8 * ((y0 + y1) / 2 - want) * d * f; }
      d *= p.zoom ?? 1;
    } else { target.set(...p.at); d = Math.max(p.ey / (f * (1 - T - B)), p.ex / (f * asp * (1 - L - R))) * (p.zoom ?? 1); a = (R - L) * d * f * asp; b = (T - B) * d * f; }
    target.addScaledVector(right, a).addScaledVector(up, b); p.key = key; return (p.done = { pos: target.clone().addScaledVector(dir, d), target, fov: p.fov ?? 34, d, f, asp, dir, right, up });
  }
  // The point of the scene that a pose shows at (sx, sy) of the window (0…1, from the top left), `depth` units behind the
  // point it looks at; w, h: size of the window at that distance. Places the picture screens where there is room for them.
  place(p, sx, sy, depth = 0) { const s = this.solve(p), h = 2 * (s.d + depth) * s.f, w = h * s.asp; return { at: s.target.clone().addScaledVector(s.dir, -depth).addScaledVector(s.right, (sx - .5) * w).addScaledVector(s.up, (.5 - sy) * h), w, h }; }
  goto(p, sec = 1.6) {
    this.pose = p; this.user = false; const to = this.solve(p);
    // take the momentum of the last drag out of the controls, or it would come back with the next one
    const o = this.controls, at = this.camera.position.clone(), damp = o.enableDamping; o.enableDamping = false; o.update(); o.enableDamping = damp; this.camera.position.copy(at); this.camera.lookAt(o.target);
    if (!sec || this.still) { this.move = null; this.camera.position.copy(to.pos); this.controls.target.copy(to.target); this.camera.fov = to.fov; this.camera.updateProjectionMatrix(); this.controls.update(); return; }
    // move on an arc around the target instead of cutting straight through the bench
    const c = this.camera.position.clone().sub(this.controls.target), e = to.pos.clone().sub(to.target), sp = v => ({ r: v.length(), th: Math.atan2(v.x, v.z), ph: Math.asin(clamp(v.y / v.length(), -1, 1)) });
    const a = sp(c), b = sp(e); while (b.th - a.th > Math.PI) b.th -= 2 * Math.PI; while (b.th - a.th < -Math.PI) b.th += 2 * Math.PI;
    this.move = { t: 0, sec, a, b, t0: this.controls.target.clone(), t1: to.target, f0: this.camera.fov, f1: to.fov };
  }
  update(dt, time) {
    this.t = time; const c = this.controls;
    if (this.move) {
      const m = this.move; m.t += dt / m.sec; const k = ease(clamp(m.t)), r = MathUtils.lerp(m.a.r, m.b.r, k), th = MathUtils.lerp(m.a.th, m.b.th, k), ph = MathUtils.lerp(m.a.ph, m.b.ph, k);
      c.target.lerpVectors(m.t0, m.t1, k); this.camera.position.set(Math.sin(th) * Math.cos(ph) * r, Math.sin(ph) * r, Math.cos(th) * Math.cos(ph) * r).add(c.target);
      this.camera.fov = MathUtils.lerp(m.f0, m.f1, k); this.camera.updateProjectionMatrix(); if (m.t >= 1) this.move = null; this.camera.lookAt(c.target); this.idle = 0;
    } else if (!this.user && !this.still && this.sway !== false && this.pose) {
      // a slow sway keeps the depth readable while nobody touches the view
      this.idle = (this.idle ?? 0) + dt; const s = this.solve(this.pose), k = Math.min(1, this.idle / 3), v = s.pos.clone().sub(s.target), an = k * .045 * Math.sin(this.idle * .23), el = k * .012 * Math.sin(this.idle * .31);
      v.applyAxisAngle(new Vector3(0, 1, 0), an); v.y += el * v.length(); this.camera.position.copy(s.target).add(v); c.target.copy(s.target); this.camera.lookAt(s.target);
    } else c.update();
    this.final.uniforms.uTime.value = time % 97; this.final.uniforms.uFade.value = this.fade;
  }
  render() { this.composer.render(); }
  shadows() { this.renderer.shadowMap.needsUpdate = true; }
  // position of a point of the scene in window pixels
  project(v, out = {}) { const p = this._p ??= new Vector3(); p.copy(v).project(this.camera); out.x = (p.x * .5 + .5) * this.w; out.y = (-p.y * .5 + .5) * this.h; out.behind = p.z > 1; return out; }
}
export { Group };
