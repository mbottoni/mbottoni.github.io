/* Decision Boundary: be the linear classifier, against the clock.
 *
 * Each dataset is two classes of points. Drag one straight line that puts the
 * circles on one side and the diamonds on the other. A solved dataset adds
 * time and the next one is harder: more points, a thinner gap, two clusters
 * per class, and now and then a couple of mislabelled points that no line can
 * fix (the HUD then says what accuracy is enough).
 *
 * The score rewards margin, not just separation: the widest possible margin
 * is found by brute force over support-vector candidates (two points of
 * opposite classes, or an edge of one class and a point of the other), and
 * your line is scored by how much of that margin it keeps. After each solve
 * the maximum-margin line is drawn next to yours. */
Arcade.register("decision-boundary", function (A) {
  "use strict";
  var P = A.pal, clamp = A.clamp;

  var HUD = 50;            // height of the top strip
  var START_TIME = 45, MAX_TIME = 60, FAIL_COST = 3;

  var level, solved, score, timeLeft, bestMargin, fails;
  var data, drag, live, kept, phase, phaseT, flashT, floats, tickAt, hinted;

  // ---- datasets ----------------------------------------------------------
  function attempt(vw, vh, n, half, twoBlobs) {
    var unit = Math.min(vw, vh), pad = 22;
    var th = Math.random() * Math.PI;
    var nx = Math.cos(th), ny = Math.sin(th), tx = -ny, ty = nx;
    var cx = vw / 2 + (Math.random() - 0.5) * vw * 0.16;
    var cy = vh / 2 + (Math.random() - 0.5) * vh * 0.16;
    var pts = [], c, i, b, nb, blobs, cen, a, d, x, y, guard, sgn, clash, j;
    for (c = 0; c < 2; c++) {
      sgn = c ? 1 : -1;
      nb = twoBlobs && Math.random() < 0.6 ? 2 : 1;
      blobs = [];
      for (b = 0; b < nb; b++) {
        blobs.push({
          a: (nb === 2 ? (b ? 1 : -1) * unit * (0.17 + Math.random() * 0.08) : 0) + A.gauss() * unit * 0.04,
          d: half + unit * (0.07 + Math.random() * 0.09),
        });
      }
      for (i = 0; i < n; i++) {
        for (guard = 0; guard < 40; guard++) {
          cen = blobs[i % nb];
          a = cen.a + A.gauss() * unit * (nb === 2 ? 0.075 : 0.13);
          d = cen.d + A.gauss() * unit * 0.055;
          if (d < half) continue;
          x = cx + tx * a + nx * sgn * d;
          y = cy + ty * a + ny * sgn * d;
          if (x < pad || x > vw - pad || y < pad || y > vh - pad) continue;
          clash = false;
          for (j = 0; j < pts.length; j++) {
            if (Math.hypot(pts[j].x - x, pts[j].y - y) < 15) { clash = true; break; }
          }
          if (clash) continue;
          pts.push({ x: x, y: y, c: c, depth: d, bad: false });
          break;
        }
        if (guard === 40) return null;
      }
    }
    return pts;
  }

  // Maximum-margin separating line of a linearly separable set, by brute
  // force. Returns { m, x, y, tx, ty }: half-width, a point on the line and
  // its direction.
  function maxMargin(pts) {
    var best = null, i, j, k, p, q, r, wx, wy, len, mx, my, m, ok, s, nx, ny, D, e = 1e-6;
    function consider(cm, px, py, ux, uy) {
      if (!best || cm > best.m) best = { m: cm, x: px, y: py, tx: ux, ty: uy };
    }
    // two support vectors of opposite classes: the perpendicular bisector
    for (i = 0; i < pts.length; i++) {
      p = pts[i];
      if (p.c !== 0) continue;
      for (j = 0; j < pts.length; j++) {
        q = pts[j];
        if (q.c !== 1) continue;
        wx = q.x - p.x; wy = q.y - p.y; len = Math.hypot(wx, wy);
        m = len / 2;
        if (best && m <= best.m) continue;
        wx /= len; wy /= len; mx = (p.x + q.x) / 2; my = (p.y + q.y) / 2;
        ok = true;
        for (k = 0; k < pts.length && ok; k++) {
          s = (pts[k].x - mx) * wx + (pts[k].y - my) * wy;
          if (pts[k].c === 1 ? s < m - e : s > -m + e) ok = false;
        }
        if (ok) consider(m, mx, my, -wy, wx);
      }
    }
    // an edge of one class and a point of the other: the line midway between
    for (i = 0; i < pts.length; i++) {
      for (j = i + 1; j < pts.length; j++) {
        p = pts[i]; q = pts[j];
        if (p.c !== q.c) continue;
        wx = q.x - p.x; wy = q.y - p.y; len = Math.hypot(wx, wy);
        if (len < 1e-9) continue;
        nx = -wy / len; ny = wx / len;
        for (k = 0; k < pts.length; k++) {
          r = pts[k];
          if (r.c === p.c) continue;
          D = (r.x - p.x) * nx + (r.y - p.y) * ny;
          if (D < 0) { D = -D; nx = -nx; ny = -ny; }
          m = D / 2;
          if (best && m <= best.m) continue;
          ok = true;
          for (var u = 0; u < pts.length && ok; u++) {
            s = (pts[u].x - p.x) * nx + (pts[u].y - p.y) * ny;
            if (pts[u].c === p.c ? s > e : s < D - e) ok = false;
          }
          if (ok) consider(m, p.x + nx * m, p.y + ny * m, wx / len, wy / len);
        }
      }
    }
    return best;
  }

  function gen() {
    var vw = A.W, vh = Math.max(200, A.H - HUD), unit = Math.min(vw, vh);
    var n = Math.min(5 + level, 15);
    var half = unit * Math.max(0.022, 0.1 - 0.009 * level);
    var noisy = level >= 4 && level % 3 === 1 ? (n >= 12 ? 2 : 1) : 0;
    var pts = null, opt = null, tries, i, order;
    for (tries = 0; tries < 80 && !(pts && opt); tries++) {
      pts = attempt(vw, vh, n, half, level >= 3);
      opt = pts && maxMargin(pts);
    }
    if (!(pts && opt)) {                         // cannot happen in practice
      pts = [{ x: vw * 0.3, y: vh * 0.5, c: 0, depth: 9, bad: false },
        { x: vw * 0.7, y: vh * 0.5, c: 1, depth: 9, bad: false }];
      opt = maxMargin(pts); noisy = 0;
    }
    // Label noise: flip the points buried deepest in their own class, so they
    // are obviously wrong and no line can rescue them.
    if (noisy) {
      order = pts.slice().sort(function (p, q) { return q.depth - p.depth; });
      for (i = 0; i < noisy; i++) { order[i * 2].c = 1 - order[i * 2].c; order[i * 2].flip = true; }
    }
    data = { vw: vw, vh: vh, pts: pts, opt: opt, noisy: noisy, need: (pts.length - noisy) / pts.length };
    drag = null; live = null; kept = null;
  }

  // Which side is which is up to the player: take the better orientation.
  function evaluate(ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len, pts = data.pts, n = pts.length, k = 0, i, p, flip, dmin = Infinity;
    for (i = 0; i < n; i++) {
      p = pts[i];
      p.s = (p.x - ax) * nx + (p.y - ay) * ny;
      if ((p.s > 0) === (p.c === 1)) k++;
    }
    flip = k < n - k;
    for (i = 0; i < n; i++) {
      p = pts[i];
      p.bad = ((p.s > 0) === (p.c === 1)) === flip;
      if (!p.bad) dmin = Math.min(dmin, Math.abs(p.s));
    }
    return {
      ax: ax, ay: ay, bx: bx, by: by, nx: nx, ny: ny, flip: flip,
      acc: (flip ? n - k : k) / n, dmin: dmin,
    };
  }

  function fit() {
    var s = Math.min(A.W / data.vw, (A.H - HUD) / data.vh);
    return { s: s, ox: (A.W - data.vw * s) / 2, oy: HUD + ((A.H - HUD) - data.vh * s) / 2 };
  }
  function toField(p) {
    var f = fit();
    return {
      x: clamp((p.x - f.ox) / f.s, 0, data.vw),
      y: clamp((p.y - f.oy) / f.s, 0, data.vh),
    };
  }

  function say(text, x, y, color, size) {
    floats.push({ text: text, x: x, y: y, color: color, size: size || 16, age: 0 });
  }

  function commit(ev) {
    var r, gain, add, cx = (ev.ax + ev.bx) / 2, cy = (ev.ay + ev.by) / 2;
    kept = ev;
    if (ev.acc >= data.need - 1e-9) {
      r = clamp(ev.dmin / data.opt.m, 0, 1);
      gain = 100 + Math.round(100 * r);
      add = Math.max(3, 6 - Math.floor(level / 3));
      score += gain; solved++;
      bestMargin = Math.max(bestMargin, r);
      timeLeft = Math.min(MAX_TIME, timeLeft + add);
      say("+" + gain, cx, cy - 16, P.yellow, 22);
      say("margin " + Math.round(r * 100) + "%   +" + add + "s", cx, cy + 8, P.ink, 12);
      A.tone(523 + 40 * Math.min(level, 10), 0.09, { vol: 0.05 });
      A.tone(784 + 60 * Math.min(level, 10), 0.16, { delay: 0.08, vol: 0.05 });
      phase = "solved"; phaseT = 0;
    } else {
      fails++;
      timeLeft -= FAIL_COST;
      flashT = 0.7;
      say("−" + FAIL_COST + "s", cx, cy - 10, P.red, 18);
      say(Math.round(ev.acc * 100) + "% is not enough", cx, cy + 12, P.ink, 12);
      A.tone(150, 0.2, { type: "sawtooth", to: 90, vol: 0.05 });
    }
  }

  function reset() {
    level = 1; solved = 0; score = 0; timeLeft = START_TIME; bestMargin = 0; fails = 0;
    phase = "aim"; phaseT = 0; flashT = 0; floats = []; tickAt = 6; hinted = false;
    gen();
  }

  function update(dt) {
    var i;
    if (phase === "aim") {
      timeLeft -= dt;
      if (timeLeft < tickAt && timeLeft > 0) {
        tickAt = Math.floor(timeLeft);
        A.tone(440, 0.05, { type: "square", vol: 0.03 });
      }
      if (timeLeft > 6) tickAt = 6;
    } else {
      phaseT += dt;
      if (phaseT > 1.05) { level++; gen(); phase = "aim"; }
    }
    if (flashT > 0) flashT -= dt;
    for (i = floats.length - 1; i >= 0; i--) {
      floats[i].age += dt;
      floats[i].y -= 26 * dt;
      if (floats[i].age > 1.2) floats.splice(i, 1);
    }
    if (timeLeft <= 0 && phase === "aim") {
      timeLeft = 0;
      A.tone(300, 0.4, { to: 110, type: "sawtooth", vol: 0.05 });
      A.finish({
        title: "Out of time",
        score: score,
        rows: [
          ["Datasets separated", solved],
          ["Best margin", Math.round(bestMargin * 100) + "% of optimal"],
          ["Lines that failed", fails],
        ],
        note: "A wider margin scores more: up to 200 per dataset.",
      });
    }
  }

  // ---- rendering ---------------------------------------------------------
  function drawLine(c, f, x, y, tx, ty, color, width, dash) {
    var L = (data.vw + data.vh) * 2;
    c.beginPath();
    c.moveTo(f.ox + (x - tx * L) * f.s, f.oy + (y - ty * L) * f.s);
    c.lineTo(f.ox + (x + tx * L) * f.s, f.oy + (y + ty * L) * f.s);
    c.strokeStyle = color; c.lineWidth = width;
    c.setLineDash(dash || []);
    c.stroke();
    c.setLineDash([]);
  }
  function tint(c, f, ev) {
    var L = (data.vw + data.vh) * 2, tx = -ev.ny, ty = ev.nx, side, sx, sy;
    for (side = -1; side <= 1; side += 2) {
      // class 1 (blue diamonds) is on the positive side unless flipped
      c.fillStyle = (side > 0) !== ev.flip ? "rgba(116,168,255,.10)" : "rgba(236,122,92,.10)";
      sx = ev.nx * side * L; sy = ev.ny * side * L;
      c.beginPath();
      c.moveTo(f.ox + (ev.ax - tx * L) * f.s, f.oy + (ev.ay - ty * L) * f.s);
      c.lineTo(f.ox + (ev.ax + tx * L) * f.s, f.oy + (ev.ay + ty * L) * f.s);
      c.lineTo(f.ox + (ev.ax + tx * L + sx) * f.s, f.oy + (ev.ay + ty * L + sy) * f.s);
      c.lineTo(f.ox + (ev.ax - tx * L + sx) * f.s, f.oy + (ev.ay - ty * L + sy) * f.s);
      c.closePath(); c.fill();
    }
  }

  function draw(c, W, H) {
    var f = fit(), small = W < 480, fs = small ? 0.86 : 1;
    var fw = data.vw * f.s, fh = data.vh * f.s, i, p, x, y, r, ev, g, u, ok;
    A.backdrop(c, W, H);

    c.save();
    c.beginPath(); c.rect(f.ox, f.oy, fw, fh); c.clip();
    // faint graph paper
    c.strokeStyle = "rgba(244,242,238,.045)"; c.lineWidth = 1;
    g = 40 * f.s;
    c.beginPath();
    for (x = f.ox + g; x < f.ox + fw; x += g) { c.moveTo(x, f.oy); c.lineTo(x, f.oy + fh); }
    for (y = f.oy + g; y < f.oy + fh; y += g) { c.moveTo(f.ox, y); c.lineTo(f.ox + fw, y); }
    c.stroke();

    ev = live || kept;
    if (ev) tint(c, f, ev);
    if (phase === "solved" && data.opt) {
      drawLine(c, f, data.opt.x, data.opt.y, data.opt.tx, data.opt.ty, "rgba(224,176,79,.9)", 1.5, [6, 6]);
    }
    if (ev) {
      ok = ev.acc >= data.need - 1e-9;
      drawLine(c, f, ev.ax, ev.ay, -ev.ny, ev.nx,
        phase === "solved" ? P.green : live ? (ok ? P.green : P.ink) : "rgba(244,242,238,.35)",
        phase === "solved" || live ? 2.5 : 1.5);
    }

    // points: coral circles and blue diamonds (shape as well as colour)
    r = Math.max(4.5, 6 * Math.min(1, f.s * 1.1));
    for (i = 0; i < data.pts.length; i++) {
      p = data.pts[i];
      x = f.ox + p.x * f.s; y = f.oy + p.y * f.s;
      c.beginPath();
      if (p.c === 0) c.arc(x, y, r, 0, 6.2832);
      else { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.25, y); c.lineTo(x, y + r * 1.25); c.lineTo(x - r * 1.25, y); c.closePath(); }
      c.fillStyle = p.c === 0 ? P.red : P.blue; c.fill();
      c.strokeStyle = "rgba(13,14,22,.8)"; c.lineWidth = 1.5; c.stroke();
      if (p.bad && (live || flashT > 0)) {
        c.beginPath(); c.arc(x, y, r + 5, 0, 6.2832);
        c.strokeStyle = P.yellow; c.lineWidth = 2; c.stroke();
      }
    }
    if (drag) {                                  // where the drag started
      c.beginPath(); c.arc(f.ox + drag.ax * f.s, f.oy + drag.ay * f.s, 4, 0, 6.2832);
      c.fillStyle = P.ink; c.fill();
    }
    c.restore();

    c.textAlign = "center";
    if (phase === "solved") {
      c.fillStyle = "rgba(224,176,79,.95)"; c.font = A.font(Math.round(11 * fs), false);
      c.fillText("dashed: the maximum-margin line", W / 2, f.oy + fh - 12);
    } else if (live) {
      ok = live.acc >= data.need - 1e-9;
      c.fillStyle = ok ? P.green : P.ink; c.font = A.font(Math.round(24 * fs), true);
      c.fillText(Math.round(live.acc * 100) + "%", W / 2, f.oy + 30 * fs);
    } else if (!hinted) {
      c.fillStyle = P.dim; c.font = A.font(Math.round(13 * fs), false);
      c.fillText("drag a line between the two classes", W / 2, f.oy + fh - 14);
    }
    if (data.noisy && phase === "aim" && !live) {
      c.fillStyle = P.ochre; c.font = A.font(Math.round(12 * fs), true);
      c.fillText("noisy labels: " + Math.floor(data.need * 100) + "% is enough", W / 2, f.oy + 20 * fs);
    }

    for (i = 0; i < floats.length; i++) {
      p = floats[i];
      c.globalAlpha = clamp(1.7 - p.age * 1.5, 0, 1);
      c.fillStyle = p.color; c.font = A.font(Math.round(p.size * fs), true);
      c.fillText(p.text, clamp(f.ox + p.x * f.s, 80, W - 80), clamp(f.oy + p.y * f.s, HUD + 24, H - 12));
    }
    c.globalAlpha = 1;

    // HUD
    c.textAlign = "left";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("SOLVED", 16, 20);
    c.fillStyle = P.ink; c.font = A.font(Math.round(20 * fs), true);
    c.fillText(String(solved), 16, 42);
    c.textAlign = "right";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("SCORE", W - 16, 20);
    c.fillStyle = P.ink; c.font = A.font(Math.round(20 * fs), true);
    c.fillText(String(score), W - 16, 42);

    // clock
    var bw = Math.min(W * 0.42, 300), bx = (W - bw) / 2, low = timeLeft < 8;
    u = clamp(timeLeft / START_TIME, 0, 1);
    c.fillStyle = P.faint; c.fillRect(bx, 30, bw, 6);
    c.fillStyle = low ? P.red : P.green; c.fillRect(bx, 30, bw * u, 6);
    c.textAlign = "center";
    c.fillStyle = low ? P.red : P.ink; c.font = A.font(Math.round(14 * fs), true);
    c.fillText(Math.ceil(timeLeft) + "s", W / 2, 22);
  }

  return {
    title: "Decision Boundary",
    rules: [
      "Drag one straight line that splits the circles from the diamonds.",
      "Every dataset you separate adds time. A line that fails costs 3 seconds.",
      "The wider the gap you leave on both sides, the more it scores.",
    ],
    help: "Press, drag and release to draw the line. Which side is which does not matter. P pauses, M toggles sound.",
    reset: reset,
    update: update,
    draw: draw,
    down: function (p) {
      if (phase !== "aim") return;
      var q = toField(p);
      drag = { ax: q.x, ay: q.y, sx: p.x, sy: p.y };
      live = null; hinted = true;
    },
    move: function (p) {
      if (!drag || phase !== "aim") return;
      var q = toField(p);
      live = Math.hypot(p.x - drag.sx, p.y - drag.sy) > 14 ? evaluate(drag.ax, drag.ay, q.x, q.y) : null;
    },
    up: function (p) {
      if (!drag || phase !== "aim") { drag = null; live = null; return; }
      var q = toField(p), long = Math.hypot(p.x - drag.sx, p.y - drag.sy) > 24;
      var ev = long ? evaluate(drag.ax, drag.ay, q.x, q.y) : null;
      drag = null; live = null;
      if (ev) commit(ev);
    },
    release: function () { drag = null; live = null; },
  };
});
