// A small SVG chart kit: thin marks, quiet axes, a hover read-out and a table behind every measured chart.
const NS = 'http://www.w3.org/2000/svg';
export const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c); return e; };
export const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) k === 'text' ? e.textContent = v : e.setAttribute(k, v); e.append(...kids.flat().filter(Boolean)); return e; };
export const C = { direct: '#8f6bf5', gated: '#1fae55', net: '#338ced', gate: '#ffd894', ink: '#eaf1ff', soft: '#b9c6da', muted: '#8d9cb3', grid: '#1e2837', axis: '#3a475b', surface: '#0d141e' };
export const fmt = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
const plain = v => String(v).replace('-', '−');

let uid = 0;
export class Chart {
  constructor({ title, sub, badge, w = 356, h = 204, x, y, m = {}, legend = [], table = null, note = null, label }) {
    const long = Math.max(0, ...(y.ticks ?? []).map(v => (y.fmt ?? String)(v).length)); this.w = w; this.h = h; this.m = { l: y.label && long > 3 ? 52 : 42, r: 12, t: 12, b: 36, ...m }; this.X = x; this.Y = y; this.id = 'c' + uid++;
    this.svg = svg('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': label ?? title }); this.grid = svg('g'); this.marks = svg('g', { 'clip-path': `url(#${this.id})` }); this.over = svg('g'); this.hot = svg('g', { 'pointer-events': 'none' });
    this.svg.append(svg('defs', {}, svg('clipPath', { id: this.id }, svg('rect', { x: this.m.l - 6, y: this.m.t - 7, width: w - this.m.l - this.m.r + 12, height: h - this.m.t - this.m.b + 8 }))), this.grid, this.marks, this.over, this.hot);
    this.tip = el('div', { class: 'tip', hidden: true }); this.leg = el('div', { class: 'leg' }); this.box = el('div', { class: 'plotbox' }, this.svg, this.tip);
    this.el = el('figure', { class: 'plot' }, el('figcaption', { class: 'ph' }, el('div', {}, el('b', { text: title }), sub && el('span', { class: 'sub', text: sub })), badge && badgeEl(badge)), this.leg, this.box, note && el('p', { class: 'note', text: note })); this.legend(legend); this.axes(); if (table) this.table(table);
  }
  legend(items) { this.leg.replaceChildren(...items.map(([c, t, k]) => el('span', {}, el('i', { class: 'k ' + (k ?? 'box'), style: `--c:${c}` }), t))); this.leg.hidden = !items.length; }
  table(t) { this.tab?.remove(); this.tab = el('details', { class: 'tab' }, el('summary', { text: 'Numbers' }), el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c })))))))); this.el.append(this.tab); }
  x(v) { const { min, max } = this.X; return this.m.l + (v - min) / (max - min) * (this.w - this.m.l - this.m.r); }
  y(v) { const { min, max } = this.Y; return this.h - this.m.b - (v - min) / (max - min) * (this.h - this.m.t - this.m.b); }
  axes() {
    const g = this.grid, { w, h, m, X, Y } = this; g.replaceChildren(); const t = (x, y, s, a = {}) => g.append(svg('text', { x, y, text: s, class: 'ax', ...a }));
    for (const v of Y.ticks ?? []) { const y = this.y(v); g.append(svg('line', { x1: m.l, x2: w - m.r, y1: y, y2: y, stroke: v === (Y.base ?? Y.min) ? C.axis : C.grid })); t(m.l - 7, y + 3.5, (Y.fmt ?? plain)(v), { 'text-anchor': 'end' }); }
    for (const v of X?.ticks ?? []) { const x = this.x(v); g.append(svg('line', { x1: x, x2: x, y1: h - m.b, y2: h - m.b + 4, stroke: C.axis })); t(x, h - m.b + 16, (X.fmt ?? plain)(v), { 'text-anchor': 'middle' }); }
    if (X?.label) t(m.l + (w - m.l - m.r) / 2, h - 5, X.label, { 'text-anchor': 'middle', class: 'ax lab' }); if (Y.label) t(12, m.t + (h - m.t - m.b) / 2, Y.label, { 'text-anchor': 'middle', class: 'ax lab', transform: `rotate(-90 12 ${m.t + (h - m.t - m.b) / 2})` });
  }
  path(pts) { return pts.map(([a, b], i) => (i ? 'L' : 'M') + this.x(a).toFixed(1) + ' ' + this.y(b).toFixed(1)).join(''); }
  line(key, pts, a = {}) { return this.put(key, () => svg('path', { fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...a }), e => e.setAttribute('d', this.path(pts))); }
  area(key, pts, a = {}, base = this.Y.base ?? this.Y.min) { return this.put(key, () => svg('path', a), e => e.setAttribute('d', pts.length ? this.path(pts) + `L${this.x(pts.at(-1)[0]).toFixed(1)} ${this.y(base).toFixed(1)}L${this.x(pts[0][0]).toFixed(1)} ${this.y(base).toFixed(1)}Z` : '')); }
  dots(key, pts, a = {}, r = 4) { const g = this.put(key, () => svg('g', { stroke: C.surface, 'stroke-width': 1.6, ...a }), () => {}); g.replaceChildren(...pts.map(([x, y]) => svg('circle', { cx: this.x(x).toFixed(1), cy: this.y(y).toFixed(1), r }))); return g; }
  // vertical bars with a rounded end and a square foot
  bars(key, list, a = {}) { const g = this.put(key, () => svg('g', a), () => {}); g.replaceChildren(...list.map(([x, wd, v]) => { const x0 = this.x(x), x1 = this.x(x + wd), y0 = this.y(this.Y.base ?? this.Y.min), y1 = Math.min(y0 - .01, this.y(v)), r = Math.min(3, y0 - y1, (x1 - x0) / 2); return svg('path', { d: `M${x0 + 1} ${y0}V${y1 + r}Q${x0 + 1} ${y1} ${x0 + 1 + r} ${y1}H${x1 - 1 - r}Q${x1 - 1} ${y1} ${x1 - 1} ${y1 + r}V${y0}Z` }); })); return g; }
  put(key, make, set) { this.k ??= {}; let e = this.k[key]; if (!e) { e = this.k[key] = make(); this.marks.append(e); } set(e); return e; }
  text(key, x, y, s, a = {}) { this.t ??= {}; let e = this.t[key]; if (!e) { e = this.t[key] = svg('text', { class: 'dl', ...a }); this.over.append(e); } e.setAttribute('x', x); e.setAttribute('y', y); e.textContent = s; return e; }
  rule(key, v, a = {}, axis = 'x') { this.r ??= {}; let e = this.r[key]; if (!e) { e = this.r[key] = svg('line', { stroke: C.soft, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', ...a }); this.over.append(e); } if (axis === 'x') { const x = this.x(v); e.setAttribute('x1', x); e.setAttribute('x2', x); e.setAttribute('y1', this.m.t); e.setAttribute('y2', this.h - this.m.b); } else { const y = this.y(v); e.setAttribute('y1', y); e.setAttribute('y2', y); e.setAttribute('x1', this.m.l); e.setAttribute('x2', this.w - this.m.r); } return e; }
  // read-out under the pointer. `find(xValue, yValue)` returns {x, rows: [[colour, label, value]], head, y?}
  hover(find) {
    const mv = e => { const r = this.svg.getBoundingClientRect(), k = this.w / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k, { min, max } = this.X ?? { min: 0, max: 1 }, xv = min + (px - this.m.l) / (this.w - this.m.l - this.m.r) * (max - min), yv = this.Y.max - (py - this.m.t) / (this.h - this.m.t - this.m.b) * (this.Y.max - this.Y.min), q = px < this.m.l - 6 || px > this.w - this.m.r + 6 ? null : find(xv, yv, px, py); this.hot.replaceChildren(); if (!q) { this.tip.hidden = true; return; }
      const x = q.px ?? this.x(q.x); if (q.cross !== false) this.hot.append(svg('line', { x1: x, x2: x, y1: this.m.t, y2: this.h - this.m.b, stroke: C.muted })); for (const d of q.dots ?? []) this.hot.append(svg('circle', { cx: this.x(d[0]), cy: this.y(d[1]), r: 5, fill: d[2], stroke: C.surface, 'stroke-width': 2 }));
      this.tip.replaceChildren(q.head && el('div', { class: 'th', text: q.head }), ...q.rows.map(([c, l, v]) => el('div', {}, el('i', { class: 'k line', style: `--c:${c}` }), el('b', { text: v }), ' ' + l))); this.tip.hidden = false; const tw = this.tip.offsetWidth, bx = x / k; this.tip.style.left = Math.max(0, Math.min(r.width - tw, bx + 12 + tw > r.width ? bx - tw - 12 : bx + 12)) + 'px'; this.tip.style.top = Math.max(0, (q.py ?? py) / k - 14) + 'px'; };
    this.box.addEventListener('pointermove', mv); this.box.addEventListener('pointerdown', mv); this.box.addEventListener('pointerleave', () => { this.tip.hidden = true; this.hot.replaceChildren(); }); return this;
  }
}
export const badgeEl = k => el('span', { class: 'tagb ' + k, title: { data: 'Values read from the figure or table of the paper', model: 'Computed by the wave model of this page', photo: 'Images from the paper' }[k] }, { data: 'measured', model: 'model', photo: 'measured' }[k]);
export const nearest = (pts, x, i = 0) => pts.reduce((b, p) => Math.abs(p[i] - x) < Math.abs(b[i] - x) ? p : b, pts[0]);

// horizontal rows, one per condition: a line from the ordinary camera to the time gate
export function dumbbell({ title, sub, badge = 'data', rows, x, names = ['ordinary camera', 'time gate'], cols = [C.direct, C.gated], unit = '', note, digits = 2, l = 96 }) {
  const h = 46 + rows.length * 34, c = new Chart({ title, sub, badge, h, m: { l, t: 6, b: 40, r: 16 }, x, y: { min: 0, max: rows.length }, legend: names.map((n, i) => [cols[i], n, 'dot']), note, table: { head: ['', ...names], rows: rows.map(r => [r.name, ...r.v.map(v => v == null ? '–' : fmt(v, digits) + unit)]) } }); const sel = svg('g'); c.grid.append(sel);
  for (const v of x.ticks) c.grid.append(svg('line', { x1: c.x(v), x2: c.x(v), y1: c.m.t, y2: h - c.m.b, stroke: C.grid }));
  c.rows = rows.map((r, i) => { const y = c.y(rows.length - i - .5), g = svg('g'); g.append(svg('rect', { x: 0, y: y - 16, width: c.w, height: 32, rx: 6, fill: 'transparent', class: 'rowbg' }), svg('text', { x: l - 10, y: y + 4, 'text-anchor': 'end', class: 'rl', text: r.name }), svg('line', { x1: c.x(r.v[0]), x2: c.x(r.v[1]), y1: y, y2: y, stroke: C.axis, 'stroke-width': 2 }), ...r.v.map((v, j) => svg('circle', { cx: c.x(v), cy: y, r: 5, fill: cols[j], stroke: C.surface, 'stroke-width': 2 })), svg('text', { x: c.x(r.v[1]) + 10, y: y + 4, class: 'dl', text: '' })); c.marks.append(g); return g; }); c.marks.removeAttribute('clip-path');
  c.select = i => c.rows.forEach((g, j) => g.classList.toggle('on', j === i)); c.hover((xv, yv) => { const i = Math.min(rows.length - 1, Math.max(0, Math.floor(rows.length - yv))), r = rows[i]; return { px: c.x((r.v[0] + r.v[1]) / 2), cross: false, head: r.name, rows: r.v.map((v, j) => [cols[j], names[j], fmt(v, digits) + unit]) }; }); return c;
}
