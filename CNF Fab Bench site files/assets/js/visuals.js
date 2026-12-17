/*
 * Animated visuals for the site.
 *  - #hero-bg: home-page background. Microrings with circulating solitons that
 *    emit pulses into their bus waveguides, over a faint soliton-comb spectrum.
 *  - canvas.fig[data-fig]: the figures on the Research and Tools cards.
 * Everything pauses off-screen and renders a single still frame when the
 * visitor prefers reduced motion.
 */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var TAU = Math.PI * 2;
  var BG = '#0a1119';
  var BLUE = '127,166,255';
  var RING = '110,150,235';
  var WARM = '245,147,74';
  var VIOLET = '178,150,255';

  function rgba(c, a) { return 'rgba(' + c + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function sech2(x) { var c = Math.cosh(x); return 1 / (c * c); }

  function glow(ctx, x, y, r, c, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  function line(ctx, x0, y0, x1, y1) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }

  function label(ctx, text, x, y, c, a, align) {
    ctx.save();
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = rgba(c, a);
    ctx.fillText(text.toUpperCase(), x, y);
    ctx.restore();
  }

  // Region of a card figure that is not hidden by the card's fade overlay.
  function cardBox(w, h) {
    var stacked = window.matchMedia('(max-width: 760px)').matches;
    var x0 = stacked ? w * 0.06 : w * 0.24;
    var x1 = w * 0.95;
    var y0 = h * 0.08;
    var y1 = stacked ? h * 0.8 : h * 0.92;
    return { x0: x0, x1: x1, y0: y0, y1: y1, W: x1 - x0, H: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }

  /* ---------- A microring with a circulating soliton and a bus waveguide ---------- */

  // o: x, y (centre), r (radius), z (depth 0..1), phi (bus direction), s (+1/-1 sense of
  // rotation), v (speed px/s), gap, bright, W, H (canvas size, to know when pulses leave it)
  function Ring(o) {
    for (var k in o) this[k] = o[k];
    if (this.th === undefined) this.th = Math.random() * TAU;
    var nx = -Math.sin(this.phi), ny = Math.cos(this.phi);
    var thc = Math.atan2(ny, nx);                    // angle of the coupling point
    this.px = this.x + nx * (this.r + this.gap);     // where the bus touches the ring
    this.py = this.y + ny * (this.r + this.gap);
    this.ux = -this.s * Math.cos(this.phi);          // light leaves the coupler along u
    this.uy = -this.s * Math.sin(this.phi);
    this.psi = this.s * (this.th - thc);             // phase since the last pass of the coupler
    this.pulses = [];
    var m = 60, ex = [];
    if (this.ux > 1e-6) ex.push((this.W + m - this.px) / this.ux);
    if (this.ux < -1e-6) ex.push((-m - this.px) / this.ux);
    if (this.uy > 1e-6) ex.push((this.H + m - this.py) / this.uy);
    if (this.uy < -1e-6) ex.push((-m - this.py) / this.uy);
    this.maxD = Math.max(0, Math.min.apply(null, ex));
  }

  Ring.prototype.step = function (dt) {
    var dth = this.v / this.r * dt;
    var before = Math.floor(this.psi / TAU);
    this.th += this.s * dth;
    this.psi += dth;
    if (Math.floor(this.psi / TAU) !== before) this.pulses.push(0);
    for (var i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i] += this.v * dt;
      if (this.pulses[i] > this.maxD) this.pulses.splice(i, 1);
    }
  };

  Ring.prototype.draw = function (ctx, ox, oy) {
    var x = this.x + ox, y = this.y + oy, r = this.r, z = this.z, b = this.bright;
    var px = this.px + ox, py = this.py + oy, ux = this.ux, uy = this.uy;
    var L = this.W + this.H, g;

    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    // Bus waveguide: pump light arriving (warm), pulses leaving (blue)
    ctx.lineWidth = 0.8 + z * 0.9;
    g = ctx.createLinearGradient(px - ux * L * 0.55, py - uy * L * 0.55, px, py);
    g.addColorStop(0, rgba(WARM, 0));
    g.addColorStop(1, rgba(WARM, 0.34 * b));
    ctx.strokeStyle = g;
    line(ctx, px - ux * L, py - uy * L, px, py);
    g = ctx.createLinearGradient(px, py, px + ux * L * 0.6, py + uy * L * 0.6);
    g.addColorStop(0, rgba(BLUE, 0.26 * b));
    g.addColorStop(1, rgba(BLUE, 0.04 * b));
    ctx.strokeStyle = g;
    line(ctx, px, py, px + ux * L, py + uy * L);

    // Ring
    ctx.lineWidth = 0.9 + z * 1.4;
    ctx.strokeStyle = rgba(RING, (0.2 + 0.24 * z) * b);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    // Soliton: bright head with a fading tail
    var K = 16, span = Math.min(1.3, 70 / r), seg = span / K;
    ctx.lineWidth = 1.6 + z * 2.2;
    for (var k = 0; k < K; k++) {
      var a0 = this.th - this.s * k * seg, a1 = this.th - this.s * (k + 1) * seg;
      ctx.strokeStyle = rgba('150,190,255', Math.pow(1 - k / K, 2) * 0.6 * b);
      ctx.beginPath(); ctx.arc(x, y, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
    }
    var hx = x + r * Math.cos(this.th), hy = y + r * Math.sin(this.th);
    glow(ctx, hx, hy, 8 + 14 * z, '160,200,255', 0.85 * b);
    ctx.fillStyle = rgba('236,243,255', 0.6 + 0.4 * b);
    ctx.beginPath(); ctx.arc(hx, hy, 1.1 + 1.4 * z, 0, TAU); ctx.fill();

    // Pulses travelling out along the bus
    var len = 16 + 22 * z;
    ctx.lineWidth = 1.2 + z * 1.4;
    for (var i = 0; i < this.pulses.length; i++) {
      var d = this.pulses[i], qx = px + ux * d, qy = py + uy * d;
      var fade = 1 - 0.55 * d / Math.max(1, this.maxD);
      g = ctx.createLinearGradient(qx - ux * len, qy - uy * len, qx, qy);
      g.addColorStop(0, rgba(BLUE, 0));
      g.addColorStop(1, rgba('190,215,255', 0.7 * b * fade));
      ctx.strokeStyle = g;
      line(ctx, qx - ux * len, qy - uy * len, qx, qy);
      glow(ctx, qx, qy, 6 + 8 * z, '170,205,255', 0.75 * b * fade);
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  // Soliton comb spectrum: a sech² envelope, drawn in dB so the wings fall off in straight lines.
  function drawComb(ctx, x0, x1, base, height, n, t, alpha) {
    var c = (n - 1) / 2, sigma = n / 9, floor = 34;
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(BLUE, 0.12 * alpha);
    line(ctx, x0 - 6, base + 0.5, x1 + 6, base + 0.5);
    ctx.lineWidth = 1.5;
    for (var k = 0; k < n; k++) {
      var x = x0 + (x1 - x0) * k / (n - 1);
      var db = 10 * Math.log10(sech2((k - c) / sigma)) + 1.2 * Math.sin(t * 1.7 + k * 2.3);
      var hk = height * clamp(1 + db / floor, 0, 1);
      if (k === c) {
        ctx.strokeStyle = rgba(WARM, 0.85 * alpha);
        hk = height * 1.1;
      } else {
        ctx.strokeStyle = rgba(BLUE, (0.3 + 0.55 * hk / height) * alpha);
      }
      line(ctx, Math.round(x) + 0.5, base, Math.round(x) + 0.5, base - hk);
    }
  }

  /* ---------- Scenes ---------- */

  var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', function (e) {
    pointer.tx = e.clientX / window.innerWidth - 0.5;
    pointer.ty = e.clientY / window.innerHeight - 0.5;
  }, { passive: true });

  function hero(ctx, w, h) {
    var narrow = w < 720;
    var scale = clamp(w / 1400, 0.6, 1.15);
    var n = clamp(Math.round(w * h / 140000), 4, 8);
    var rings = [];
    for (var tries = 0; rings.length < n && tries < 600; tries++) {
      var z = Math.random();
      var r = (24 + z * 92) * scale;
      var x = narrow ? w * (0.05 + Math.random() * 0.95) : w * 0.5 + r + Math.random() * (w * 0.56 - r);
      var yTop = Math.max(90, h * 0.1) + r, yBot = h * 0.8 - r;
      if (yBot < yTop) continue;
      var y = yTop + Math.random() * (yBot - yTop);
      var clash = rings.some(function (o) { return Math.hypot(o.x - x, o.y - y) < o.r + r + 46; });
      if (clash) continue;
      rings.push(new Ring({
        x: x, y: y, r: r, z: z,
        phi: (Math.random() - 0.5) * 0.8 + (Math.random() < 0.5 ? 0 : Math.PI),
        s: Math.random() < 0.5 ? 1 : -1,
        v: (60 + z * 70) * scale, gap: 3 + z * 3, bright: 0.45 + 0.55 * z, W: w, H: h
      }));
    }
    rings.sort(function (a, b) { return a.z - b.z; });
    var cx0 = narrow ? w * 0.08 : w * 0.5, cx1 = w * 0.96;
    var nComb = Math.max(25, Math.round((cx1 - cx0) / 13) | 1);

    return function frame(dt, t) {
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      drawComb(ctx, cx0 + pointer.x * 8, cx1 + pointer.x * 8, h - 30, Math.min(110, h * 0.13), nComb, t, 0.55);
      for (var i = 0; i < rings.length; i++) {
        var ring = rings[i], depth = 26 * (0.3 + ring.z);
        ring.step(dt);
        ring.draw(ctx, pointer.x * depth, pointer.y * depth);
      }
    };
  }

  // A waveguide whose χ(2) grating is written by projected light. Every few seconds the
  // projector rewrites the grating (sweeping left to right) and the second-harmonic
  // spectrum at the output follows.
  function programmable(ctx, w, h) {
    var b = cardBox(w, h);
    var cx0 = b.x0 + b.W * 0.04, cx1 = b.x1 - b.W * 0.02;
    var chH = Math.min(b.H * 0.26, 84), wy = b.y0 + 18 + chH / 2;
    var sBase = b.y1 - 4, sTop = wy + chH / 2 + Math.max(34, b.H * 0.16), sH = sBase - sTop;
    var sx0 = cx0 + b.W * 0.06, sx1 = cx1;
    var programs = [
      { p: 13, c: 0.5, wd: 0.06 },
      { p: 9, c: 0.24, wd: 0.06 },
      { p: 17, c: 0.76, wd: 0.06 },
      { p: 13, chirp: 0.7, c: 0.5, wd: 0.22 }
    ];
    var HOLD = 4.2, WRITE = 1.1;
    var bars = programs.map(function (pr) {
      var out = [], x = cx0 + 6;
      while (x < cx1 - 6) {
        var u = (x - cx0) / (cx1 - cx0);
        var per = pr.chirp ? pr.p * (1 - pr.chirp / 2 + pr.chirp * u) : pr.p;
        out.push([x, Math.min(cx1 - 6, x + per * 0.5)]);
        x += per;
      }
      return out;
    });
    function spectrum(pr, u) {
      var d = (u - pr.c) / pr.wd;
      if (pr.chirp) return 0.55 * Math.exp(-Math.pow(Math.abs(d), 6));
      var x = Math.PI * d;
      return Math.abs(x) < 1e-6 ? 1 : Math.pow(Math.sin(x) / x, 2);
    }
    var pulses = [0.3], acc = 0, v = Math.max(90, b.W * 0.3);

    return function frame(dt, t) {
      var cyc = HOLD + WRITE, k = Math.floor(t / cyc), ph = t - k * cyc, n = programs.length;
      var cur = ((k % n) + n) % n, prev = (cur + n - 1) % n;
      var writing = ph < WRITE, sweep = writing ? cx0 + (cx1 - cx0) * ph / WRITE : cx1 + 1;
      var top = wy - chH / 2, i, j;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);

      // Chip and the projected grating (new pattern left of the sweep, old one right of it)
      ctx.fillStyle = rgba(BLUE, 0.04);
      ctx.fillRect(cx0, top, cx1 - cx0, chH);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(BLUE, 0.16);
      ctx.strokeRect(cx0 + 0.5, top + 0.5, cx1 - cx0 - 1, chH - 1);
      ctx.globalCompositeOperation = 'lighter';
      var sets = [[bars[cur], cx0, sweep], [bars[prev], sweep, cx1]];
      for (j = 0; j < 2; j++) {
        var list = sets[j][0], lo = sets[j][1], hi = sets[j][2];
        if (hi <= lo) continue;
        ctx.fillStyle = rgba('150,190,255', 0.2);
        for (i = 0; i < list.length; i++) {
          var a0 = Math.max(lo, list[i][0]), a1 = Math.min(hi, list[i][1]);
          if (a1 > a0) ctx.fillRect(a0, top + 3, a1 - a0, chH - 6);
        }
      }
      if (writing) {
        var g = ctx.createLinearGradient(sweep - 26, 0, sweep, 0);
        g.addColorStop(0, rgba('190,215,255', 0));
        g.addColorStop(1, rgba('190,215,255', 0.35));
        ctx.fillStyle = g;
        ctx.fillRect(sweep - 26, top, 26, chH);
      }

      // Waveguide, and pump pulses that convert to second harmonic along the grating
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba('200,215,255', 0.22);
      line(ctx, 0, wy, w, wy);
      acc += dt;
      if (acc > 1.4) { pulses.push(0); acc = 0; }
      ctx.globalCompositeOperation = 'lighter';
      for (i = pulses.length - 1; i >= 0; i--) {
        pulses[i] += v * dt;
        var x = b.x0 - 30 + pulses[i];
        if (x > w + 30) { pulses.splice(i, 1); continue; }
        var conv = clamp((x - cx0) / (cx1 - cx0), 0, 1);
        glow(ctx, x, wy, 9, WARM, 0.85 * (1 - 0.65 * conv));
        if (conv > 0) glow(ctx, x, wy, 7 + 9 * conv, '160,200,255', 0.9 * conv);
      }

      // Second-harmonic spectrum at the output, cross-fading between programs while writing
      ctx.globalCompositeOperation = 'source-over';
      var mix = writing ? ph / WRITE : 1, pts = [];
      for (var xx = sx0; xx <= sx1; xx += 2) {
        var u = (xx - sx0) / (sx1 - sx0);
        pts.push(xx, sBase - sH * ((1 - mix) * spectrum(programs[prev], u) + mix * spectrum(programs[cur], u)));
      }
      ctx.beginPath();
      ctx.moveTo(sx0, sBase);
      for (i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.lineTo(sx1, sBase);
      ctx.closePath();
      ctx.fillStyle = rgba(BLUE, 0.16);
      ctx.fill();
      ctx.beginPath();
      for (i = 0; i < pts.length; i += 2) { if (i) ctx.lineTo(pts[i], pts[i + 1]); else ctx.moveTo(pts[i], pts[i + 1]); }
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = rgba('150,190,255', 0.95);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(BLUE, 0.15);
      line(ctx, sx0, sBase + 0.5, sx1, sBase + 0.5);

      label(ctx, 'grating written by projected light', cx0 + 2, top - 8, BLUE, 0.65);
      label(ctx, 'pump', cx0 + 2, wy + chH / 2 + 16, WARM, 0.8);
      label(ctx, 'second harmonic', cx1, wy + chH / 2 + 16, BLUE, 0.8, 'right');
      label(ctx, 'SH spectrum', sx0, sTop - 6, BLUE, 0.55);
    };
  }

  function comb(ctx, w, h) {
    var b = cardBox(w, h);
    var R = Math.min(b.H * 0.16, b.W * 0.12);
    var cy = b.y0 + b.H * 0.24, cx = b.x0 + b.W * 0.2;
    var ring = new Ring({ x: cx, y: cy, r: R, z: 0.9, phi: 0, s: -1, v: R * 2.6, gap: 3, bright: 1, th: Math.PI, W: w, H: h });
    var base = b.y1 - b.H * 0.04, sh = b.H * 0.4;
    var n = Math.max(25, Math.round(b.W / 11) | 1);
    return function frame(dt, t) {
      ctx.clearRect(0, 0, w, h);
      ring.step(dt);
      ring.draw(ctx, 0, 0);
      drawComb(ctx, b.x0 + b.W * 0.04, b.x1, base, sh, n, t, 1);
      label(ctx, 'optical spectrum', b.x0 + b.W * 0.04, base - sh * 1.1 - 12, BLUE, 0.6);
    };
  }

  function timegate(ctx, w, h) {
    var b = cardBox(w, h);
    var A = Math.min(b.H * 0.3, b.W * 0.2), gapY = Math.min(b.H * 0.48, A * 1.9);
    var yA = b.cy - gapY / 2 + A * 0.5, yB = yA + gapY;
    var P = Math.max(140, b.W * 0.48), speed = 34;
    var wb = 3, tau = P * 0.28, wg = 6;
    var off = 0;

    function noise(dx, k) {
      var s = k * 12.9898;
      return 0.5 * Math.sin(dx * 0.21 + s) + 0.35 * Math.sin(dx * 0.067 + s * 1.7) + 0.15 * Math.sin(dx * 0.53 + s * 0.3);
    }
    function trace(gated) {
      var pts = [], kStart = Math.floor((off - b.x0) / P) - 2, kEnd = kStart + Math.ceil(w / P) + 4;
      for (var x = 0; x <= w; x += 2) {
        var s = 0;
        for (var k = kStart; k <= kEnd; k++) {
          var dx = x - (b.x0 + k * P - off);
          if (dx < -20 || dx > 6 * tau) continue;
          var ball = 0.78 * sech2(dx / wb);
          var tail = dx > 0 ? 0.55 * (1 - Math.exp(-dx / 9)) * Math.exp(-dx / tau) * (1 + 0.45 * noise(dx, k)) : 0;
          s += gated ? (ball + tail) * Math.exp(-(dx / wg) * (dx / wg)) + 0.02 * tail : ball + tail;
        }
        pts.push(x, s);
      }
      return pts;
    }
    function stroke(pts, y0, c, a, fill) {
      ctx.beginPath();
      for (var i = 0; i < pts.length; i += 2) {
        var y = y0 - pts[i + 1] * A;
        if (i) ctx.lineTo(pts[i], y); else ctx.moveTo(pts[i], y);
      }
      if (fill) {
        ctx.save();
        ctx.lineTo(w, y0); ctx.lineTo(0, y0); ctx.closePath();
        ctx.fillStyle = rgba(c, 0.07);
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        for (var j = 0; j < pts.length; j += 2) {
          var yy = y0 - pts[j + 1] * A;
          if (j) ctx.lineTo(pts[j], yy); else ctx.moveTo(pts[j], yy);
        }
      }
      ctx.lineWidth = 3.5; ctx.strokeStyle = rgba(c, a * 0.18); ctx.stroke();
      ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(c, a); ctx.stroke();
    }

    return function frame(dt) {
      off += speed * dt;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      // Gate windows, locked to the ballistic peaks
      var kStart = Math.floor((off - b.x0) / P) - 1, kEnd = kStart + Math.ceil(w / P) + 2;
      for (var k = kStart; k <= kEnd; k++) {
        var xp = b.x0 + k * P - off;
        var g = ctx.createLinearGradient(0, yA - A * 1.05, 0, yA);
        g.addColorStop(0, rgba(WARM, 0.04));
        g.addColorStop(1, rgba(WARM, 0.2));
        ctx.fillStyle = g;
        ctx.fillRect(xp - wg * 1.6, yA - A * 1.05, wg * 3.2, A * 1.05);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(BLUE, 0.12);
      line(ctx, 0, yA + 0.5, w, yA + 0.5);
      line(ctx, 0, yB + 0.5, w, yB + 0.5);
      stroke(trace(false), yA, '159,176,198', 0.85, true);
      stroke(trace(true), yB, '150,190,255', 1, false);
      label(ctx, 'through a scattering medium', b.x0 + 4, yA - A * 1.05 - 8, '159,176,198', 0.75);
      label(ctx, 'ENZ time gate', b.x1, yA + 18, WARM, 0.8, 'right');
      label(ctx, 'gated output', b.x0 + 4, yB - A * 0.95, BLUE, 0.8);
    };
  }

  function spdc(ctx, w, h) {
    var b = cardBox(w, h);
    var cx = b.cx, cy = b.cy, R0 = Math.min(b.W, b.H) * 0.36;
    var dots = [], flashes = [], acc = 0;
    function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }
    function emit() {
      var a = Math.random() * TAU, r1 = R0 * (1 + 0.07 * gauss()), r2 = R0 * (1 + 0.07 * gauss());
      var j = 0.035 * gauss();
      var p = { x1: cx + r1 * Math.cos(a), y1: cy + r1 * Math.sin(a),
                x2: cx + r2 * Math.cos(a + Math.PI + j), y2: cy + r2 * Math.sin(a + Math.PI + j), life: 1 };
      flashes.push(p);
      dots.push({ x: p.x1, y: p.y1, a: 1, c: BLUE }, { x: p.x2, y: p.y2, a: 1, c: VIOLET });
      if (dots.length > 900) dots.splice(0, dots.length - 900);
    }
    for (var i = 0; i < 160; i++) { emit(); }
    for (i = 0; i < dots.length; i++) dots[i].a = Math.random() * 0.8;
    flashes.length = 0;

    return function frame(dt, t) {
      acc += dt * 8;
      while (acc > 1) { emit(); acc -= 1; }
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      var g = ctx.createRadialGradient(cx, cy, R0 * 0.78, cx, cy, R0 * 1.22);
      g.addColorStop(0, rgba(BLUE, 0));
      g.addColorStop(0.5, rgba(BLUE, 0.07));
      g.addColorStop(1, rgba(BLUE, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R0 * 1.22, 0, TAU); ctx.fill();

      for (var i = dots.length - 1; i >= 0; i--) {
        var d = dots[i];
        d.a -= dt * 0.1;
        if (d.a <= 0) { dots.splice(i, 1); continue; }
        ctx.fillStyle = rgba(d.c, d.a * 0.75);
        ctx.fillRect(d.x - 0.9, d.y - 0.9, 1.8, 1.8);
      }
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, cx, cy, R0 * (0.2 + 0.015 * Math.sin(t * 2.2)), WARM, 0.7);
      ctx.fillStyle = rgba('255,236,220', 0.9);
      ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, TAU); ctx.fill();
      for (var k = flashes.length - 1; k >= 0; k--) {
        var f = flashes[k];
        f.life -= dt * 1.8;
        if (f.life <= 0) { flashes.splice(k, 1); continue; }
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(BLUE, 0.28 * f.life);
        line(ctx, f.x1, f.y1, f.x2, f.y2);
        glow(ctx, f.x1, f.y1, 9, '160,200,255', f.life);
        glow(ctx, f.x2, f.y2, 9, VIOLET, f.life);
      }
      ctx.globalCompositeOperation = 'source-over';
      label(ctx, 'photon pairs · opposite momenta', b.x1, b.y1, BLUE, 0.6, 'right');
    };
  }

  function learning(ctx, w, h) {
    var b = cardBox(w, h);
    var cy = b.cy;
    var G = 7, gs = Math.min(b.H * 0.48, b.W * 0.2), cell = gs / G;
    var gx = b.x0 + b.W * 0.02, gy = cy - gs / 2;
    var sizes = [5, 7, 7, 4], nx0 = b.x0 + b.W * 0.34, nx1 = b.x0 + b.W * 0.66, nh = b.H * 0.62;
    var nodes = sizes.map(function (n, l) {
      var x = nx0 + (nx1 - nx0) * l / (sizes.length - 1);
      var out = [];
      for (var i = 0; i < n; i++) out.push({ x: x, y: cy - nh / 2 + nh * (i + 0.5) / n, hit: 0 });
      return out;
    });
    var nb = 9, bx0 = b.x0 + b.W * 0.76, bx1 = b.x1, bh = b.H * 0.5, base = cy + bh / 2;
    var bw = (bx1 - bx0) / nb;
    var target = [], noise = [], sparks = [], acc = 0, cycle = -1;
    for (var i = 0; i < nb; i++) target.push(Math.exp(-Math.pow(i - (nb - 1) / 2, 2) / (2 * 1.7 * 1.7)));

    function spawn() {
      var from = (Math.random() * sizes[0]) | 0;
      sparks.push({ l: 0, from: from, to: (Math.random() * sizes[1]) | 0, p: 0 });
    }

    return function frame(dt, t) {
      var c = Math.floor(t / 9);
      if (c !== cycle) { cycle = c; for (var q = 0; q < nb; q++) noise[q] = 0.15 + 0.85 * Math.random(); }
      var u = clamp(((t % 9) - 0.5) / 6, 0, 1), prog = u * u * (3 - 2 * u);

      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);

      // Measured intensity pattern (speckle-like)
      for (var i = 0; i < G; i++) for (var j = 0; j < G; j++) {
        var v = 0.5 + 0.5 * Math.sin(1.7 * i + 2.3 * j + t * (0.6 + 0.25 * ((i * 7 + j) % 3)));
        v *= 0.5 + 0.5 * Math.sin(0.9 * i - 1.3 * j + t * 0.4 + 1);
        ctx.fillStyle = rgba(BLUE, 0.08 + 0.7 * v);
        ctx.fillRect(gx + i * cell + 1, gy + j * cell + 1, cell - 2, cell - 2);
      }

      // Network edges
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(BLUE, 0.1);
      for (var l = 0; l < nodes.length - 1; l++) {
        for (var a = 0; a < nodes[l].length; a++) for (var z = 0; z < nodes[l + 1].length; z++) {
          line(ctx, nodes[l][a].x, nodes[l][a].y, nodes[l + 1][z].x, nodes[l + 1][z].y);
        }
      }
      ctx.strokeStyle = rgba(BLUE, 0.07);
      for (a = 0; a < nodes[0].length; a++) line(ctx, gx + gs + 4, cy, nodes[0][a].x, nodes[0][a].y);
      var last = nodes[nodes.length - 1];
      for (a = 0; a < last.length; a++) line(ctx, last[a].x, last[a].y, bx0 - 6, cy);

      // Signals moving through the network
      acc += dt * 7;
      while (acc > 1) { spawn(); acc -= 1; }
      ctx.globalCompositeOperation = 'lighter';
      for (var s = sparks.length - 1; s >= 0; s--) {
        var sp = sparks[s];
        sp.p += dt * 1.7;
        if (sp.p >= 1) {
          nodes[sp.l + 1][sp.to].hit = 1;
          if (sp.l + 2 < nodes.length) { sp.l++; sp.from = sp.to; sp.to = (Math.random() * sizes[sp.l + 1]) | 0; sp.p = 0; }
          else { sparks.splice(s, 1); continue; }
        }
        var A0 = nodes[sp.l][sp.from], A1 = nodes[sp.l + 1][sp.to];
        glow(ctx, A0.x + (A1.x - A0.x) * sp.p, A0.y + (A1.y - A0.y) * sp.p, 6, '170,205,255', 0.8);
      }
      for (l = 0; l < nodes.length; l++) for (a = 0; a < nodes[l].length; a++) {
        var nd = nodes[l][a];
        nd.hit = Math.max(0, nd.hit - dt * 2.5);
        if (nd.hit > 0) glow(ctx, nd.x, nd.y, 12, '160,200,255', 0.6 * nd.hit);
      }
      ctx.globalCompositeOperation = 'source-over';
      for (l = 0; l < nodes.length; l++) for (a = 0; a < nodes[l].length; a++) {
        ctx.fillStyle = rgba('200,220,255', 0.55 + 0.45 * nodes[l][a].hit);
        ctx.beginPath(); ctx.arc(nodes[l][a].x, nodes[l][a].y, 3, 0, TAU); ctx.fill();
      }

      // Reconstructed OAM spectrum converging to the true one
      for (i = 0; i < nb; i++) {
        var hv = bh * (prog * target[i] + (1 - prog) * noise[i] * 0.8);
        ctx.fillStyle = rgba(i === (nb - 1) / 2 ? WARM : BLUE, 0.35 + 0.5 * prog);
        ctx.fillRect(bx0 + i * bw + bw * 0.18, base - hv, bw * 0.64, hv);
      }
      ctx.strokeStyle = rgba(BLUE, 0.15);
      line(ctx, bx0, base + 0.5, bx1, base + 0.5);
      label(ctx, 'measurements', gx + gs / 2, gy + gs + 18, BLUE, 0.6, 'center');
      label(ctx, 'OAM spectrum', (bx0 + bx1) / 2, base + 18, BLUE, 0.6, 'center');
    };
  }

  /* ---------- A timed, partial etch into a film stack ---------- */

  function etch(ctx, w, h) {
    var b = cardBox(w, h);
    var x0 = b.x0 + b.W * 0.07, x1 = b.x1 - b.W * 0.13, W = x1 - x0;
    var top = b.y0 + b.H * 0.34;
    var hMask = b.H * 0.075, hSiN = b.H * 0.27, hOx = b.H * 0.12, hSi = b.H * 0.1;
    var n = 4, pitch = W / (n * 2 + 1);            // n masked lines between n + 1 openings
    var T = 9, RUN = 0.6, FULL = 166;              // loop length (s), etching share, etch time shown (s)
    var ions = [];
    for (var i = 0; i < 30; i++) ions.push({ x: Math.random(), y: Math.random(), v: 0.55 + Math.random() * 0.6 });
    function clock(s) { var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }
    return function frame(dt, t) {
      ctx.clearRect(0, 0, w, h);
      var p = (t % T) / T;
      var prog = clamp(p / RUN, 0, 1);
      var on = p < RUN ? 1 : 0;
      var a = p > 0.92 ? (1 - p) / 0.08 : (p < 0.04 ? p / 0.04 : 1);   // fade across the loop restart
      var d = prog * hSiN * 0.6;                    // a slab is left: the etch is timed, not cleared
      var mask = hMask * (1 - 0.3 * prog);          // the mask thins too, more slowly
      var ySiN = top + hMask, yOx = ySiN + hSiN, ySi = yOx + hOx;

      // plasma above the wafer while the etch runs
      if (on) {
        var g = ctx.createLinearGradient(0, b.y0, 0, top);
        g.addColorStop(0, rgba(VIOLET, 0)); g.addColorStop(1, rgba(VIOLET, 0.16 * a));
        ctx.fillStyle = g; ctx.fillRect(x0, b.y0, W, top - b.y0);
      }
      // substrate, buried oxide, then the nitride slab
      ctx.fillStyle = rgba(BLUE, 0.06 * a); ctx.fillRect(x0, ySi, W, hSi);
      ctx.fillStyle = rgba(BLUE, 0.14 * a); ctx.fillRect(x0, yOx, W, hOx);
      ctx.fillStyle = rgba(BLUE, 0.36 * a); ctx.fillRect(x0, ySiN + d, W, hSiN - d);
      // ridges under the mask, and the mask itself
      for (var k = 0; k < n; k++) {
        var rx = x0 + (2 * k + 1) * pitch;
        ctx.fillStyle = rgba(BLUE, 0.36 * a); ctx.fillRect(rx, ySiN, pitch, d + 0.5);
        ctx.fillStyle = rgba(WARM, 0.62 * a); ctx.fillRect(rx, ySiN - mask, pitch, mask);
      }
      ctx.strokeStyle = rgba(BLUE, 0.5 * a); ctx.lineWidth = 1;
      line(ctx, x0, yOx + 0.5, x1, yOx + 0.5);
      line(ctx, x0, ySi + 0.5, x1, ySi + 0.5);

      // ions falling into the openings
      if (on) {
        ctx.strokeStyle = rgba(VIOLET, 0.55 * a); ctx.lineWidth = 1;
        for (var j = 0; j < ions.length; j++) {
          var q = ions[j];
          q.y += q.v * dt * 1.4; if (q.y > 1) { q.y = 0; q.x = Math.random(); }
          var ix = x0 + q.x * W, cell = Math.floor((ix - x0) / pitch);
          var floor = (cell % 2 === 1 && cell < 2 * n) ? ySiN - mask : ySiN + d;
          var iy = b.y0 + q.y * (floor - b.y0);
          line(ctx, ix, Math.max(b.y0, iy - 7), ix, iy);
        }
      }
      // depth gauge and readout
      var gx = x1 + 12;
      ctx.strokeStyle = rgba(WARM, 0.8 * a); ctx.lineWidth = 1;
      line(ctx, gx, ySiN, gx, ySiN + Math.max(d, 1));
      line(ctx, gx - 3, ySiN + 0.5, gx + 3, ySiN + 0.5);
      line(ctx, gx - 3, ySiN + d + 0.5, gx + 3, ySiN + d + 0.5);
      label(ctx, 'depth', gx + 8, ySiN + d / 2 + 4, WARM, 0.75 * a);
      label(ctx, 'mask', x0, ySiN - hMask - 8, WARM, 0.7 * a);
      label(ctx, 'SiN', x0 + 6, yOx - 7, BLUE, 0.75 * a);
      label(ctx, 'oxide', x0 + 6, ySi - 6, BLUE, 0.55 * a);
      label(ctx, (on ? 'etch ' : 'stop ') + clock(prog * FULL), x1, b.y0 + 12, BLUE, 0.65 * a, 'right');
    };
  }

  var SCENES = { timegate: timegate, programmable: programmable, comb: comb, spdc: spdc, learning: learning, etch: etch };

  /* ---------- Mounting ---------- */

  function mount(canvas, make, isActive) {
    var ctx = canvas.getContext('2d');
    var frame = null, raf = 0, last = 0, t = 0, onScreen = false;

    function size() {
      var w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      canvas.width = Math.round(w * DPR);
      canvas.height = Math.round(h * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      frame = make(ctx, w, h);
      t = 0;
      if (reduce) { for (var i = 0; i < 240; i++) { t += 1 / 60; frame(1 / 60, t); } }
      else frame(0, t);
    }
    function running() { return onScreen && !reduce && !document.hidden && (!isActive || isActive()); }
    function tick(now) {
      raf = 0;
      if (!running()) return;
      var dt = clamp((now - last) / 1000, 0, 0.05);
      last = now; t += dt;
      frame(dt, t);
      raf = requestAnimationFrame(tick);
    }
    function start() {
      if (!raf && frame && running()) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }

    size();
    var resizeTimer = 0;
    new ResizeObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { size(); start(); }, 80);
    }).observe(canvas);
    new IntersectionObserver(function (entries) {
      onScreen = entries[entries.length - 1].isIntersecting;
      start();
    }).observe(canvas);
    document.addEventListener('visibilitychange', start);
    return start;
  }

  var heroCanvas = document.getElementById('hero-bg');
  if (heroCanvas) {
    var heroActive = function () { return window.scrollY < window.innerHeight * 1.05; };
    var restart = mount(heroCanvas, hero, heroActive);
    window.addEventListener('scroll', restart, { passive: true });
  }

  var figs = document.querySelectorAll('canvas.fig[data-fig]');
  for (var i = 0; i < figs.length; i++) {
    var make = SCENES[figs[i].getAttribute('data-fig')];
    if (make) mount(figs[i], make);
  }
})();
