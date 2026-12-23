// Panel building blocks, labels on the 3D view and the dialog with the figures of the papers.
import { el, svg, fmt } from './charts.js';
import { PAPERS } from './data.js';
export { el, svg, fmt };

export function pills(label, items, value, on, show = true) {
  const bs = items.map(([v, t, sub]) => el('button', { type: 'button', class: 'pill', 'aria-pressed': String(v === value), onclick: () => { set(v); on(v); } }, t, sub && el('small', { text: sub }))), g = el('div', { class: 'pills', role: 'group', 'aria-label': label }, bs), set = v => items.forEach(([k], i) => bs[i].setAttribute('aria-pressed', String(k === v)));
  const box = show ? el('div', {}, el('span', { class: 'lab', text: label }), g) : g; box.set = set; return box;
}
export function slider({ label, min, max, step = 1, value, show = String, on, color }) {
  const out = el('b'), r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label }), set = v => { r.value = v; r.style.setProperty('--p', (v - min) / (max - min) * 100 + '%'); out.textContent = show(+v); r.setAttribute('aria-valuetext', show(+v)); }; if (color) r.style.setProperty('--trk', color);
  r.addEventListener('input', () => { set(+r.value); on(+r.value); }); const box = el('div', { class: 'sl' }, el('div', { class: 'row' }, el('span', { text: label }), out), r); box.set = set; box.input = r; set(value); return box;
}
// number tiles: [{ v, from, unit, text, src, wide }]
export function kpis(list) { const g = el('div', { class: 'kpis' }); g.set = l => g.replaceChildren(...l.map(k => el('div', { class: 'kpi' + (k.wide ? ' wide' : '') }, el('div', { class: 'v' }, k.from != null && el('s', { text: k.from + ' → ' }), k.v, k.unit && el('u', { text: k.unit })), el('p', { text: k.text }), k.src && el('small', { text: k.src })))); g.set(list); return g; }

const cite = p => el('p', {}, `${p.authors}. `, el('i', { text: p.title }), `. ${p.journal} ${p.where}. `, el('a', { href: p.url, target: '_blank', rel: 'noopener', text: p.url.replace('https://', '') }));
// "In the paper" box
export function paper(id, text, figs = []) {
  const p = PAPERS[id]; return el('div', { class: 'paper' }, el('span', { class: 'cap', text: `In paper ${p.n}: ${p.journal}, 2026` }), el('p', { text }), el('div', { class: 'row' }, figs.map(f => el('button', { type: 'button', class: 'btn', onclick: () => figure(f), text: FIGS[f].btn })), el('a', { class: 'btn', href: p.url, target: '_blank', rel: 'noopener', text: 'Read the paper ↗' })));
}
// Figures of the papers. Paper 1 is CC BY-NC-ND: its figures are shown whole and unchanged. Paper 2 is CC BY.
export const FIGS = {
  p1f1: { p: 'p1', n: 'Fig. 1', btn: 'Show Fig. 1', cap: 'Ballistic and diffusive light, the two pulses at the film, and the green power against the gate delay.' },
  p1f2: { p: 'p1', n: 'Fig. 2', btn: 'Show Fig. 2', cap: 'The resolution target without any scatterer: infrared picture and green picture.' },
  p1f3: { p: 'p1', n: 'Fig. 3', btn: 'Show Fig. 3', cap: 'Direct pictures (a–c) and time-gated pictures (g–i) through static diffusers, with line cuts.' },
  p1f4: { p: 'p1', n: 'Fig. 4', btn: 'Show Fig. 4', cap: 'Twisted light, ℓ = 2, without a scatterer and through both diffusers: beam profiles and profiles behind a cylindrical lens.' },
  p1f5: { p: 'p1', n: 'Fig. 5', btn: 'Show Fig. 5', cap: 'Scintillation index maps and histograms for moving beads and for rotating diffusers.' },
  p2f1: { p: 'p2', n: 'Fig. 1', btn: 'Show Fig. 1', cap: 'Setup, permittivity of the film and the two stages of DeepTimeGate.' },
  p2f3: { p: 'p2', n: 'Fig. 3', btn: 'Show Fig. 3', cap: 'PSNR, SSIM and IoU of the raw gated pictures, of the U-Net alone and of DeepTimeGate.' },
  p2f5: { p: 'p2', n: 'Fig. 5', btn: 'Show Fig. 5', cap: 'Reconstructions of the resolution chart and of twisted light, and where the network looks.' }
};
export let assetBase = 'assets/';
function figure(f) {
  const d = document.getElementById('dlg'), F = FIGS[f], p = PAPERS[F.p]; d.replaceChildren(el('header', {}, el('b', { text: `Paper ${p.n}, ${F.n}` }), el('button', { type: 'button', class: 'btn', onclick: () => d.close(), text: 'Close' })), el('div', { class: 'im', tabindex: '0' }, el('img', { src: `${assetBase}fig/${f}.webp`, alt: F.cap })), el('footer', {}, F.cap + ' ', `Figure reproduced unchanged from ${p.short}, `, el('a', { href: p.url, target: '_blank', rel: 'noopener', text: p.url.replace('https://doi.org/', 'doi:') }), ', licensed under ', el('a', { href: p.licUrl, target: '_blank', rel: 'noopener', text: p.lic }), '.')); d.showModal(); d.onclick = e => { if (e.target === d) d.close(); };
}
export function footer() {
  return el('div', { class: 'foot' }, el('p', {}, el('b', { text: 'What is measured, what is modelled. ' }), 'Charts and pictures marked “measured” come from the two papers. Everything marked “model” is computed live in your browser by a simplified wave-optics model that was tuned to the picture quality in the papers. The bench is not drawn to scale, and the angle between the beams is exaggerated.'), cite(PAPERS.p1), cite(PAPERS.p2), el('p', { text: '† These authors contributed equally.' }));
}
// draws a grey map with a colour ramp into a canvas
export function paint(cv, data, n, ramp) {
  const lut = paint.lut ??= {}, L = lut[ramp] ??= (() => { const st = { violet: ['#000004', '#2a1470', '#7a4bff', '#c8b0ff', '#ffffff'], green: ['#000201', '#04401a', '#18d653', '#b6ffc9', '#ffffff'], cyan: ['#000204', '#07394f', '#22bfe6', '#b5f1ff', '#ffffff'], grey: ['#000000', '#3b3f46', '#878d97', '#cfd4dc', '#ffffff'] }[ramp].map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))), o = new Uint8Array(768); for (let i = 0; i < 256; i++) { const t = i / 255 * 4, k = Math.min(3, t | 0), f = t - k; for (let j = 0; j < 3; j++) o[i * 3 + j] = st[k][j] + (st[k + 1][j] - st[k][j]) * f; } return o; })();
  if (cv.width !== n) { cv.width = cv.height = n; } const g = cv.getContext('2d'), im = g.createImageData(n, n), d = im.data; for (let i = 0; i < n * n; i++) { const v = data[i] * 3; d[i * 4] = L[v]; d[i * 4 + 1] = L[v + 1]; d[i * 4 + 2] = L[v + 2]; d[i * 4 + 3] = 255; } g.putImageData(im, 0, 0);
}

// ----------------------------------------------------------------------------------- names pinned to the parts
export class Labels {
  constructor(stage, onpick) { this.stage = stage; this.box = document.getElementById('labels'); this.svg = document.getElementById('leads'); this.on = true; this.items = []; this.onpick = onpick; }
  // items: { id, text, at: Vector3 | () => Vector3, color, part, plain }
  set(items) {
    this.items = items.map(it => { const d = el(it.part ? 'button' : 'div', { class: 'lb' + (it.part ? '' : ' plain'), ...(it.part ? { type: 'button', onclick: () => this.onpick(it.part) } : {}) }, it.color && el('i', { style: `--c:${it.color}` }), it.text), ln = svg('line'), dt = svg('circle', { r: 2.4 }); return { ...it, d, ln, dt, w: 0 }; }); this.box.replaceChildren(...this.items.map(i => i.d)); this.svg.replaceChildren(...this.items.flatMap(i => [i.ln, i.dt])); this.dirty = true;
  }
  mark(part) { for (const i of this.items) i.d.classList.toggle('on', !!part && i.part === part); }
  update() {
    const v = this.on; this.box.style.display = this.svg.style.display = v ? '' : 'none'; if (!v || !this.items.length) return; const { w, h } = this.stage, top = 46, low = this.floor ?? 27; if (this.dirty) { for (const i of this.items) { i.w = i.d.offsetWidth; i.h = i.d.offsetHeight || 22; } this.dirty = false; }
    const vis = []; for (const i of this.items) { const p = this.stage.project(typeof i.at === 'function' ? i.at() : i.at, i.p ??= {}), ok = !p.behind && p.x > 4 && p.x < w - 4 && p.y > 20 && p.y < h - (low > 27 ? low - 12 : 8) && (!i.when || i.when()); i.d.style.opacity = ok ? 1 : 0; i.d.style.pointerEvents = ok && i.part ? '' : 'none'; i.ln.style.display = i.dt.style.display = ok ? '' : 'none'; if (ok) vis.push(i); }
    vis.sort((a, b) => b.p.y - a.p.y); const done = []; for (const i of vis) { const x = Math.min(w - i.w - 6, Math.max(6, i.p.x - i.w / 2 + (i.dx ?? 0))); let y = i.p.y - (i.dy ?? 30) - i.h, g = 0; for (; g < 12; g++) { const hit = done.find(o => x < o.x + o.w + 5 && x + i.w + 5 > o.x && y < o.y + o.h + 4 && y + i.h + 4 > o.y); if (!hit) break; y = hit.y - i.h - 5; } y = Math.max(top, Math.min(h - i.h - low, y)); const nx = i.x0 === undefined ? x : i.x0 + (x - i.x0) * .35, ny = i.y0 === undefined ? y : i.y0 + (y - i.y0) * .35; i.x0 = nx; i.y0 = ny; done.push({ x, y, w: i.w, h: i.h }); i.d.style.transform = `translate(${nx.toFixed(1)}px,${ny.toFixed(1)}px)`; const lx = Math.min(nx + i.w - 8, Math.max(nx + 8, i.p.x)); i.ln.setAttribute('x1', lx); i.ln.setAttribute('y1', ny + i.h); i.ln.setAttribute('x2', i.p.x); i.ln.setAttribute('y2', i.p.y); i.dt.setAttribute('cx', i.p.x); i.dt.setAttribute('cy', i.p.y); }
  }
}
