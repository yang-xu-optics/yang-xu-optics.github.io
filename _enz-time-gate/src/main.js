// ENZ Time-Gate Bench: start-up, the frame loop and the wiring between the views, the 3D scenes and the wave model.
import { Raycaster, Vector2 } from 'three';
import { Stage, clamp } from './gfx/stage.js';
import { BenchScene, T_END } from './gfx/bench.js';
import { LoafScene } from './gfx/loaf.js';
import { BrainScene } from './gfx/brain.js';
import { SCREENS } from './gfx/parts.js';
import { VIEWS, LEG, PARTS } from './views.js';
import { Labels, el, footer, paper } from './ui.js';
import { usaf, vortex } from './targets.js';

const q = new URLSearchParams(location.search), $ = id => document.getElementById(id), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || q.get('motion') === 'off';
const app = window.app = { base: new URL('../assets/', import.meta.url).href, still: reduced, motion: !reduced, clock: { T: -.3, run: true, from: -.3, to: T_END, v: 4, hold: 1 }, agitate: 1 };

// ------------------------------------------------------------------------------------------- the wave model
const TARGET = { chart: { amp: usaf(256) }, phase: (({ amp, ph }) => ({ amp, phase: ph }))(vortex(256, 2, .25)) }, small = k => k === 'phase' ? (({ amp, ph }) => ({ amp, phase: ph }))(vortex(128, 2, .25)) : { amp: usaf(128) };
const worker = new Worker(new URL('worker.js?v=%BUILD%', import.meta.url), { type: 'module' }), waiting = new Map(), cache = new Map(); let nid = 1, inWorker = null, onlive = null, liveId = 0;
worker.onmessage = e => { const m = e.data; if (m.type === 'live') { if (m.id === liveId) onlive?.(m); return; } if (m.type === 'error') { console.error('worker', m.text); return; } waiting.get(m.id)?.(m); };
worker.onerror = e => console.error('worker', e.message);
app.post = m => worker.postMessage(m);
const ask = (m, last) => new Promise(ok => { const id = nid++, all = {}; waiting.set(id, r => { const { type, id: _, ...rest } = r; Object.assign(all, rest); if (type === last) { waiting.delete(id); ok(all); } }); worker.postMessage({ ...m, id }); });
app.still_ = (scat, sample = 'chart') => { const key = sample + '|' + scat; app.stillKey = key; if (!cache.has(key)) { inWorker = key; cache.set(key, ask({ type: 'still', ...TARGET[sample], scat }, 'still')); } return cache.get(key).then(m => { app.stillNow = m; return m; }); };
app.scatter = (scat, sample = 'chart') => { const v = app.view; app.bench.setScatterer(scat); return app.still_(scat, sample).then(m => { if (app.view !== v || app.stillKey !== sample + '|' + scat) return; app.bench.setImages(m); if (sample === 'chart' && app.chartIs !== 'usaf') { app.chartIs = 'usaf'; app.bench.parts.chart.setMap(TARGET.chart.amp, 256); } v.images?.(app, m); }); };
app.dropStill = () => { app.chartIs = null; inWorker = null; };
let gateBusy = false, gateNext = null;
app.gate = async (tau, width) => { gateNext = [tau, width]; if (gateBusy) return; gateBusy = true; while (gateNext) { const [t, w] = gateNext; gateNext = null; if (inWorker !== 'chart|fog') { inWorker = 'chart|fog'; await ask({ type: 'still', ...TARGET.chart, scat: 'fog' }, 'still'); } const m = await ask({ type: 'gate', tau: t, width: w }, 'gate'); if (app.view.result) app.view.result(app, m); } gateBusy = false; };
const demo = {}; let ownN = 0;
app.own = async ({ key, ...m }) => { if (key && demo[key]) return demo[key]; inWorker = null; const n = ++ownN, r = await ask({ type: 'own', base: app.base, ...m }, 'own'); if (key) demo[key] = r; return key || n === ownN ? r : null; };
app.live = o => { if (!o) { liveId = 0; onlive = null; app.post({ type: 'stop' }); return; } liveId = nid++; const v = app.view; onlive = m => { if (app.view === v) v.frame(app, m); }; app.post({ type: 'live', id: liveId, ...small(o.sample), ...o, pause: !app.motion }); };
app.withNet = () => { const v = app.view, st = v.step; app.own({ key: 'demo', acts: true, scat: 'fog', amp: TARGET.chart.amp }).then(m => { if (app.view === v && v.step === st) { app.bench.setImages(m); app.bench.show('N', m.net, 128); } }); };

// Picture screens hang where the window has room for them: in a row along the top, or in two rows on a phone.
// Returns the free space that is left for the scene, and `at(pose, depth)` for the places in the scene.
app.wall = (n, { cols, side = .035, gap = .03, maxH = .37, corners = false, end = false, dy = 0 } = {}) => {
  const { w, h, margin } = stage, asp = w / h, top = margin.t / h, room = 1 - top - margin.b / h; cols ??= (asp < .95 || w < 520) && n > 3 ? 2 : n; const rows = Math.ceil(n / cols), vg = .022; if (cols === 2 && n > 3) { maxH = .55; dy = 0; } maxH = Math.min(maxH, Math.max(.12, room * .7)); let k = 1, lab, fh, fw; // the scene below keeps some room even in a low window
  const fit = (1 - 2 * side - gap * (cols - 1)) / cols, size = () => { lab = k > 1.3 ? .118 * k : .165 * k; fh = maxH / rows / (1 + lab); fw = fh / asp; if (fw > fit) { fw = fit; fh = fw * asp; } }; size(); k = Math.max(1, 172 / (fw * w)); size(); const cw = k > 1 ? Math.max(fw, 104 / w) : fw; if (cw > fw) gap = .012; // k: titles stay readable on small screens; cw: and have room for themselves
  const total = cw * cols + gap * (cols - 1), x0 = end && asp > .95 ? 1 - side - total : (1 - total) / 2, hb = rows * fh * (1 + lab) + vg * (rows - 1), y0 = top + dy;
  const cells = Array.from({ length: n }, (_, i) => { const c = i % cols, r = i / cols | 0; return { x: corners ? (i ? 1 - side - cw + fw / 2 : side + fw / 2) : x0 + fw / 2 + c * (cw + gap), y: y0 + fh * lab + fh / 2 + r * (fh * (1 + lab) + vg) }; });
  return { m: { t: hb + dy + .012 }, fw, fh, at: (pose, depth = 7, turn = .82) => { const cam = stage.solve(pose).pos; return cells.map(c => { const q = stage.place(pose, c.x, c.y, depth); return { p: q.at.toArray(), k, s: fw * q.w, ry: Math.atan2(cam.x - q.at.x, cam.z - q.at.z) * turn }; }); } };
};
// the same for the screens of the bench: names, titles and where their light comes from
app.screens = (keys, t, from = {}, o = {}) => ({ wall: null, prep() { this.wall = app.wall(keys.length, o); return this.wall.m; }, hang(pose) { const q = this.wall.at(pose, o.depth ?? 7, o.turn); app.bench.placeScreens(Object.fromEntries(keys.map((k, i) => [k, { p: q[i].p, ry: q[i].ry, k: q[i].k, s: q[i].s / 4.3, t: t[k], from: k in from ? from[k] : undefined }]))); } });

// ------------------------------------------------------------------------------------------------- the clock
app.flight = (from, to, v, hold = .6) => { app.clock = { T: app.motion ? from : clamp(21.55, from + (to - from) * .55, to), run: app.motion && app.clock.run !== false, from, to, v, hold, wait: 0 }; };
app.play = on => { app.clock.run = on; if (on && app.clock.T >= app.clock.to) app.clock.T = app.clock.from; if (on && !app.motion) motion(true); };
function advance(dt) { const c = app.clock; if (!c.run) return; if (c.T >= c.to) { c.wait += dt; if (c.wait > c.hold) { c.T = c.from; c.wait = 0; } } else c.T = Math.min(c.to, c.T + c.v * dt); }

// ------------------------------------------------------------------------------------------------- the panel
const nav = el('nav', { class: 'modes', 'aria-label': 'Views' }), holder = el('div'), buttons = {}, info = el('div', { class: 'info', role: 'status', hidden: true });
for (const v of VIEWS) nav.append(buttons[v.id] = el('button', { type: 'button', class: v.full ? 'full' : '', 'aria-pressed': 'false', onclick: () => app.go(v.id) }, el('b', { text: v.name }), el('small', { text: v.tag })));
$('panel').append(el('header', {}, el('h1', { text: 'ENZ Time-Gate Bench' }), el('p', { text: 'See through scattering with a film thinner than the wavelength of light. An interactive tour of two papers.' })), nav, info, holder, footer());
app.pick = k => { const t = PARTS[k]; if (!t) { info.hidden = true; labels.mark(null); return; } info.replaceChildren(el('b', { text: t[0] }), el('p', { text: t[1] }), el('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => app.pick(null), text: '✕' })); info.hidden = false; labels.mark(k); for (const c of document.querySelectorAll('.chips button')) c.classList.toggle('on', c.dataset.part === k); if (info.getBoundingClientRect().top < 0 || info.getBoundingClientRect().bottom > innerHeight) info.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }); };

let labels, stage, ready = false; const scenes = {};
app.relabel = () => { labels.set(app.view.labels?.(app) ?? []); };
// camera pose of the current view for the present shape of the window; hangs the screens on the way
const pose = () => { const v = app.view, small = stage.w < 700; stage.margin = { l: small ? 8 : 16, r: small ? 8 : 16, t: small ? 50 : 66, b: small ? 26 : 38, ...v.margin?.(app, small) }; const hung = v.screens?.(app), m = hung?.prep(), p = v.pose(stage.w / stage.h, app); p.m = { ...p.m, ...m }; labels.floor = v.id === 'how' ? stage.margin.b - (small ? 0 : 8) : 27; hung?.hang(p); v.layout?.(app, p); return p; };
app.aim = sec => stage.goto(pose(), sec);
app.go = (id, first = false) => {
  const v = VIEWS.find(x => x.id === id) ?? VIEWS[0], old = app.view; if (v === old) return; old?.leave?.(app); app.view = v; app.pick(null); for (const [k, b] of Object.entries(buttons)) b.setAttribute('aria-pressed', String(k === v.id));
  v.panel ??= el('section', { class: 'view', 'aria-label': v.name }, el('h2', { text: v.name }), v.build(app)); holder.replaceChildren(v.panel); if (!first) { const pn = $('panel'); if (pn.scrollHeight > pn.clientHeight + 4) pn.scrollTo({ top: Math.min(pn.scrollTop, holder.offsetTop - 200) }); }
  $('badge').className = 'badge model'; $('badge').replaceChildren('Model', el('span', { class: 'x', text: ': ' + v.sim })); $('legend').replaceChildren(...v.legend.map(k => el('span', {}, el('i', { style: `--c:${LEG[k][0]}` }), LEG[k][1], el('span', { class: 'x', text: LEG[k][2] }))));
  const jump = () => { for (const [k, s] of Object.entries(scenes)) s.root.visible = k === v.scene; if (v.scene !== 'bench') { app.bench.finish(false); for (const g of Object.values(stage.glow)) g.intensity = 0; } if (v.scene !== 'loaf') app.loaf.twins.update(false); if (v.scene !== 'brain') app.brain.twins.update(false); stage.final.uniforms.uExposure.value = v.scene === 'bench' ? 1.18 : 1.1; if (v.scene === 'bench') app.bench.arrive(); v.enter(app); stage.shadows(); app.relabel(); };
  if (!old) { jump(); const p = pose(); if (!app.motion || q.has('view') || q.has('mode') || q.has('hold')) stage.goto(p, 0); else { stage.goto({ ...p, key: null, az: p.az - .62, el: p.el + .26, zoom: 1.55 }, 0); stage.goto(p, 4.2); } } else if (old.scene === v.scene) { jump(); app.aim(1.8); } else { fade.to = 0; fade.then = () => { jump(); app.aim(0); stage.idle = 0; fade.to = 1; }; }
  if (!first) { const u = new URL(location.href); u.searchParams.set('view', v.id); history.replaceState(null, '', u); document.body.dataset.view = v.id; if (parent !== window) parent.postMessage({ enzView: v.id }, location.origin); }
};
const fade = app.fade = { v: 0, to: 1, then: null };
function motion(on) { app.motion = on; stage.sway = on; $('b-motion').setAttribute('aria-pressed', String(on)); if (on && app.clock.run === false) app.clock.run = true; app.post({ type: 'pause', on: !on }); }

// --------------------------------------------------------------------------------------------------- start
function start() {
  const cv = $('gl'), box = $('stage'); stage = app.stage = new Stage(cv, { low: q.get('quality') === 'low', still: reduced }); stage.sway = !reduced; if (q.has('dpr')) { stage.dprMax = +q.get('dpr'); stage.dpr = stage.dprMax; }
  labels = app.labels = new Labels(stage, k => app.pick(k)); app.bench = scenes.bench = new BenchScene(stage); app.loaf = scenes.loaf = new LoafScene(stage); app.brain = scenes.brain = new BrainScene(stage);
  let frames = 0, time = 0; const size = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; const u = stage.user; stage.size(w, h); if (app.view) { const p = pose(); if (!u) stage.goto(p, 0); } labels.dirty = true; stage.shadows(); const c = (w < 600) + [300, 340, 400].filter(q => h < q).length * 2; if (app.view && c !== size.c) app.relabel(); size.c = c; if (frames) picture(0); /* the new size has emptied the canvas */ };
  // one picture of the scene as it is now, `dt` seconds after the last one
  const picture = dt => {
    const v = app.view, b = app.bench, px = stage.h * stage.dpr / 900; stage.camera.updateMatrixWorld(); b.dust.u.uPx.value = px * 2.1; app.brain.su.uPx.value = px * 2;
    if (v.scene === 'bench') { if (dt && b.parts.tank.visible && app.motion) b.parts.tank.step(dt, app.agitate); b.setTime(app.clock.T, time); b.finish(); } else if (v.scene === 'loaf') app.loaf.update(dt, time); else app.brain.update(dt, time, app.motion);
    labels.update(); stage.render();
  };
  size(); new ResizeObserver(size).observe(box);
  app.go(q.get('view') ?? q.get('mode') ?? 'bench', true); if (q.has('step')) { const h = VIEWS[1]; h.step = clamp((+q.get('step') || 1) - 1, 0, 6); if (app.view === h) { h.set(app, h.step); app.aim(0); } }
  $('b-labels').onclick = e => { labels.on = !labels.on; e.currentTarget.setAttribute('aria-pressed', String(labels.on)); }; $('b-motion').onclick = () => motion(!app.motion); $('b-reset').onclick = () => app.aim(1.1); $('b-motion').setAttribute('aria-pressed', String(app.motion)); if (q.get('labels') === 'off') $('b-labels').click();
  pointer(cv); fontsReady(); let seen = true; new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe(cv);
  // Slower graphics get fewer pixels. While a view is open the resolution only goes down: taking it up again whenever there
  // is time to spare would make it swing back and forth. If two steps down bring nothing, the browser itself limits the
  // frame rate (a battery saver, for example): the full resolution comes back, and that rate counts as normal.
  const best = {}, auto = !q.has('dpr'); let slow = .027, open = null, wait = 0, took = [], trial = null;
  const pace = (id, raw) => {
    if (id !== open) { open = id; wait = 24; took = []; trial = null; stage.setDpr(best[id] ?? Math.min(stage.dprMax, stage.dpr * 1.2)); return; }
    if (wait) { wait--; return; } if (raw > .5) return; took.push(raw); if (took.length < 40) return;
    const t = took.sort((a, b) => a - b).slice(4, 36).reduce((s, x) => s + x / 32, 0); took = []; if (t < slow) { trial = null; return; } // without the four slowest: a hiccup is no reason
    trial ??= { t, dpr: stage.dpr, n: 0 }; if (trial.n >= 2 && t > trial.t * .9) { slow = t * 1.2; delete best[id]; stage.setDpr(trial.dpr); trial = null; return; }
    if (stage.dpr > .62) { trial.n++; wait = 10; stage.setDpr(best[id] = Math.max(.6, stage.dpr * clamp(Math.sqrt(.018 / t), .7, .88))); }
  };
  let last = performance.now(); window.__f = 0;
  const loop = now => {
    requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (document.hidden || !seen || window.__hold) return; const dt = Math.min(.05, Math.max(0, raw)), v = app.view; if (app.motion) time += dt;
    if (fade.v !== fade.to) { fade.v = fade.to ? Math.min(1, fade.v + dt / .5) : Math.max(0, fade.v - dt / .22); if (!fade.v && fade.then) { const f = fade.then; fade.then = null; f(); } } stage.fade = fade.v;
    if (window.__T !== undefined) app.clock.T = window.__T; else if (v.scene === 'bench' && app.motion) advance(dt); v.tick?.(app, dt, time); stage.update(dt, time);
    if (auto) pace(v.id, raw); if (!(frames % 6)) hud(); picture(dt); window.__f = ++frames;
    if (frames === 3) { ready = true; document.body.dataset.ready = '1'; window.__ready = 1; $('cover').classList.add('off'); }
  }; requestAnimationFrame(loop);
}
// clock and status line, top left: they get the room beside the floating screens. The second line wraps if it must;
// without room for that only the first line stays, or nothing
const hud = () => {
  const v = app.view, e = $('hud'), t = v.hud ? v.hud(app) : ''; if (t !== hud.t) { hud.t = t; e.textContent = t; } if (!t) return;
  let room = 340; for (const g of SCREENS) { const r = g.area(stage); if (r && r.y0 < 106 && r.y1 > 40 && r.x1 > 14) room = Math.min(room, Math.round(r.x0) - 28); }
  if (Math.abs(room - (hud.room ?? 1e4)) > 5) { hud.room = room; e.style.maxWidth = Math.max(0, room) + 'px'; }
  const [a, b = 0] = t.split('\n').map(l => l.length * 7.3), all = hud.room >= Math.max(a, Math.min(b, 134)); e.classList.toggle('one', !all); e.style.visibility = all || hud.room >= a ? '' : 'hidden';
};
// canvas labels are painted before the web font has arrived: paint them again afterwards
async function fontsReady() { try { await Promise.all(['600 60px "Space Grotesk"', '500 42px "Space Grotesk"', '700 80px "Space Grotesk"'].map(f => document.fonts.load(f))); } catch { return; } const b = app.bench; b.placeScreens(b.layout); app.loaf.paint(); app.loaf.relabel(); app.brain.relabel(); labels.dirty = true; if (app.view.id === 'try') app.view.enter(app); }

function pointer(cv) {
  const ray = new Raycaster(), m = new Vector2(); let down = null, drag = false, hot = null; const hit = (e, list) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(m, stage.camera); return ray.intersectObjects(list, false)[0]; }, part = e => { const v = app.view; if (v.scene === 'bench') { const h = hit(e, app.bench.pick.filter(o => o.parent.visible)); return h?.object.userData.part; } if (v.scene === 'loaf') return hit(e, [app.loaf.grab]) ? 'gateSlab' : null; return null; };
  cv.style.touchAction = 'pan-y'; stage.controls.enableZoom = false; cv.addEventListener('pointerleave', () => { stage.controls.enableZoom = false; app.loaf.want = false; });
  cv.addEventListener('pointerdown', e => { document.querySelector('.hint')?.classList.add('done'); down = [e.clientX, e.clientY]; stage.controls.enableZoom = true; if (part(e) === 'gateSlab') { drag = true; stage.controls.enabled = false; cv.setPointerCapture(e.pointerId); e.stopImmediatePropagation(); } }, true);
  cv.addEventListener('pointermove', e => { if (drag) { const r = cv.getBoundingClientRect(), t = app.loaf.tauAt(e.clientX - r.left); if (t !== null) app.view.set(app, clamp(t, -300, 900), app.view.width, true); return; } if (e.buttons || e.pointerType === 'touch') return; const k = part(e); if (k !== hot) { hot = k; cv.classList.toggle('grab', k === 'gateSlab'); cv.classList.toggle('point', !!k && k !== 'gateSlab'); app.loaf.want = k === 'gateSlab'; } });
  const up = e => { if (drag) { drag = false; stage.controls.enabled = true; return; } if (down && e.type === 'pointerup' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const k = part(e); if (k && k !== 'gateSlab') app.pick(k); } down = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  addEventListener('keydown', e => { if (e.key === 'Escape' && parent !== window && !document.getElementById('dlg').open) parent.postMessage({ enzExit: true }, location.origin); if (e.target.closest?.('input,button,dialog,select,a,summary')) return; if (e.key === ' ') { e.preventDefault(); app.play(!app.clock.run); } else if (/^[1-8]$/.test(e.key)) app.go(VIEWS[e.key - 1].id); });
}
try { const t = document.createElement('canvas'); if (!t.getContext('webgl2')) throw new Error('no WebGL2'); start(); }
catch (err) {
  // no 3D in this browser: the picture of the bench, and the figures of the papers
  console.warn('No 3D view:', err.message); const c = $('cover'); c.classList.add('fail'); c.style.backgroundImage = `url(${app.base}poster.jpg)`; c.querySelector('p').textContent = 'The interactive 3D view needs WebGL 2, which this browser does not offer or has switched off.';
  nav.remove(); info.remove(); holder.replaceChildren(el('section', { class: 'view' }, el('p', { text: 'Fog, tissue and cloudy water scatter light. A few photons still come straight through, and they arrive first. These two papers keep them with a gate made of light, and throw the rest away.' }), paper('p1', 'A femtosecond gate pulse and the first light meet in a film of indium tin oxide thinner than the wavelength. Only there does light turn from infrared to green, so a silicon camera sees the picture without the scattered light.', ['p1f1', 'p1f3', 'p1f4', 'p1f5']), paper('p2', 'DeepTimeGate, a neural network, removes the last speckle and restores the dim edges of the gated pictures.', ['p2f1', 'p2f3', 'p2f5']))); document.body.dataset.ready = '1';
}
