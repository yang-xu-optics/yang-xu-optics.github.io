// Everything that glows: faint beam guides, femtosecond pulses drawn as stacks of thin time slices, light inside the
// scatterer, photon paths. All of it is additive, so nothing here writes depth.
import {
  Mesh, LineSegments, BufferGeometry, InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, PlaneGeometry, BoxGeometry, ShaderMaterial, AdditiveBlending, DoubleSide, BackSide, GLSL3,
  Color, Vector2, Vector3, Matrix4, Data3DTexture, DataTexture, DataArrayTexture, RedFormat, UnsignedByteType, LinearFilter, RepeatWrapping, ClampToEdgeWrapping
} from 'three';
import { glowMat, COL } from './materials.js';
import { SLICES, times, PULSE } from '../optics.js';

export const K = .0035;                                       // scene units per femtosecond: 100 fs is drawn 0.35 units long
const NK = 8, S32 = SLICES;

export const tex2 = (data, n) => { const t = new DataTexture(data, n, n, RedFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export const tex3 = (data, n, m) => { const t = new DataArrayTexture(data, n, n, m); t.format = RedFormat; t.type = UnsignedByteType; t.minFilter = t.magFilter = LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

// The glossy table top: every glowing thing is drawn a second time, upside down, below the table.
const FLIP = new Matrix4().makeScale(1, -1, 1);
export class Twins {
  constructor(scene, list) { this.src = list; this.twin = list.map(o => { const m = o.isInstancedMesh ? new Mesh(o.geometry, o.material) : new o.constructor(o.geometry, o.material); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -2; m.visible = false; scene.add(m); return m; }); }
  update(on) { for (let i = 0; i < this.src.length; i++) { const o = this.src[i], m = this.twin[i]; let v = on; for (let p = o; v && p; p = p.parent) v = p.visible; m.visible = v; if (v) { if (m.geometry !== o.geometry) m.geometry = o.geometry; m.matrixWorld.multiplyMatrices(FLIP, o.matrixWorld); } } }
}

// ------------------------------------------------------------------------------------------------- beam guide
export function guide(a, b, r0, r1, color, power = .2) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new Mesh(g, glowMat({ uniforms: { A: { value: a.clone() }, B: { value: b.clone() }, R: { value: new Vector2(r0, r1) }, C: { value: new Color(color) }, P: { value: power }, uT: { value: 0 }, uEnd: { value: 0 } },
    vertexShader: /* glsl */`uniform vec3 A, B; uniform vec2 R; varying vec2 v; varying float vFace; void main(){ float u = position.x; vec3 P = mix(A, B, u), d = normalize(B - A); vec3 w = (modelMatrix * vec4(P, 1.)).xyz, wd = normalize((modelMatrix * vec4(d, 0.)).xyz), e = normalize(cameraPosition - w); vFace = abs(dot(e, wd)); vec3 s = cross(wd, e); s /= max(length(s), 1e-4); float r = mix(R.x, R.y, u) + .02; gl_Position = projectionMatrix * viewMatrix * vec4(w + s * position.y * r * 1.25, 1.); v = vec2(u, position.y * 1.25); }`,
    fragmentShader: /* glsl */`varying vec2 v; varying float vFace; uniform vec3 C; uniform float P, uT, uEnd; void main(){ float g = exp(-v.y * v.y * 3.2); float f = 1. - uEnd * smoothstep(.15, 1., v.x); gl_FragColor = vec4(C * P * g * f * (1. - .6 * vFace), 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 2; m.u = m.material.uniforms; return m;
}

// ---------------------------------------------------------------------------- a pulse as a stack of time slices
// local +x is the direction of travel; `knots` give the beam radius along the way.
export class Train {
  constructor({ origin, dir, knots, win, s0, color = COL.signal, power = 1, objX = 1e9, scat = null, fat = 1, count = S32 }) {
    const base = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.instanceCount = count;
    this.t = new InstancedBufferAttribute(new Float32Array(count), 1); this.w = new InstancedBufferAttribute(new Float32Array(count), 1); this.b = new InstancedBufferAttribute(new Float32Array(count), 1);
    for (let i = 0; i < count; i++) { this.t.array[i] = times[i] ?? 0; this.w.array[i] = 0; this.b.array[i] = 1; } g.setAttribute('aT', this.t); g.setAttribute('aW', this.w); g.setAttribute('aB', this.b);
    const kn = []; for (let i = 0; i < NK; i++) { const k = knots[Math.min(i, knots.length - 1)]; kn.push(new Vector2(k[0] + (i >= knots.length ? 1e3 + i : 0), k[1])); }
    const u = this.u = { uFront: { value: -99 }, uK: { value: K }, uKn: { value: kn }, uWin: { value: new Vector2(...win) }, uObjX: { value: objX }, uS: { value: new Vector2(...(scat ?? [1e9, 1e9])) }, uHas: { value: 0 }, uObj: { value: null }, uSl: { value: null }, uC: { value: new Color(color) }, uD: { value: new Color(COL.fog) }, uP: { value: power }, uA: { value: 1 }, uFat: { value: PULSE * fat }, uImg: { value: 0 }, uFar: { value: 0 } };
    const m = new ShaderMaterial({ glslVersion: GLSL3, uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
      vertexShader: /* glsl */`in float aT, aW, aB; uniform float uFront, uK; uniform vec2 uKn[${NK}]; uniform vec2 uWin; out vec2 v; out vec3 vW3; flat out float vX, vT, vL, vW, vB; out float vFace;
        float rad(float x){ float r = uKn[0].y; for (int i = 0; i < ${NK - 1}; i++) { vec2 a = uKn[i], b = uKn[i + 1]; if (x >= a.x) r = mix(a.y, b.y, clamp((x - a.x) / max(b.x - a.x, 1e-4), 0., 1.)); } return r; }
        void main(){ float x = uFront - aT * uK; vX = x; vT = aT; vL = float(gl_InstanceID); vW = aW; vB = aB; v = position.xy; float r = max(rad(x), .045); vec3 p = vec3(x, position.y * r, position.x * r); vec4 w = modelMatrix * vec4(p, 1.); vFace = abs(dot(normalize(cameraPosition - w.xyz), normalize((modelMatrix * vec4(1., 0., 0., 0.)).xyz)));
          gl_Position = (x < uWin.x || x > uWin.y) ? vec4(2., 2., 2., 0.) : projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`precision highp float; precision highp sampler2DArray; in vec2 v; flat in float vX, vT, vL, vW, vB; in float vFace; out vec4 o; uniform sampler2D uObj; uniform sampler2DArray uSl; uniform vec3 uC, uD; uniform vec2 uS, uWin; uniform float uObjX, uHas, uP, uA, uFat, uImg, uFar;
        void main(){ float r2 = dot(v, v), s3 = r2 * .92, soft = exp(-s3 * s3 * s3), pulse = exp(-2.7726 * vT * vT / (uFat * uFat)); vec2 q = vec2(v.x * .5 + .5, .5 - v.y * .5); vec3 c = uC; float a;
          if (vX < uObjX) a = pulse * exp(-r2 * 2.6) * .8;
          else if (uHas < .5 || vX < uS.x) a = pulse * texture(uObj, q).r * soft * 1.15;
          else if (vX < uS.y) a = 0.;
          else { a = texture(uSl, vec3(q, vL)).r * vW * soft * 1.25; c = mix(uD, uC, vB); }
          if (uImg > .5) { a = pulse * texture(uObj, q).r * soft * 1.25; }
          a *= uP * uA * (1. - smoothstep(uWin.y - .25, uWin.y, vX)) * smoothstep(uWin.x, uWin.x + .1, vX) * mix(1., clamp(1. - (vX - uWin.x) / (uWin.y - uWin.x), 0., 1.), uFar);
          if (a < .002) discard; a *= mix(1.7, .85, vFace); o = vec4(c * a + vec3(1.) * a * a * .10, 1.); }` });
    const me = this.mesh = new Mesh(g, m); me.frustumCulled = false; me.renderOrder = 4; me.position.copy(origin); me.rotation.y = -Math.atan2(dir.z, dir.x); this.s0 = s0;
  }
  set(T) { this.u.uFront.value = T - this.s0; }
  // weights of the slices behind the scatterer, and how much of each slice is unscattered light
  weights(w, b) { this.w.array.set(w); this.b.array.set(b); this.w.needsUpdate = this.b.needsUpdate = true; }
}

// ------------------------------------------------------------------------------------ light inside the scatterer
let cloud = null; const cloudTex = () => { if (cloud) return cloud; const n = 32, d = new Uint8Array(n * n * n); let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, g = [4, 8, 16].map(m => Float32Array.from({ length: m ** 3 }, r)); const at = (a, m, x, y, z) => { x *= m; y *= m; z *= m; const i = x | 0, j = y | 0, k = z | 0, fx = x - i, fy = y - j, fz = z - k, q = (i, j, k) => a[(i % m) + (j % m) * m + (k % m) * m * m], L = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t); return L(L(L(q(i, j, k), q(i + 1, j, k), fx), L(q(i, j + 1, k), q(i + 1, j + 1, k), fx), fy), L(L(q(i, j, k + 1), q(i + 1, j, k + 1), fx), L(q(i, j + 1, k + 1), q(i + 1, j + 1, k + 1), fx), fy), fz); }; for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) d[i] = 255 * (.5 * at(g[0], 4, x / n, y / n, z / n) + .3 * at(g[1], 8, x / n, y / n, z / n) + .2 * at(g[2], 16, x / n, y / n, z / n)); cloud = new Data3DTexture(d, n, n, n); cloud.format = RedFormat; cloud.type = UnsignedByteType; cloud.minFilter = cloud.magFilter = LinearFilter; cloud.wrapS = cloud.wrapT = cloud.wrapR = RepeatWrapping; cloud.unpackAlignment = 1; cloud.needsUpdate = true; return cloud; };
export class Fog {
  constructor(L, S, top) {
    const u = this.u = { uH: { value: new Vector3(L / 2 - .05, (S / 2 + top) / 2, S / 2 - .05) }, uO: { value: (top - S / 2) / 2 }, uCam: { value: new Vector3() }, uF: { value: -9 }, uAge: { value: 0 }, uA: { value: 0 }, uIdle: { value: .05 }, uT: { value: 0 }, uN: { value: cloudTex() }, uC: { value: new Color(COL.fog) }, uS: { value: new Color(COL.signal) } };
    const m = new ShaderMaterial({ glslVersion: GLSL3, uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, side: BackSide, fog: false,
      vertexShader: 'out vec3 vP; uniform float uO; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., uO, 0.), 1.); }',
      fragmentShader: /* glsl */`precision highp float; precision highp sampler3D; in vec3 vP; out vec4 o; uniform vec3 uH, uCam, uC, uS; uniform float uF, uAge, uA, uT, uIdle; uniform sampler3D uN;
        void main(){ vec3 rd = normalize(vP - uCam); rd += 1e-6 * (step(0., rd) * 2. - 1.); vec3 inv = 1. / rd, a = (-uH - uCam) * inv, b = (uH - uCam) * inv, lo = min(a, b), hi = max(a, b); float t0 = max(max(max(lo.x, lo.y), lo.z), 0.), t1 = min(min(hi.x, hi.y), hi.z); if (t1 <= t0) discard;
          const int N = 20; float dt = (t1 - t0) / float(N), j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec3 c = vec3(0.);
          for (int i = 0; i < N; i++) { vec3 p = uCam + rd * (t0 + (float(i) + j) * dt); float n = textureLod(uN, p * .34 + vec3(-uT * .021, uT * .013, uT * .017), 0.).r; n = smoothstep(.28, .82, n); float r2 = dot(p.yz, p.yz), w = .62 + .16 * uAge, back = uF - p.x;
            float cloud = smoothstep(-.06, .22, back) * exp(-max(back - .7, 0.) * .55) * exp(-r2 / (w * w)) * (.35 + 1.5 * n); float front = exp(-back * back * 90.) * exp(-r2 * 1.5);
            c += (uC * cloud * 1.5 + uS * front * 1.6 * exp(-max(uF + uH.x, 0.) * .5)) * uA * dt; c += uC * uIdle * n * exp(-r2 * .35) * dt; }
          o = vec4(c, 1.); }` });
    const b = new Mesh(new BoxGeometry(L - .1, S / 2 + top, S - .1), m); b.renderOrder = 3; b.frustumCulled = false; this.mesh = b; this.inv = new Matrix4();
  }
  // age: distance the first light has gone since it entered the scatterer
  set(age, L, cam, time) { const u = this.u; u.uAge.value = Math.max(0, age); u.uF.value = Math.min(age, L * 1.4) - L / 2; u.uA.value = age < 0 ? 0 : Math.min(1, age * 3) * Math.exp(-Math.max(0, age - L) * .42); u.uT.value = time; this.mesh.updateMatrixWorld(); this.inv.copy(this.mesh.matrixWorld).invert(); u.uCam.value.copy(cam).applyMatrix4(this.inv); u.uCam.value.y -= u.uO.value; }
}

// photon paths through the scatterer: a small Monte Carlo with forward-peaked scattering
export class Paths {
  constructor(L, R = .8, n = 110, free = .34, g = .72, S = 1.35) {
    const p = [], s = [], k = []; let q = 4242; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, dir = new Vector3(), up = new Vector3(), a = new Vector3(), b = new Vector3();
    const seg = (x, y, sx, sy, w) => { p.push(x.x, x.y, x.z, y.x, y.y, y.z); s.push(sx, sy); k.push(w, w); };
    this.exits = []; for (let i = 0; i < n; i++) {
      const rr = R * Math.sqrt(r()), th = r() * 6.283; let x = new Vector3(-L / 2, rr * Math.cos(th), rr * Math.sin(th)), d = new Vector3(1, 0, 0), l = 0, ev = 0; const w = .5 + .5 * r();
      for (let j = 0; j < 46; j++) { const f = -Math.log(1 - r() * .999) * free, y = x.clone().addScaledVector(d, f); let out = false; if (y.x > L / 2 || y.x < -L / 2) { const c = ((d.x > 0 ? L / 2 : -L / 2) - x.x) / d.x; y.copy(x).addScaledVector(d, c); out = true; } if (Math.abs(y.y) > S || Math.abs(y.z) > S) out = true; const e = l + x.distanceTo(y); seg(x, y, l, e, w); x = y; l = e;
        if (out) { if (d.x > .15 && x.x > L / 2 - .01) { const z = x.clone().addScaledVector(d, 2.6); const m = 5; for (let t = 0; t < m; t++) seg(x.clone().lerp(z, t / m), x.clone().lerp(z, (t + 1) / m), l + 2.6 * t / m, l + 2.6 * (t + 1) / m, w * (1 - t / m) * .8); } break; }
        ev++; const c = g ? (1 + g * g - ((1 - g * g) / (1 - g + 2 * g * r())) ** 2) / (2 * g) : 2 * r() - 1, sn = Math.sqrt(1 - c * c), ph = r() * 6.283; up.set(0, 1, 0); if (Math.abs(d.y) > .9) up.set(1, 0, 0); a.crossVectors(d, up).normalize(); b.crossVectors(d, a); dir.copy(d).multiplyScalar(c).addScaledVector(a, sn * Math.cos(ph)).addScaledVector(b, sn * Math.sin(ph)); d = dir.clone().normalize(); }
    }
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); geo.setAttribute('s', new BufferAttribute(new Float32Array(s), 1)); geo.setAttribute('k', new BufferAttribute(new Float32Array(k), 1));
    this.u = { uT: { value: -9 }, uC: { value: new Color(COL.fog) }, uA: { value: 1 }, uTail: { value: .55 } }; this.mesh = new LineSegments(geo, glowMat({ uniforms: this.u, vertexShader: 'attribute float s, k; varying float vS, vK; void main(){ vS = s; vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vS, vK; uniform float uT, uA, uTail; uniform vec3 uC; void main(){ float d = uT - vS; if (d < 0.) discard; float a = exp(-d / uTail) + 2.2 * exp(-d * d * 160.); a *= vK * uA; if (a < .004) discard; gl_FragColor = vec4(mix(uC, vec3(1.), .25 * exp(-d * d * 60.)) * a, 1.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
}

// soft light spilled on the table top under a pulse
export class Spill {
  constructor(color, size = 5) { this.u = { uC: { value: new Color(color) }, uA: { value: 0 } }; this.mesh = new Mesh(new PlaneGeometry(size, size), glowMat({ uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform vec3 uC; uniform float uA; void main(){ float r2 = dot(v, v); gl_FragColor = vec4(uC * uA * (exp(-r2 * 5.) * .5 + exp(-r2 * 26.) * .5) * (1. - smoothstep(.6, 1., r2)), 1.); }' })); this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = .02; this.mesh.renderOrder = 1; }
  at(x, z, a) { this.mesh.position.x = x; this.mesh.position.z = z; this.u.uA.value = a; this.mesh.visible = a > .003; }
}
// fine dust in the air, visible only where it is lit
export class Dust {
  constructor(n = 700, box = [26, 7, 20], at = [-1, 3.4, -4]) { const p = new Float32Array(n * 3), k = new Float32Array(n); let s = 17; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) p[i * 3 + j] = at[j] + (r() - .5) * box[j]; k[i] = r(); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('k', new BufferAttribute(k, 1)); this.g = g; this.u = { uT: { value: 0 }, uPx: { value: 1 } }; this.mat = glowMat({ uniforms: this.u, vertexShader: 'attribute float k; uniform float uT, uPx; varying float a; void main(){ vec3 p = position + .35 * vec3(sin(uT * .13 + k * 40.), sin(uT * .09 + k * 70.), cos(uT * .11 + k * 55.)); vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = uPx * (14. + 26. * k) / max(.3, -m.z); a = (.25 + .75 * k) * (.55 + .45 * sin(uT * (.3 + k) + k * 90.)); }', fragmentShader: 'varying float a; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; gl_FragColor = vec4(vec3(.55, .72, 1.) * a * .13 * (1. - r), 1.); }' }); }
}

// Surface of equal phase of a beam with twist ℓ = 2: both arms of the double helix together form one twisted ribbon.
export class Helix {
  constructor({ a, b, r0, r1, lambda, color, power = 1, seg = 60 }) {
    const L = a.distanceTo(b), nx = Math.ceil(L / lambda * seg / 2), nv = 14, pos = new Float32Array((nx + 1) * (nv + 1) * 3), idx = []; for (let i = 0, k = 0; i <= nx; i++) for (let j = 0; j <= nv; j++, k++) { pos[k * 3] = i / nx; pos[k * 3 + 1] = j / nv * 2 - 1; } for (let i = 0; i < nx; i++) for (let j = 0; j < nv; j++) { const q = i * (nv + 1) + j; idx.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx); const d = b.clone().sub(a).normalize();
    this.power = power; const u = this.u = { uA: { value: a.clone() }, uD: { value: d }, uL: { value: L }, uR: { value: new Vector2(r0, r1) }, uLam: { value: lambda }, uT: { value: 0 }, uC: { value: new Color(color) }, uP: { value: power } };
    this.mesh = new Mesh(g, glowMat({ uniforms: u,
      vertexShader: /* glsl */`uniform vec3 uA, uD; uniform float uL, uLam, uT; uniform vec2 uR; varying float vV, vU, vF; void main(){ float x = position.x * uL, r = mix(uR.x, uR.y, position.x), ph = 3.14159265 * (x - uT) / uLam; vec3 up = vec3(0., 1., 0.), sd = normalize(cross(uD, up)), e = cos(ph) * up + sin(ph) * sd, e2 = -sin(ph) * up + cos(ph) * sd; float q = position.y * r; vec3 p = uA + uD * x + e * q; vec4 w = modelMatrix * vec4(p, 1.); vec3 n = normalize(mat3(modelMatrix) * cross(e, uD * uLam + e2 * 3.14159265 * q)); vec3 v = normalize(cameraPosition - w.xyz); vF = abs(dot(n, v)); vV = position.y; vU = position.x; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`varying float vV, vU, vF; uniform vec3 uC; uniform float uP; void main(){ /* at the edge of a triangle these can lie a little outside of their range, and pow() of a negative number is not a number */ float r = min(abs(vV), 1.), k = 2.4025 * r * r, ring = k * exp(1. - k), rim = clamp(1. - vF, 0., 1.); float a = ring * (.16 + .55 * pow(rim, 1.6)) + .55 * smoothstep(.95, 1., r); a *= smoothstep(0., .05, vU) * (1. - smoothstep(.93, 1., vU)); gl_FragColor = vec4(uC * a * uP + vec3(1.) * a * a * .12 * uP, 1.); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
}
