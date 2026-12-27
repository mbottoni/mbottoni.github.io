/* Gradient Descent: a one-button downhill surfer.
 *
 * Ride the loss landscape. Hold to dive (extra pull down the slopes), release
 * at a crest to launch and fly. Landing on a downslope while diving is a
 * perfect landing: it keeps your speed and builds a combo that multiplies
 * every bonus (the combo lapses if you go too long without another one). A
 * wall chases you and keeps accelerating, so a run always ends; the score is
 * the distance descended plus coin, landing and air-time bonuses.
 *
 * The terrain is a sum of sines whose phases are drawn per run and whose
 * amplitudes drift with distance, so no two runs share a landscape. */
Arcade.register("gradient-descent", function (A) {
  "use strict";
  var P = A.pal, clamp = A.clamp;

  // ---- tunables ----------------------------------------------------------
  var GRAV = 1300;        // gravity (px/s^2)
  var DIVE = 1500;        // extra downward pull while holding
  var DIG = 2.6;           // ...and how much harder it bites when held uphill
  var MAXV = 1300, MINV = 45;
  var FRICTION = 0.3;     // drag: speed has to be earned on the slopes
  var CAM_X = 0.3, CAM_Y = 0.46;   // where the ball sits on screen
  var BALL_R = 10;
  var CHUNK = 700;        // terrain is scanned for coin spots in chunks
  var WALL_LEAD = 1500;   // the wall never falls further behind than this
  var WARN = 420;         // gap at which the wall warning starts
  var COMBO_TIME = 7;     // seconds a combo survives without a perfect landing

  var SKIES = [
    [[20, 23, 34], [42, 32, 48]],
    [[17, 24, 40], [28, 42, 62]],
    [[26, 20, 38], [56, 30, 58]],
    [[14, 27, 34], [26, 48, 52]],
  ];

  // ---- state -------------------------------------------------------------
  var seed = 1, ph = [0, 0, 0, 0, 0], startX = 0;
  var ball, px, py, holding, camY, zoomK, skyMix, t, wall, warnT, shake;
  var pts, coinsGot, combo, comboT, bestCombo, perfects, airT, longestAir, prevSlope, epoch;
  var coins, lines, lineSeq, lastLineX, chunks, particles, floats, trail, banner;

  function hash(n) {
    var x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function frac(x) { return x - Math.floor(x); }

  // Terrain: a gentle net downward trend plus rolling hills. The two big
  // components breathe slowly, so calm stretches alternate with wild ones,
  // and the swell grows a little with distance.
  function h(x) {
    var a1 = 50 * (1 + 0.32 * Math.sin(x / 5200 + ph[3])) * (1 + 0.2 * Math.min(1, x / 40000));
    var a2 = 15 * (1 + 0.45 * Math.sin(x / 3100 + ph[4]));
    return -0.16 * x
      + a1 * Math.sin(0.0060 * x + ph[0])
      + a2 * Math.sin(0.0180 * x + ph[1])
      + 5 * Math.sin(0.0460 * x + ph[2]);
  }
  function dh(x) { return h(x + 0.5) - h(x - 0.5); }

  function mult() { return 1 + Math.min(combo, 4); }
  function dist() { return Math.max(0, Math.floor((ball.x - startX) / 8)); }
  function score() { return dist() + pts; }
  function speed() { return ball.air ? Math.hypot(ball.vx, ball.vy) : ball.v; }

  function reset() {
    var i, x;
    seed = 1 + Math.floor(Math.random() * 1e6);
    for (i = 0; i < 5; i++) ph[i] = hash(i + 1) * 6.2832;
    startX = 120;
    for (x = 120; x < 3000; x += 10) {          // start on a clear downhill run
      if (dh(x) < -0.22 && dh(x + 80) < -0.1) { startX = x; break; }
    }
    ball = { x: startX, y: h(startX), v: 360, vx: 0, vy: 0, air: false };
    px = ball.x; py = ball.y;
    holding = false; camY = ball.y; zoomK = 1; skyMix = 0; t = 0;
    wall = startX - 760; warnT = 0; shake = 0;
    pts = 0; coinsGot = 0; combo = 0; comboT = 0; bestCombo = 0; perfects = 0;
    airT = 0; longestAir = 0; prevSlope = dh(startX); epoch = 1;
    coins = []; lines = {}; lineSeq = 0; lastLineX = startX + 260; chunks = {};
    particles = []; floats = []; trail = []; banner = null;
    ensureChunks();
  }

  // ---- coins -------------------------------------------------------------
  // Two kinds of coin line, both found by scanning the terrain: a run of
  // coins on the surface leading into a valley (dive through it), and an arc
  // after a crest that follows the flight of a ball launched there.
  function ensureChunks() {
    var c0 = Math.floor(ball.x / CHUNK), c;
    for (c = c0; c <= c0 + 3; c++) {
      if (!chunks[c]) { chunks[c] = 1; scanChunk(c); }
    }
  }
  function scanChunk(c) {
    var x0 = c * CHUNK, x, d, prev = dh(x0), n = 0;
    for (x = x0 + 10; x <= x0 + CHUNK; x += 10) {
      d = dh(x);
      if (prev > 0.02 && d <= 0.02) crestLine(x, c * 31 + n++);
      else if (prev < -0.02 && d >= -0.02) valleyLine(x, c * 31 + n++);
      prev = d;
    }
  }
  function valleyLine(xv, k) {
    if (xv - 215 < lastLineX + 380 || hash(k) > 0.7) return;
    if (h(xv - 170) - h(xv) < 26 || h(xv + 130) - h(xv) < 8) return;   // a ripple, not a valley
    var id = ++lineSeq, i, x;
    for (i = 0; i < 6; i++) {
      x = xv - 215 + i * 43;
      coins.push({ x: x, y: h(x) + 12, line: id, got: false });
    }
    lines[id] = { n: 6, got: 0 };
    lastLineX = xv;
  }
  function crestLine(xc, k) {
    if (xc < lastLineX + 380 || hash(k + 0.5) > 0.8) return;
    if (h(xc) - h(xc - 170) < 14) return;                              // no run-up to launch from
    var v0 = 460 + hash(k + 7.3) * 260, id = ++lineSeq, n = 0, i, tau, x = xc, y;
    for (i = 0; i < 5; i++) {
      tau = 0.16 + i * 0.12;
      x = xc + v0 * tau;
      y = h(xc) + 40 * tau - 0.5 * GRAV * tau * tau;
      if (y < h(x) + 18) break;
      coins.push({ x: x, y: y + BALL_R, line: id, got: false });
      n++;
    }
    if (n < 3) { coins.length -= n; lineSeq--; return; }
    lines[id] = { n: n, got: 0 };
    lastLineX = x;
  }
  // Distance from a coin to the segment the ball swept this frame, so a fast
  // ball cannot step over a coin between two frames.
  function sweepDist(cx, cy, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    var u = l2 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / l2, 0, 1) : 0;
    return Math.hypot(cx - (x0 + u * dx), cy - (y0 + u * dy));
  }
  function collect() {
    var i, c, m, ln;
    for (i = 0; i < coins.length; i++) {
      c = coins[i];
      if (c.got || c.x < px - 40 || c.x > ball.x + 40) continue;
      if (sweepDist(c.x, c.y, px, py + BALL_R, ball.x, ball.y + BALL_R) > 27) continue;
      c.got = true; coinsGot++;
      m = mult();
      pts += 4 * m;
      if (ball.air) ball.vx = Math.min(MAXV, ball.vx + 30);
      else ball.v = Math.min(MAXV, ball.v + 35);
      burst(c.x, c.y, 5, P.yellow, 150);
      ln = lines[c.line];
      ln.got++;
      A.tone(880 + 70 * ln.got, 0.07, { vol: 0.04 });
      if (ln.got === ln.n) {
        pts += 20 * m;
        say("line  +" + 20 * m, P.yellow, 15, 0);
        A.tone(1320, 0.2, { delay: 0.06, vol: 0.05 });
      }
    }
    while (coins.length && coins[0].x < ball.x - 1400) {
      if (lines[coins[0].line] && --lines[coins[0].line].n <= 0) delete lines[coins[0].line];
      coins.shift();
    }
  }

  // ---- effects -----------------------------------------------------------
  function burst(x, y, n, color, power) {
    var i, a, v;
    if (A.reduced) n = Math.min(n, 3);
    for (i = 0; i < n; i++) {
      a = Math.random() * Math.PI;                 // upper half-plane
      v = power * (0.35 + Math.random() * 0.65);
      particles.push({
        x: x, y: y, vx: Math.cos(a) * v + (ball.air ? 0 : ball.v * 0.25),
        vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.3, age: 0, color: color,
      });
    }
  }
  function say(text, color, size, lift) {
    floats.push({ text: text, color: color, size: size, rise: 30 + (lift || 0), age: 0 });
  }

  // ---- simulation --------------------------------------------------------
  // Grounded: the ball rolls along the surface with a scalar speed `v`;
  // gravity along the slope accelerates it downhill and slows it uphill, and
  // holding adds pull. Release at a crest with enough speed to launch.
  function land(gy) {
    var sl = dh(ball.x), L = Math.hypot(1, sl);
    var sp = Math.hypot(ball.vx, ball.vy);
    var vt = (ball.vx + ball.vy * sl) / L;          // speed along the slope
    var kept = vt / Math.max(1, sp), m, bonus;
    ball.y = gy;
    if (holding && sl < -0.08 && kept > 0.86 && vt > 300) {
      combo++; perfects++; comboT = COMBO_TIME;
      bestCombo = Math.max(bestCombo, combo);
      m = mult();
      vt *= 1.12;
      pts += 25 * m;
      say(m > 1 ? "perfect ×" + m : "perfect", P.yellow, 19, 0);
      burst(ball.x, gy, 12, P.yellow, 260);
      A.tone(660, 0.1, { vol: 0.05 });
      A.tone(990, 0.16, { delay: 0.07, vol: 0.05 });
    } else if (kept < 0.62) {
      if (combo > 0) say("combo lost", P.red, 13, 0);
      combo = 0;
      burst(ball.x, gy, 10, "rgba(255,255,255,.75)", 190);
      if (!A.reduced) shake = Math.min(9, 3 + sp / 200);
      A.tone(110, 0.16, { type: "sine", to: 60, vol: 0.09 });
    } else {
      burst(ball.x, gy, 5, "rgba(255,255,255,.55)", 120);
    }
    if (airT >= 0.45) {
      bonus = Math.round(airT * 15) * mult();
      pts += bonus;
      say("air " + airT.toFixed(1) + "s  +" + bonus, P.blue, 13, 24);
    }
    longestAir = Math.max(longestAir, airT);
    ball.v = clamp(vt, MINV, MAXV);
    ball.air = false; airT = 0; prevSlope = sl;
  }

  function update(dt) {
    var g = holding ? GRAV + DIVE : GRAV, s, s2, L, i, p, e, gap;
    px = ball.x; py = ball.y;

    if (!ball.air) {
      s = dh(ball.x); L = Math.hypot(1, s);
      // Diving into a climb digs in: holding only pays on the way down.
      ball.v += (-(holding && s > 0 ? GRAV + DIVE * DIG : g) * s / L) * dt;
      ball.v *= (1 - FRICTION * dt);
      ball.v = clamp(ball.v, MINV, MAXV);
      ball.x += ball.v * dt / L;                    // advance along the surface
      ball.y = h(ball.x);
      s2 = dh(ball.x);
      if (prevSlope > 0.03 && s2 < 0.03 && ball.v > 360 && !holding) {
        L = Math.hypot(1, s2);
        ball.air = true; airT = 0;
        ball.vx = ball.v / L;
        ball.vy = ball.v * s2 / L + 40;             // a little pop
        A.tone(300, 0.2, { to: 640, vol: 0.03 });
      }
      prevSlope = s2;
    } else {
      airT += dt;
      ball.vy -= g * dt;
      ball.vx = Math.min(ball.vx, MAXV);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.y <= h(ball.x)) land(h(ball.x));
    }

    ensureChunks();
    collect();

    // Camera: ease vertically, and pull back a little at speed for look-ahead.
    camY += (ball.y - camY) * Math.min(1, dt * 6);
    zoomK += ((1 - 0.2 * clamp((speed() - 450) / 850, 0, 1)) - zoomK) * Math.min(1, dt * 2);

    trail.push({ x: ball.x, y: ball.y + BALL_R, v: speed() });
    if (trail.length > 44) trail.shift();
    for (i = particles.length - 1; i >= 0; i--) {
      p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      p.vy -= 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (i = floats.length - 1; i >= 0; i--) {
      floats[i].age += dt;
      floats[i].rise += 44 * dt;
      if (floats[i].age > 1.1) floats.splice(i, 1);
    }
    if (combo > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }
    if (banner) { banner.age += dt; if (banner.age > 1.8) banner = null; }
    if (shake > 0) shake = Math.max(0, shake - dt * 26);

    e = 1 + Math.floor(dist() / 1000);
    if (e > epoch) {
      epoch = e;
      banner = { text: "epoch " + e, age: 0 };
      A.tone(523, 0.12, { vol: 0.04 });
      A.tone(784, 0.18, { delay: 0.1, vol: 0.04 });
    }
    skyMix += (epoch - 1 - skyMix) * Math.min(1, dt * 0.8);

    // The wall creeps right and keeps accelerating: sooner or later it
    // outruns even a perfect run. It also never drops out of reach.
    wall += (190 + t * 9) * dt;
    if (wall < ball.x - WALL_LEAD) wall = ball.x - WALL_LEAD;
    gap = ball.x - wall;
    if (gap < WARN) {
      warnT -= dt;
      if (warnT <= 0) {
        A.tone(170, 0.05, { type: "square", vol: 0.025 });
        warnT = 0.14 + 0.5 * gap / WARN;
      }
    }
    t += dt;

    if (gap <= 0) {
      A.tone(300, 0.5, { to: 70, type: "sawtooth", vol: 0.06 });
      A.finish({
        title: "Caught by the wall",
        score: score(),
        rows: [
          ["Loss descended", dist()],
          ["Coins", coinsGot],
          ["Perfect landings", perfects],
          ["Best combo", "×" + (1 + Math.min(bestCombo, 4))],
          ["Longest flight", longestAir.toFixed(1) + " s"],
        ],
      });
    }
  }

  // ---- rendering ---------------------------------------------------------
  function mix(a, b, u) {
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * u) + "," +
      Math.round(a[1] + (b[1] - a[1]) * u) + "," + Math.round(a[2] + (b[2] - a[2]) * u) + ")";
  }

  function draw(c, W, H) {
    var base = clamp(W / 760, 0.58, 1.2), z = base * zoomK;
    var ox = W * CAM_X, oy = H * CAM_Y;
    var camX = ball.x - ox / z;                     // world x at the left edge
    var small = W < 480, fs = small ? 0.84 : 1;
    var sp = speed(), gap = ball.x - wall;
    var i, sx, u, y, p, a, k0, k1;
    function wx(x) { return (x - ball.x) * z + ox; }
    function wy(yy) { return oy - (yy - camY) * z; }

    // sky, drifting through a few moods as the epochs pass
    k0 = Math.floor(skyMix) % SKIES.length; k1 = (k0 + 1) % SKIES.length; u = frac(skyMix);
    var sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, mix(SKIES[k0][0], SKIES[k1][0], u));
    sky.addColorStop(1, mix(SKIES[k0][1], SKIES[k1][1], u));
    c.fillStyle = sky; c.fillRect(0, 0, W, H);

    c.save();
    if (shake > 0.2) c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    // stars and two distant ridges, each drifting slower than the ground
    for (i = 0; i < 40; i++) {
      sx = frac(i * 0.618 - camX * 0.00003) * (W + 20) - 10;
      a = 0.22 + 0.4 * frac(i * 0.531);
      if (!A.reduced) a *= 0.75 + 0.25 * Math.sin(t * 2 + i);
      c.fillStyle = "rgba(244,242,238," + a.toFixed(3) + ")";
      c.beginPath(); c.arc(sx, frac(i * 0.371) * H * 0.62, 0.6 + frac(i * 0.77), 0, 6.2832); c.fill();
    }
    for (i = 0; i < 2; i++) {
      c.beginPath(); c.moveTo(0, H);
      for (sx = 0; sx <= W + 8; sx += 8) {
        u = camX * (i ? 0.3 : 0.14) + sx;
        c.lineTo(sx, H * (i ? 0.64 : 0.52) + 28 * Math.sin(u * 0.0042 + i * 2) + 12 * Math.sin(u * 0.011 + i));
      }
      c.lineTo(W, H); c.closePath();
      c.fillStyle = i ? "rgba(116,168,255,.07)" : "rgba(183,156,242,.06)";
      c.fill();
    }

    // loss landscape: filled ground, contour lines under the surface
    var surface = new Path2D(), ground = new Path2D();
    ground.moveTo(-4, H + 4);
    for (sx = -4; sx <= W + 4; sx += 4) {
      y = wy(h(camX + sx / z));
      if (sx === -4) surface.moveTo(sx, y); else surface.lineTo(sx, y);
      ground.lineTo(sx, y);
    }
    ground.lineTo(W + 4, H + 4); ground.closePath();
    var grd = c.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, "#b9402c"); grd.addColorStop(0.5, "#7a2f57"); grd.addColorStop(1, "#2156a5");
    c.fillStyle = grd; c.fill(ground);
    c.lineWidth = 1.5;
    [[16, 0.13], [36, 0.085], [62, 0.05]].forEach(function (o) {
      c.save(); c.translate(0, o[0] * z);
      c.strokeStyle = "rgba(255,255,255," + o[1] + ")"; c.stroke(surface);
      c.restore();
    });
    c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 2; c.stroke(surface);

    // coins
    for (i = 0; i < coins.length; i++) {
      p = coins[i];
      if (p.got) continue;
      sx = wx(p.x);
      if (sx < -20 || sx > W + 20) continue;
      y = wy(p.y + (A.reduced ? 0 : 2 * Math.sin(t * 5 + p.x * 0.02)));
      c.beginPath(); c.arc(sx, y, Math.max(4, 6.5 * z), 0, 6.2832);
      c.fillStyle = P.yellow; c.fill();
      c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 1.5; c.stroke();
    }

    // the wall
    var dwx = wx(wall);
    if (dwx > -60) {
      var dg = c.createLinearGradient(Math.min(0, dwx - 240), 0, dwx, 0);
      dg.addColorStop(0, "rgba(186,57,37,.72)"); dg.addColorStop(1, "rgba(186,57,37,.18)");
      c.fillStyle = dg; c.fillRect(-10, -10, dwx + 10, H + 20);
      c.strokeStyle = "rgba(236,122,92,.95)"; c.lineWidth = 3;
      c.beginPath(); c.moveTo(dwx, -10); c.lineTo(dwx, H + 10); c.stroke();
    }

    // speed trail
    for (i = 1; i < trail.length; i++) {
      u = i / trail.length;
      a = u * (0.2 + 0.4 * clamp(trail[i].v / MAXV, 0, 1));
      c.strokeStyle = trail[i].v > 800
        ? "rgba(242,209,26," + a.toFixed(3) + ")" : "rgba(255,255,255," + a.toFixed(3) + ")";
      c.lineWidth = (1.5 + 3.5 * u) * z;
      c.beginPath();
      c.moveTo(wx(trail[i - 1].x), wy(trail[i - 1].y));
      c.lineTo(wx(trail[i].x), wy(trail[i].y));
      c.stroke();
    }

    // dust and sparks
    for (i = 0; i < particles.length; i++) {
      p = particles[i];
      c.globalAlpha = 1 - p.age / p.life;
      c.fillStyle = p.color;
      c.beginPath(); c.arc(wx(p.x), wy(p.y), 2.2 * z, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;

    // the ball, stretched along its motion
    var bx = wx(ball.x), by = wy(ball.y + BALL_R);
    var ang = ball.air ? Math.atan2(-ball.vy, ball.vx) : -Math.atan(dh(ball.x));
    var st = 0.22 * clamp(sp / MAXV, 0, 1);
    if (holding && A.state === "play") {
      c.beginPath(); c.arc(bx, by, 19 * z, 0, 6.2832);
      c.fillStyle = "rgba(242,209,26,.26)"; c.fill();
    }
    c.save();
    c.translate(bx, by); c.rotate(ang); c.scale(1 + st, 1 - st);
    c.beginPath(); c.arc(0, 0, BALL_R * z, 0, 6.2832);
    c.fillStyle = P.ink; c.fill();
    c.lineWidth = 3 * z;
    c.strokeStyle = holding && A.state === "play" ? P.yellow : P.deep;
    c.stroke();
    c.restore();

    // floating score text
    c.textAlign = "center";
    for (i = 0; i < floats.length; i++) {
      p = floats[i];
      c.globalAlpha = clamp(1.6 - p.age * 1.5, 0, 1);
      c.fillStyle = p.color; c.font = A.font(Math.round(p.size * fs), true);
      c.fillText(p.text, clamp(bx, 80, W - 80), Math.max(70, by - p.rise));
    }
    c.globalAlpha = 1;
    c.restore();

    // wall warning: the left edge pulses as the gap closes
    if (gap < WARN && A.state !== "ready") {
      a = (1 - gap / WARN) * (A.reduced ? 0.4 : 0.3 + 0.18 * Math.sin(t * 11));
      var vg = c.createLinearGradient(0, 0, W * 0.22, 0);
      vg.addColorStop(0, "rgba(236,122,92," + clamp(a, 0, 0.6).toFixed(3) + ")");
      vg.addColorStop(1, "rgba(236,122,92,0)");
      c.fillStyle = vg; c.fillRect(0, 0, W * 0.22, H);
    }

    if (banner) {
      c.globalAlpha = clamp(Math.min(banner.age * 4, (1.8 - banner.age) * 2), 0, 1);
      c.fillStyle = P.ink; c.textAlign = "center";
      c.font = A.font(Math.round(26 * fs), true);
      c.fillText(banner.text, W / 2, H * 0.24);
      c.font = A.font(Math.round(12 * fs), false); c.fillStyle = P.dim;
      c.fillText("the wall is getting faster", W / 2, H * 0.24 + 20);
      c.globalAlpha = 1;
    }

    // HUD
    c.textAlign = "left";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("SCORE", 16, 22);
    c.fillStyle = P.ink; c.font = A.font(Math.round(26 * fs), true);
    c.fillText(String(score()), 16, 22 + 26 * fs);
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText("best " + A.best, 16, 26 + 26 * fs + 14 * fs);

    c.textAlign = "right";
    c.fillStyle = P.dim;
    c.fillText("SPEED " + Math.round(sp), W - 16, 22);
    c.fillStyle = gap < WARN ? P.red : P.dim;
    c.font = A.font(Math.round(11 * fs), gap < WARN);
    c.fillText("WALL " + Math.max(0, Math.round(gap / 8)) + " behind", W - 16, 22 + 16 * fs);

    if (combo > 0) {
      c.textAlign = "center";
      c.fillStyle = P.yellow; c.font = A.font(Math.round(22 * fs), true);
      c.fillText("×" + mult(), W / 2, 30);
      c.fillStyle = P.faint; c.fillRect(W / 2 - 24, 38, 48, 3);       // time left on the combo
      c.fillStyle = P.yellow; c.fillRect(W / 2 - 24, 38, 48 * clamp(comboT / COMBO_TIME, 0, 1), 3);
    }
  }

  function hold(on) { holding = on; }

  return {
    title: "Gradient Descent",
    rules: [
      "Ride the loss landscape downhill.",
      "Hold to dive down the slopes, release at a crest to launch and fly.",
      "Land on a downslope while diving for a perfect landing. Outrun the red wall.",
    ],
    help: "Hold the mouse, a finger or Space to dive; release to fly. P pauses, M toggles sound.",
    reset: reset,
    update: update,
    draw: draw,
    down: function () { hold(true); },
    up: function () { hold(false); },
    key: function (code, isDown) {
      if (code === "Space" || code === "ArrowDown" || code === "KeyS") hold(isDown);
    },
    release: function () { hold(false); },
  };
});
