/* Explore / Exploit: a multi-armed bandit, played against the algorithms.
 *
 * Each machine pays out with a hidden probability. You have a fixed number of
 * pulls per round: spend too many exploring and you waste them on bad
 * machines, too few and you never find the best one. Three classic bandit
 * algorithms (epsilon-greedy, UCB1, Thompson sampling) play the same machines
 * alongside you, one pull each time you pull.
 *
 * The comparison is fair: every machine has one pre-drawn sequence of
 * outcomes, and the k-th pull of a machine pays the same for whoever makes
 * it, so luck in the draws is shared and only the choices differ.
 *
 * Three rounds with 4, 5 and 6 machines. Score: 10 per win, plus 40 for each
 * algorithm you out-earn in a round (20 for a tie). */
Arcade.register("bandit", function (A) {
  "use strict";
  var P = A.pal, clamp = A.clamp;

  var HUD = 50;
  var ROUNDS = [{ arms: 4, pulls: 25 }, { arms: 5, pulls: 25 }, { arms: 6, pulls: 25 }];
  var BOTS = [
    { name: "ε-greedy", short: "ε-gr", color: P.green },
    { name: "UCB1", short: "UCB1", color: P.blue },
    { name: "Thompson", short: "Thom", color: P.violet },
  ];
  var KEYS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"];

  var round, arms, bots, left, mine, regret, phase, pt, floats, results, total, hover, bestArm;

  // ---- setup -------------------------------------------------------------
  function startRound(i) {
    var R = ROUNDS[i], ps, sorted, j, k, guard = 0;
    round = i;
    do {                                         // a clear but not obvious best machine
      ps = [];
      for (j = 0; j < R.arms; j++) ps.push(0.12 + 0.76 * Math.random());
      sorted = ps.slice().sort(function (a, b) { return b - a; });
    } while (++guard < 200 && (sorted[0] - sorted[1] < 0.07 || sorted[0] - sorted[1] > 0.3 || sorted[0] < 0.5));
    arms = ps.map(function (p) {
      var stream = [];
      for (k = 0; k < R.pulls; k++) stream.push(Math.random() < p ? 1 : 0);
      return { p: p, stream: stream, n: 0, w: 0, last: -1, lastT: 9 };
    });
    bestArm = ps.indexOf(sorted[0]);
    bots = BOTS.map(function () {
      var n = [], w = [];
      for (j = 0; j < R.arms; j++) { n.push(0); w.push(0); }
      return { n: n, w: w, total: 0 };
    });
    left = R.pulls; mine = 0; phase = "play"; pt = 0; hover = -1; floats = [];
  }

  // ---- the algorithms ----------------------------------------------------
  function untried(b) {
    for (var j = 0; j < b.n.length; j++) if (!b.n[j]) return j;
    return -1;
  }
  function argmax(vals) {
    var best = 0, j;
    for (j = 1; j < vals.length; j++) if (vals[j] > vals[best]) best = j;
    return best;
  }
  // Beta(a, b) for whole a, b: the a-th smallest of a + b - 1 uniforms.
  function beta(a, b) {
    var u = [], j;
    for (j = 0; j < a + b - 1; j++) u.push(Math.random());
    u.sort(function (x, y) { return x - y; });
    return u[a - 1];
  }
  function choose(kind, b, t) {
    var j = untried(b);
    if (kind === 0) {                            // epsilon-greedy, epsilon = 0.1
      if (j >= 0) return j;
      if (Math.random() < 0.1) return Math.floor(Math.random() * b.n.length);
      return argmax(b.n.map(function (n, i) { return b.w[i] / n; }));
    }
    if (kind === 1) {                            // UCB1
      if (j >= 0) return j;
      return argmax(b.n.map(function (n, i) { return b.w[i] / n + Math.sqrt(2 * Math.log(t) / n); }));
    }
    return argmax(b.n.map(function (n, i) {      // Thompson sampling, Beta(1, 1) prior
      return beta(b.w[i] + 1, n - b.w[i] + 1);
    }));
  }

  function pull(i) {
    var a = arms[i], o, t = ROUNDS[round].pulls - left + 1, k, j, r, g, beaten = 0, tied = 0, pts;
    if (phase !== "play" || !a) return;
    o = a.stream[a.n];
    a.n++; a.w += o; a.last = o; a.lastT = 0;
    mine += o; left--;
    regret += arms[bestArm].p - a.p;
    floats.push({ arm: i, text: o ? "+1" : "miss", win: !!o, age: 0 });
    A.tone(o ? 880 : 200, o ? 0.1 : 0.08, { vol: o ? 0.05 : 0.035, type: o ? "triangle" : "sine" });
    for (k = 0; k < bots.length; k++) {
      j = choose(k, bots[k], t);
      r = arms[j].stream[bots[k].n[j]];
      bots[k].n[j]++; bots[k].w[j] += r; bots[k].total += r;
    }
    if (left > 0) return;
    for (k = 0; k < bots.length; k++) {
      if (mine > bots[k].total) beaten++; else if (mine === bots[k].total) tied++;
    }
    pts = 10 * mine + 40 * beaten + 20 * tied;
    g = { mine: mine, bots: bots.map(function (b) { return b.total; }), beaten: beaten, tied: tied, pts: pts };
    results.push(g);
    total += pts;
    phase = "reveal"; pt = 0;
    A.tone(beaten >= 2 ? 784 : 392, 0.14, { vol: 0.05 });
    A.tone(beaten >= 2 ? 1175 : 330, 0.2, { delay: 0.1, vol: 0.05 });
  }

  function next() {
    var i, r, rows = [], beaten = 0, wins = 0, max = 0;
    if (round < ROUNDS.length - 1) { startRound(round + 1); return; }
    for (i = 0; i < results.length; i++) {
      r = results[i];
      beaten += r.beaten; wins += r.mine; max += ROUNDS[i].pulls;
      rows.push(["Round " + (i + 1), r.mine + " vs " + r.bots.join("/")]);
    }
    rows.push(["Total wins", wins + " of " + max + " pulls"]);
    rows.push(["Expected wins given up", regret.toFixed(1)]);
    A.finish({
      title: beaten >= 7 ? "You out-earned the algorithms"
        : beaten >= 4 ? "A fair fight"
        : "The algorithms win this one",
      score: total,
      rows: rows,
      note: "Out-earned an algorithm in " + beaten + " of " + results.length * BOTS.length +
        " match-ups. Rounds read you vs " +
        BOTS.map(function (b) { return b.short; }).join(", ") + ".",
    });
  }

  function reset() {
    results = []; total = 0; regret = 0;
    startRound(0);
  }

  function update(dt) {
    var i;
    pt += dt;
    for (i = 0; i < arms.length; i++) arms[i].lastT += dt;
    for (i = floats.length - 1; i >= 0; i--) {
      floats[i].age += dt;
      if (floats[i].age > 0.9) floats.splice(i, 1);
    }
    if (phase === "reveal" && pt > 12) next();
  }

  // ---- layout and rendering ----------------------------------------------
  function layout(W, H) {
    var small = W < 480, n = arms.length;
    var board = small ? 92 : 62;                  // scoreboard height
    var pad = small ? 10 : 22, gap = small ? 6 : 12;
    var top = HUD + 10, bottom = H - board - 12;
    var w = Math.min((W - 2 * pad - (n - 1) * gap) / n, 132);
    var x0 = (W - (n * w + (n - 1) * gap)) / 2;
    return { small: small, board: board, top: top, bottom: bottom, w: w, gap: gap, x0: x0, pad: pad };
  }
  function armAt(p) {
    var L = layout(A.W, A.H), i, x;
    if (p.y < L.top || p.y > L.bottom) return -1;
    for (i = 0; i < arms.length; i++) {
      x = L.x0 + i * (L.w + L.gap);
      if (p.x >= x && p.x <= x + L.w) return i;
    }
    return -1;
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
  }

  function draw(c, W, H) {
    var L = layout(W, H), fs = L.small ? 0.86 : 1, R = ROUNDS[round];
    var i, a, x, y, h, gx, gw, gy, gh, mean, sd, u, f, k, col, bw, bx, by, vals, names, cols, maxv, cw, r;
    A.backdrop(c, W, H);

    h = L.bottom - L.top;
    for (i = 0; i < arms.length; i++) {
      a = arms[i];
      x = L.x0 + i * (L.w + L.gap); y = L.top;
      u = clamp(1 - a.lastT / 0.35, 0, 1);         // flash after a pull
      // machine body
      rr(c, x, y + (A.reduced ? 0 : 3 * u), L.w, h, 10);
      c.fillStyle = phase === "reveal" && i === bestArm ? "rgba(242,209,26,.10)"
        : hover === i && phase === "play" ? "rgba(244,242,238,.09)" : "rgba(244,242,238,.05)";
      c.fill();
      c.lineWidth = phase === "reveal" && i === bestArm ? 2 : 1;
      c.strokeStyle = phase === "reveal" && i === bestArm ? P.yellow
        : u > 0 ? (a.last ? P.green : "rgba(244,242,238,.5)")
        : hover === i && phase === "play" ? "rgba(244,242,238,.45)" : "rgba(244,242,238,.16)";
      c.stroke();

      // label
      c.textAlign = "center";
      c.fillStyle = P.ink; c.font = A.font(Math.round(17 * fs), true);
      c.fillText(String.fromCharCode(65 + i), x + L.w / 2, y + 24 * fs);
      if (!L.small) {
        c.fillStyle = P.dim; c.font = A.font(10, false);
        c.fillText("key " + (i + 1), x + L.w / 2, y + 24 * fs + 14);
      }

      // gauge: observed win rate, with a whisker for how unsure it still is
      gw = Math.min(L.w * 0.42, 40); gx = x + (L.w - gw) / 2;
      gy = y + (L.small ? 36 : 52); gh = h - (L.small ? 36 : 52) - 44 * fs;
      c.fillStyle = "rgba(244,242,238,.07)"; c.fillRect(gx, gy, gw, gh);
      if (a.n) {
        mean = a.w / a.n;
        c.fillStyle = P.ochre; c.fillRect(gx, gy + gh * (1 - mean), gw, gh * mean);
        // posterior Beta(w + 1, n - w + 1): mean and one standard deviation
        f = (a.w + 1) / (a.n + 2);
        sd = Math.sqrt(f * (1 - f) / (a.n + 3));
        c.strokeStyle = P.ink; c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(gx + gw / 2, gy + gh * (1 - clamp(f + sd, 0, 1)));
        c.lineTo(gx + gw / 2, gy + gh * (1 - clamp(f - sd, 0, 1)));
        c.stroke();
      }
      if (phase === "reveal") {                   // the truth
        r = gy + gh * (1 - a.p);
        c.strokeStyle = P.red; c.lineWidth = 2;
        c.beginPath(); c.moveTo(gx - 8, r); c.lineTo(gx + gw + 8, r); c.stroke();
        c.fillStyle = P.red; c.font = A.font(Math.round(11 * fs), true);
        c.fillText(Math.round(a.p * 100) + "%", x + L.w / 2, Math.max(gy + 12, r - 6));
      }

      // counts
      c.fillStyle = P.ink; c.font = A.font(Math.round(13 * fs), true);
      c.fillText(a.n ? a.w + "/" + a.n : "?", x + L.w / 2, y + h - 24 * fs);
      c.fillStyle = P.dim; c.font = A.font(Math.round(10 * fs), false);
      c.fillText(a.n ? Math.round(100 * a.w / a.n) + "% so far" : "untried", x + L.w / 2, y + h - 9 * fs);
    }

    // outcome pops
    for (i = 0; i < floats.length; i++) {
      f = floats[i];
      x = L.x0 + f.arm * (L.w + L.gap) + L.w / 2;
      c.globalAlpha = clamp(1.4 - f.age * 1.6, 0, 1);
      c.fillStyle = f.win ? P.green : P.ink; c.font = A.font(Math.round((f.win ? 20 : 14) * fs), true);
      y = L.top + h * 0.45 - (A.reduced ? 0 : f.age * 46);
      c.lineWidth = 5; c.strokeStyle = "rgba(13,14,22,.9)"; c.lineJoin = "round";
      c.strokeText(f.text, x, y);
      c.fillText(f.text, x, y);
    }
    c.globalAlpha = 1;

    // scoreboard: you and the three algorithms on the same machines
    vals = [mine].concat(bots.map(function (b) { return b.total; }));
    names = ["you"].concat(BOTS.map(function (b) { return L.small ? b.short : b.name; }));
    cols = [P.yellow].concat(BOTS.map(function (b) { return b.color; }));
    maxv = Math.max(1, R.pulls);
    by = H - L.board;
    k = L.small ? 2 : 4;                           // columns
    cw = (W - 2 * L.pad - (k - 1) * 12) / k;
    for (i = 0; i < 4; i++) {
      bx = L.pad + (i % k) * (cw + 12);
      y = by + Math.floor(i / k) * 44 + 4;
      c.textAlign = "left";
      c.fillStyle = cols[i]; c.font = A.font(Math.round(12 * fs), true);
      c.fillText(names[i], bx, y + 12);
      c.textAlign = "right";
      c.fillStyle = P.ink;
      c.fillText(String(vals[i]), bx + cw, y + 12);
      c.fillStyle = "rgba(244,242,238,.08)"; c.fillRect(bx, y + 20, cw, 6);
      c.fillStyle = cols[i]; c.fillRect(bx, y + 20, cw * vals[i] / maxv, 6);
    }

    // round result
    c.textAlign = "center";
    if (phase === "reveal") {
      r = results[results.length - 1];
      bw = Math.min(W - 20, 420 * fs); bx = (W - bw) / 2; y = L.top + h * 0.36;
      rr(c, bx, y, bw, 74 * fs, 10);
      c.fillStyle = "rgba(13,14,22,.9)"; c.fill();
      c.strokeStyle = "rgba(244,242,238,.16)"; c.lineWidth = 1; c.stroke();
      c.fillStyle = r.beaten >= 2 ? P.green : P.ink; c.font = A.font(Math.round(16 * fs), true);
      c.fillText("beat " + r.beaten + " of 3 algorithms   +" + r.pts, W / 2, y + 26 * fs);
      c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
      c.fillText("best machine: " + String.fromCharCode(65 + bestArm) + ", worth " +
        (arms[bestArm].p * R.pulls).toFixed(1) + " wins on average", W / 2, y + 44 * fs);
      c.fillText(pt > 0.9 ? "click or press Space to continue" : " ", W / 2, y + 62 * fs);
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
    c.fillText(String(total + (phase === "play" ? 10 * mine : 0)), W - 16, 42);
    c.textAlign = "center";
    c.fillStyle = P.dim; c.font = A.font(Math.round(11 * fs), false);
    c.fillText(phase === "play" ? "PULLS LEFT" : "TRUE PAYOUT RATES IN RED", W / 2, 20);
    if (phase === "play") {
      c.fillStyle = left <= 5 ? P.red : P.ink; c.font = A.font(Math.round(20 * fs), true);
      c.fillText(String(left), W / 2, 42);
    }
  }

  return {
    title: "Explore / Exploit",
    rules: [
      "Each machine pays out with a hidden probability. You get 25 pulls a round.",
      "Find the best machine without wasting pulls on the bad ones.",
      "Three bandit algorithms play the same machines. Out-earn them.",
    ],
    help: "Click or tap a machine to pull it, or press 1 to 6. The bar is its win rate so far; the whisker shows how unsure that still is. P pauses, M toggles sound.",
    reset: reset,
    update: update,
    draw: draw,
    down: function (p) {
      if (phase === "reveal") { if (pt > 0.9) next(); return; }
      pull(armAt(p));
    },
    move: function (p) { hover = p.type === "mouse" ? armAt(p) : -1; },
    key: function (code, isDown) {
      if (!isDown) return;
      if (phase === "reveal") {
        if (pt > 0.9 && (code === "Space" || code === "Enter")) next();
        return;
      }
      var i = KEYS.indexOf(code);
      if (i >= 0 && i < arms.length) pull(i);
    },
  };
});
