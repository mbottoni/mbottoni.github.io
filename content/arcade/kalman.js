/* Beat the Kalman Filter: track a hidden target through noisy measurements.
 *
 * A target wanders around the field. You see it for a moment, then only a
 * stream of noisy position measurements (ten a second). Keep your cursor
 * where you think the target really is. A Kalman filter with a
 * constant-velocity model reads exactly the same measurements; when the round
 * ends the true path is revealed next to yours and the filter's, with the RMS
 * error of each. Three rounds, each noisier than the last.
 *
 * Scoring: a round is worth 1000 x (filter error / your error), so 1000 is a
 * tie with the filter and anything above it means you beat it. The filter's
 * process noise was tuned offline for this target (it also knows about the
 * walls), so a tie is a very good result; the heavy-noise round is where a
 * steady hand has the best chance.
 *
 * The simulation runs in a virtual field whose short side is 400 units, so
 * noise and speeds mean the same thing on a phone and on a desktop. */
Arcade.register("kalman", function (A) {
  "use strict";
  var P = A.pal, clamp = A.clamp;

  var HUD = 50;
  var DTM = 0.1;                 // seconds between measurements
  var SHOW = 2.0;                // the target is visible this long
  var ROUNDS = [
    { sigma: 14, dur: 13, label: "low noise" },
    { sigma: 28, dur: 13, label: "medium noise" },
    { sigma: 48, dur: 13, label: "heavy noise" },
  ];
  var ACC_SIGMA = 110, ACC_TAU = 0.9, VMIN = 45, VMAX = 120, WALL = 22;
  var Q = 150 * 150;             // filter's acceleration variance (swept offline)
  var KEY_SPEED = 250;

  var round, phase, pt, vw, vh, tgt, me, keys, meas, measT, kfT, kx, ky, zLast;
  var err, trace, sampleT, results, total, last;

  // ---- the target --------------------------------------------------------
  function stepTarget(dt) {
    var sp, k;
    tgt.ax += -tgt.ax * dt / ACC_TAU + ACC_SIGMA * Math.sqrt(dt) * A.gauss();
    tgt.ay += -tgt.ay * dt / ACC_TAU + ACC_SIGMA * Math.sqrt(dt) * A.gauss();
    tgt.vx += tgt.ax * dt; tgt.vy += tgt.ay * dt;
    sp = Math.hypot(tgt.vx, tgt.vy) || 1;
    k = sp > VMAX ? VMAX / sp : sp < VMIN ? VMIN / sp : 1;
    tgt.vx *= k; tgt.vy *= k;
    tgt.x += tgt.vx * dt; tgt.y += tgt.vy * dt;
    if (tgt.x < WALL) { tgt.x = WALL; tgt.vx = Math.abs(tgt.vx); tgt.ax = Math.abs(tgt.ax); }
    if (tgt.x > vw - WALL) { tgt.x = vw - WALL; tgt.vx = -Math.abs(tgt.vx); tgt.ax = -Math.abs(tgt.ax); }
    if (tgt.y < WALL) { tgt.y = WALL; tgt.vy = Math.abs(tgt.vy); tgt.ay = Math.abs(tgt.ay); }
    if (tgt.y > vh - WALL) { tgt.y = vh - WALL; tgt.vy = -Math.abs(tgt.vy); tgt.ay = -Math.abs(tgt.ay); }
  }

  // ---- one axis of a constant-velocity Kalman filter ---------------------
  function kfNew(p0, v0, sigma) {
    return { p: p0, v: v0, P00: 16, P01: 0, P11: 900, r: sigma * sigma };
  }
  function kfStep(k, z, dt) {
    // predict
    var P00 = k.P00 + dt * (2 * k.P01 + dt * k.P11) + Q * dt * dt * dt * dt / 4;
    var P01 = k.P01 + dt * k.P11 + Q * dt * dt * dt / 2;
    var P11 = k.P11 + Q * dt * dt;
    k.p += k.v * dt;
    // update
    var S = P00 + k.r, K0 = P00 / S, K1 = P01 / S, y = z - k.p;
    k.p += K0 * y; k.v += K1 * y;
    k.P00 = (1 - K0) * P00; k.P01 = (1 - K0) * P01; k.P11 = P11 - K1 * P01;
  }
  // The target bounces off the walls, and the filter is told so.
  function kfWalls(k, max) {
    if (k.p < WALL) { k.p = WALL; k.v = Math.abs(k.v); }
    if (k.p > max - WALL) { k.p = max - WALL; k.v = -Math.abs(k.v); }
  }

  // ---- rounds ------------------------------------------------------------
  function startRound(i) {
    var fh = Math.max(200, A.H - HUD), a = Math.random() * 6.2832;
    round = i;
    if (A.W >= fh) { vh = 400; vw = 400 * A.W / fh; } else { vw = 400; vh = 400 * fh / A.W; }
    tgt = {
      x: vw * (0.3 + 0.4 * Math.random()), y: vh * (0.3 + 0.4 * Math.random()),
      vx: 80 * Math.cos(a), vy: 80 * Math.sin(a), ax: 0, ay: 0,
    };
    if (!me || i === 0) me = { x: vw / 2, y: vh / 2 };
    me.x = clamp(me.x, 0, vw); me.y = clamp(me.y, 0, vh);
    phase = "show"; pt = 0;
    meas = []; measT = 0; kfT = 0; zLast = null;
    err = { you: 0, kf: 0, raw: 0, T: 0 };
    trace = { truth: [], you: [], kf: [] };
    sampleT = 0; last = null;
  }
  function beginTrack() {
    phase = "track"; pt = 0;
    // The filter gets the same head start as the player: it saw the target.
    // (Started one step back, because its first update predicts a step ahead.)
    kx = kfNew(tgt.x - tgt.vx * DTM, tgt.vx, ROUNDS[round].sigma);
    ky = kfNew(tgt.y - tgt.vy * DTM, tgt.vy, ROUNDS[round].sigma);
    measT = DTM;                                 // first measurement right away
  }
  function measure() {
    var s = ROUNDS[round].sigma;
    zLast = { x: tgt.x + s * A.gauss(), y: tgt.y + s * A.gauss() };
    meas.push({ x: zLast.x, y: zLast.y, age: 0 });
    kfStep(kx, zLast.x, DTM); kfStep(ky, zLast.y, DTM);
    kfWalls(kx, vw); kfWalls(ky, vh);
    kfT = measT;                                 // time already spent past this sample
  }
  function endRound() {
    var R = ROUNDS[round], T = Math.max(err.T, 1e-6);
    var you = Math.sqrt(err.you / T), kf = Math.sqrt(err.kf / T), raw = Math.sqrt(err.raw / T);
    var pts = Math.round(1000 * clamp(kf / Math.max(you, 1e-6), 0, 1.6));
    last = { you: you, kf: kf, raw: raw, pts: pts, label: R.label, won: you < kf };
    results.push(last);
    total += pts;
    phase = "reveal"; pt = 0;
    A.tone(last.won ? 784 : 392, 0.14, { vol: 0.05 });
    A.tone(last.won ? 1175 : 330, 0.2, { delay: 0.1, vol: 0.05 });
  }
  function next() {
    var wins = 0, i, rows = [], r, ratio;
    if (round < ROUNDS.length - 1) { startRound(round + 1); return; }
    for (i = 0; i < results.length; i++) {
      r = results[i];
      if (r.won) wins++;
      rows.push(["Round " + (i + 1) + ", " + r.label, "you " + r.you.toFixed(1) + " / filter " + r.kf.toFixed(1)]);
    }
    rows.push(["Rounds won", wins + " of " + results.length]);
    ratio = total / (1000 * results.length);
    A.finish({
      title: ratio >= 1 ? "You beat the Kalman filter"
        : ratio >= 0.85 ? "Nearly optimal"
        : ratio >= 0.65 ? "A solid estimator"
        : ratio >= 0.45 ? "About a moving average"
        : "Trust the filter",
      score: total,
      rows: rows,
      note: "RMS distance to the true position. 1000 points a round is a tie with the filter.",
    });
  }

  function reset() {
    results = []; total = 0; me = null;
    keys = { l: false, r: false, u: false, d: false };
    startRound(0);
  }

  function update(dt) {
    var R = ROUNDS[round], i, kxp, kyp, dx, dy;
    dx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); dy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
    if (dx || dy) {
      me.x = clamp(me.x + dx * KEY_SPEED * dt, 0, vw);
      me.y = clamp(me.y + dy * KEY_SPEED * dt, 0, vh);
    }
    pt += dt;
    if (phase === "show") {
      stepTarget(dt);
      if (pt >= SHOW) beginTrack();
    } else if (phase === "track") {
      stepTarget(dt);
      measT += dt; kfT += dt;
      if (measT >= DTM) { measT -= DTM; measure(); }
      kxp = clamp(kx.p + kx.v * kfT, WALL, vw - WALL);    // filter's prediction for now
      kyp = clamp(ky.p + ky.v * kfT, WALL, vh - WALL);
      err.you += ((me.x - tgt.x) * (me.x - tgt.x) + (me.y - tgt.y) * (me.y - tgt.y)) * dt;
      err.kf += ((kxp - tgt.x) * (kxp - tgt.x) + (kyp - tgt.y) * (kyp - tgt.y)) * dt;
      err.raw += ((zLast.x - tgt.x) * (zLast.x - tgt.x) + (zLast.y - tgt.y) * (zLast.y - tgt.y)) * dt;
      err.T += dt;
      sampleT += dt;
      if (sampleT >= 0.05) {
        sampleT = 0;
        trace.truth.push(tgt.x, tgt.y); trace.you.push(me.x, me.y); trace.kf.push(kxp, kyp);
      }
      for (i = meas.length - 1; i >= 0; i--) {
        meas[i].age += dt;
        if (meas[i].age > 1) meas.splice(i, 1);
      }
      if (pt >= R.dur) endRound();
    } else if (pt > 9) {
      next();                                    // nobody clicked: move on
    }
  }

  // ---- rendering ---------------------------------------------------------
  function fit() {
    var s = Math.min(A.W / vw, (A.H - HUD) / vh);
    return { s: s, ox: (A.W - vw * s) / 2, oy: HUD + ((A.H - HUD) - vh * s) / 2 };
  }
  function path(c, f, arr, upto, color, width, dash) {
    var n = Math.min(arr.length / 2, upto), i;
    if (n < 2) return;
    c.beginPath();
    c.moveTo(f.ox + arr[0] * f.s, f.oy + arr[1] * f.s);
    for (i = 1; i < n; i++) c.lineTo(f.ox + arr[2 * i] * f.s, f.oy + arr[2 * i + 1] * f.s);
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = "round";
    c.setLineDash(dash || []); c.stroke(); c.setLineDash([]);
    c.beginPath();
    c.arc(f.ox + arr[2 * n - 2] * f.s, f.oy + arr[2 * n - 1] * f.s, width + 1.5, 0, 6.2832);
    c.fillStyle = color; c.fill();
  }

  function draw(c, W, H) {
    var f = fit(), R = ROUNDS[round], small = W < 480, fs = small ? 0.86 : 1;
    var fw = vw * f.s, fh = vh * f.s, x, y, g, i, m, a, u, n, bw, bx, by, rows, lh;
    A.backdrop(c, W, H);

    c.save();
    c.beginPath(); c.rect(f.ox, f.oy, fw, fh); c.clip();
    c.strokeStyle = "rgba(244,242,238,.045)"; c.lineWidth = 1;
    g = 50 * f.s;
    c.beginPath();
    for (x = f.ox + g; x < f.ox + fw; x += g) { c.moveTo(x, f.oy); c.lineTo(x, f.oy + fh); }
    for (y = f.oy + g; y < f.oy + fh; y += g) { c.moveTo(f.ox, y); c.lineTo(f.ox + fw, y); }
    c.stroke();

    if (phase === "show") {
      x = f.ox + tgt.x * f.s; y = f.oy + tgt.y * f.s;
      u = A.reduced ? 0.5 : (pt * 1.6) % 1;
      c.beginPath(); c.arc(x, y, 8 + 22 * u, 0, 6.2832);
      c.strokeStyle = "rgba(244,242,238," + (0.6 * (1 - u)).toFixed(3) + ")"; c.lineWidth = 2; c.stroke();
      c.beginPath(); c.arc(x, y, 6, 0, 6.2832); c.fillStyle = P.ink; c.fill();
    } else if (phase === "track") {
      for (i = 0; i < meas.length; i++) {
        m = meas[i];
        x = f.ox + m.x * f.s; y = f.oy + m.y * f.s;
        a = 1 - m.age;
        c.beginPath(); c.arc(x, y, 3.2, 0, 6.2832);
        c.fillStyle = "rgba(224,176,79," + (0.15 + 0.8 * a).toFixed(3) + ")"; c.fill();
        if (m.age < 0.14 && !A.reduced) {
          c.beginPath(); c.arc(x, y, 3 + m.age * 60, 0, 6.2832);
          c.strokeStyle = "rgba(224,176,79," + (0.7 * (1 - m.age / 0.14)).toFixed(3) + ")";
          c.lineWidth = 1.5; c.stroke();
        }
      }
    } else {
      n = trace.truth.length / 2;
      u = A.reduced ? n : Math.ceil(n * clamp(pt / 1.3, 0, 1));
      path(c, f, trace.kf, u, P.blue, 2);
      path(c, f, trace.you, u, P.yellow, 2);
      path(c, f, trace.truth, u, P.ink, 2.5);
    }

    // your estimate
    if (phase !== "reveal") {
      x = f.ox + me.x * f.s; y = f.oy + me.y * f.s;
      c.strokeStyle = P.yellow; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, small ? 17 : 13, 0, 6.2832); c.stroke();
      c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x + 4, y); c.moveTo(x, y - 4); c.lineTo(x, y + 4); c.stroke();
    }
    c.restore();

    c.textAlign = "center";
    if (phase === "show") {
      c.fillStyle = P.ink; c.font = A.font(Math.round(17 * fs), true);
      c.fillText("Round " + (round + 1) + " of " + ROUNDS.length + ": " + R.label, W / 2, f.oy + 30 * fs);
      c.fillStyle = P.dim; c.font = A.font(Math.round(12 * fs), false);
      c.fillText("lock on to the target. It hides in " + Math.max(1, Math.ceil(SHOW - pt)) + "…", W / 2, f.oy + 30 * fs + 18);
    } else if (phase === "reveal" && last) {
      // result card
      rows = [
        [P.yellow, "you", last.you],
        [P.blue, "Kalman filter", last.kf],
        [P.ochre, "raw measurements", last.raw],
      ];
      lh = Math.round(19 * fs);
      bw = Math.min(W - 24, 330 * fs + 20);
      var bh = lh * 3 + 72 * fs;
      bx = (W - bw) / 2; by = f.oy + fh - bh - 12;
      c.fillStyle = "rgba(13,14,22,.84)";
      c.beginPath();
      if (c.roundRect) c.roundRect(bx, by, bw, bh, 10); else c.rect(bx, by, bw, bh);
      c.fill();
      c.strokeStyle = "rgba(244,242,238,.16)"; c.lineWidth = 1; c.stroke();
      c.fillStyle = last.won ? P.green : P.ink; c.font = A.font(Math.round(18 * fs), true);
      c.fillText((last.won ? "You beat the filter  +" : "+") + last.pts, W / 2, by + 26 * fs);
      c.font = A.font(Math.round(12 * fs), false);
      for (i = 0; i < 3; i++) {
        y = by + 26 * fs + 12 + lh * (i + 1);
        c.fillStyle = rows[i][0];
        c.fillRect(bx + 16, y - 6, 14, 3);
        c.textAlign = "left"; c.fillStyle = P.dim;
        c.fillText(rows[i][1], bx + 38, y);
        c.textAlign = "right"; c.fillStyle = P.ink;
        c.fillText("error " + rows[i][2].toFixed(1), bx + bw - 16, y);
      }
      c.textAlign = "center"; c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
      c.fillText(pt > 0.9 ? "click or press Space to continue" : " ", W / 2, by + bh - 10);
      c.fillStyle = P.dim;
      c.fillText("white: the true path", W / 2, f.oy + 18);
    }

    // HUD
    c.textAlign = "left";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("ROUND", 16, 20);
    c.fillStyle = P.ink; c.font = A.font(Math.round(20 * fs), true);
    c.fillText((round + 1) + "/" + ROUNDS.length, 16, 42);
    c.textAlign = "right";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("SCORE", W - 16, 20);
    c.fillStyle = P.ink; c.font = A.font(Math.round(20 * fs), true);
    c.fillText(String(total), W - 16, 42);

    bw = Math.min(W * 0.42, 300); bx = (W - bw) / 2;
    u = phase === "track" ? clamp(1 - pt / R.dur, 0, 1) : phase === "show" ? 1 : 0;
    c.fillStyle = P.faint; c.fillRect(bx, 30, bw, 6);
    c.fillStyle = P.ochre; c.fillRect(bx, 30, bw * u, 6);
    c.textAlign = "center";
    c.fillStyle = P.ink; c.font = A.font(Math.round(13 * fs), true);
    c.fillText(phase === "track" ? Math.ceil(R.dur - pt) + "s   noise σ = " + R.sigma
      : phase === "show" ? "get ready" : "round over", W / 2, 22);
  }

  function aim(p) {
    var f = fit();
    me.x = clamp((p.x - f.ox) / f.s, 0, vw);
    me.y = clamp((p.y - f.oy) / f.s, 0, vh);
  }
  function setKey(code, on) {
    if (code === "ArrowLeft" || code === "KeyA") keys.l = on;
    else if (code === "ArrowRight" || code === "KeyD") keys.r = on;
    else if (code === "ArrowUp" || code === "KeyW") keys.u = on;
    else if (code === "ArrowDown" || code === "KeyS") keys.d = on;
    else return false;
    return true;
  }

  return {
    title: "Beat the Kalman Filter",
    rules: [
      "A target wanders the field. You see it for two seconds, then only noisy measurements of it.",
      "Keep your cursor where you think it really is.",
      "A Kalman filter reads the same measurements. Get a smaller error than it does.",
    ],
    help: "Move the mouse, drag a finger, or use the arrow keys / WASD. Three rounds, each noisier. P pauses, M toggles sound.",
    reset: reset,
    update: update,
    draw: draw,
    down: function (p) {
      if (phase === "reveal") { if (pt > 0.9) next(); return; }
      aim(p);
    },
    move: function (p) { if (phase !== "reveal") aim(p); },
    key: function (code, isDown) {
      if (setKey(code, isDown)) return;
      if (isDown && phase === "reveal" && pt > 0.9 && (code === "Space" || code === "Enter")) next();
    },
    release: function () { keys.l = keys.r = keys.u = keys.d = false; },
  };
});
