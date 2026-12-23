// Shared materials and small textures, all made in code.
import { MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, CanvasTexture, SRGBColorSpace, RepeatWrapping, AdditiveBlending, DoubleSide, Color, DataTexture, RGBAFormat, LinearFilter, LinearMipmapLinearFilter } from 'three';

export const COL = { signal: '#ff4a30', gate: '#ffb62e', fog: '#8f5bff', green: '#3dff6e', ito: '#38d6c4', ink: '#eaf1ff' };
export const FONT = '"Space Grotesk", "Inter", system-ui, sans-serif';

export function canvasTex(w, h, paint, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); paint(g, w, h);
  const t = new CanvasTexture(c); if (srgb) t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); }
  t.repaint = p => { g.clearRect(0, 0, w, h); (p ?? paint)(g, w, h); t.needsUpdate = true; }; return t;
}
// fine brushed or grainy surface, used as a roughness map
const grain = (stretch, seed = 1) => { const n = 128, d = new Uint8Array(n * n * 4); let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let y = 0; y < n; y++) { let v = 150; for (let x = 0; x < n; x++) { v = stretch ? v * .86 + (110 + r() * 110) * .14 : 120 + r() * 100; const i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } } const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(3, 3); t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };

const M = {};
export function mats() {
  if (M.ready) return M; const brushed = grain(true, 7), fine = grain(false, 3);
  M.black = new MeshStandardMaterial({ color: '#12161d', metalness: .72, roughness: .52, roughnessMap: fine });
  M.dark = new MeshStandardMaterial({ color: '#232b37', metalness: .86, roughness: .5, roughnessMap: brushed });
  M.steel = new MeshStandardMaterial({ color: '#97a2b1', metalness: 1, roughness: .52, roughnessMap: brushed });
  M.brass = new MeshStandardMaterial({ color: '#c99a4b', metalness: 1, roughness: .36 });
  M.body = new MeshStandardMaterial({ color: '#1b2330', metalness: .55, roughness: .55, roughnessMap: fine });
  M.shell = new MeshStandardMaterial({ color: '#d5dce6', metalness: .35, roughness: .5, roughnessMap: fine });
  M.red = new MeshStandardMaterial({ color: '#a3231d', metalness: .7, roughness: .42, roughnessMap: fine });
  M.blue = new MeshStandardMaterial({ color: '#22458c', metalness: .7, roughness: .42, roughnessMap: fine });
  M.mirror = new MeshStandardMaterial({ color: '#ffe3b0', metalness: 1, roughness: .06 });
  M.hole = new MeshBasicMaterial({ color: '#020305' });
  // glass is drawn twice: a faint tinted body, and its reflections added on top
  M.glassBody = new MeshStandardMaterial({ color: '#8fc3ff', transparent: true, opacity: .09, roughness: .1, metalness: 0, depthWrite: false, side: DoubleSide });
  M.glassGlint = new MeshPhysicalMaterial({ color: '#000000', roughness: .05, metalness: 0, ior: 1.6, specularIntensity: 1, envMapIntensity: 1.5, transparent: true, blending: AdditiveBlending, depthWrite: false });
  M.frost = new MeshStandardMaterial({ color: '#c9d6ea', transparent: true, opacity: .34, roughness: .95, metalness: 0, depthWrite: false, side: DoubleSide });
  // a sharp highlight of the key light must not outshine the laser light: cap what glass and metal can reflect
  const cap = (m, v) => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = min(outgoingLight, vec3(${v.toFixed(2)}));\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'cap' + v; };
  cap(M.glassGlint, .7); cap(M.glassBody, .8); for (const k of ['steel', 'brass', 'mirror', 'dark', 'black', 'shell', 'body', 'red', 'blue']) cap(M[k], 1.1);
  M.ready = true; return M;
}
// a self-lit part whose brightness is animated
export const lit = (c, i = 1) => { const m = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i), toneMapped: false }); m.base = new Color(c); m.power = v => m.color.copy(m.base).multiplyScalar(v); return m; };

export const NOISE = /* glsl */`
  float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1,0)), f.x), mix(h12(i + vec2(0,1)), h12(i + vec2(1,1)), f.x), f.y); }`;
export const glowMat = (opts) => new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false, toneMapped: false, ...opts });
