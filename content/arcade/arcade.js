/* Arcade hub + shared runtime for /arcade.html.
 *
 * The page (arcade_page in src/templates.ts) renders one picker card per game
 * and a single stage. Picking a card loads /arcade/<id>.js on demand; that
 * script calls
 *
 *   Arcade.register("<id>", function (A) { return game; });
 *
 * and the runtime mounts the returned game on the shared canvas. `#<id>` in
 * the URL selects a game on load.
 *
 * A game is a plain object:
 *
 *   title    string, shown on the start screen
 *   rules    array of short lines for the start screen
 *   help     one line of controls, shown under the stage
 *   reset()  start a fresh run (also called once at mount, so draw() always
 *            has a state to paint behind the start screen)
 *   update(dt)        advance the simulation; only called while playing
 *   draw(ctx, W, H)   paint a full frame in CSS pixels
 *   down(p) move(p) up(p)   pointer input, p = { x, y, type }
 *   key(code, isDown)       keyboard input (KeyboardEvent.code)
 *   release()               drop any held input (pause, blur)
 *
 * The runtime `A` gives the game: A.W / A.H (canvas size in CSS pixels, it
 * changes on resize), A.pal (palette), A.reduced (prefers-reduced-motion),
 * A.best, A.tone(freq, seconds, opts) for sound, A.font(px, bold), and
 * A.finish({ title, score, rows, note }) to end the run.
 *
 * The runtime owns everything else: a devicePixelRatio-aware canvas, one
 * requestAnimationFrame loop that only runs while a game is being played
 * (it pauses on blur, on a hidden tab and when the canvas scrolls away),
 * start / pause / results screens, best scores and the mute toggle. */
(function () {
  "use strict";

  var root = document.querySelector(".arcade");
  if (!root || !window.requestAnimationFrame) return;

  var stageEl = root.querySelector(".arcade-stage");
  var screenEl = root.querySelector(".arcade-screen");
  var canvas = root.querySelector(".arcade-canvas");
  var overlay = root.querySelector(".arcade-overlay");
  var helpEl = root.querySelector(".arcade-help");
  var titleEl = root.querySelector(".arcade-bar__title");
  var bestEl = root.querySelector(".arcade-bar__best b");
  var pauseBtn = root.querySelector('[data-act="pause"]');
  var restartBtn = root.querySelector('[data-act="restart"]');
  var soundBtn = root.querySelector('[data-act="sound"]');
  var cards = [].slice.call(root.querySelectorAll(".arcade-card"));
  var ctx = canvas.getContext("2d");
  if (!ctx || !cards.length) return;

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };

  // Game screens are dark in both site themes, like the original game.
  var PAL = {
    bg0: "#141722", bg1: "#211c2e",
    ink: "#f4f2ee", dim: "rgba(244,242,238,.62)", faint: "rgba(244,242,238,.14)",
    red: "#ec7a5c", deep: "#ba3925", blue: "#74a8ff", navy: "#2156a5",
    yellow: "#f2d11a", green: "#6cc58f", ochre: "#e0b04f", violet: "#b79cf2",
  };

  var meta = {}, order = [];
  cards.forEach(function (c) {
    var id = c.getAttribute("data-game");
    order.push(id);
    meta[id] = {
      title: c.querySelector(".arcade-card__title").textContent,
      bestKey: c.getAttribute("data-best-key") || "arcade-best-" + id,
      bestEl: c.querySelector(".arcade-card__best"),
    };
  });

  var factories = {}, waiting = {};
  var game = null, gameId = null, result = null;
  var raf = 0, last = 0, overAt = 0, dpr = 1;
  var soundOn = store.get("arcade-sound") === "1";
  var actx = null;

  var A = {
    W: 0, H: 0, ctx: ctx, pal: PAL, state: "loading", best: 0,
    reduced: !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches),
    font: function (px, bold) {
      return (bold ? "700 " : "400 ") + px + "px 'JetBrains Mono', ui-monospace, Menlo, monospace";
    },
    clamp: function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    gauss: function () {
      var u = 1 - Math.random(), v = Math.random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v);
    },
    // Background shared by every game.
    backdrop: function (c, W, H) {
      var g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, PAL.bg0); g.addColorStop(1, PAL.bg1);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    },
    tone: function (freq, dur, o) {
      var ac = audio();
      if (!ac) return;
      o = o || {};
      var t0 = ac.currentTime + (o.delay || 0);
      var osc = ac.createOscillator(), g = ac.createGain();
      osc.type = o.type || "triangle";
      osc.frequency.setValueAtTime(freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(o.vol || 0.06, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(ac.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    },
    finish: function (res) {
      var score = Math.max(0, Math.round(res.score || 0));
      var isBest = score > A.best;
      if (isBest) {
        A.best = score;
        store.set(meta[gameId].bestKey, String(score));
        showBest(gameId);
      }
      result = {
        title: res.title || "Game over", score: score, rows: res.rows || [],
        note: res.note || "", isBest: isBest,
      };
      overAt = performance.now();
      if (game && game.release) game.release();
      setState("over");
    },
  };

  // ---- sound ---------------------------------------------------------------
  function audio() {
    if (!soundOn) return null;
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === "suspended") actx.resume();
    return actx;
  }
  function showSound() {
    soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
    soundBtn.textContent = soundOn ? "Sound on" : "Sound off";
  }

  // ---- best scores ---------------------------------------------------------
  function readBest(id) { return parseInt(store.get(meta[id].bestKey) || "0", 10) || 0; }
  function showBest(id) {
    var b = readBest(id);
    meta[id].bestEl.textContent = b ? "best " + b : "not played yet";
    if (id === gameId) bestEl.textContent = String(b);
  }

  // ---- canvas --------------------------------------------------------------
  function resize() {
    var w = Math.round(screenEl.clientWidth);
    if (!w) return;
    // Landscape on a wide stage; a taller field on a phone, where a 16:9
    // strip would be too small to play on.
    var h = w < 560
      ? Math.min(Math.round(w * 1.3), Math.round(window.innerHeight * 0.72))
      : Math.min(Math.round(w * 0.56), Math.round(window.innerHeight * 0.8));
    h = Math.max(h, 280);
    var d = Math.min(window.devicePixelRatio || 1, 3);
    if (w === A.W && h === A.H && d === dpr) return;
    dpr = d; A.W = w; A.H = h;
    canvas.style.height = h + "px";
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    render();
  }
  function render() {
    if (!game || !A.W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    game.draw(ctx, A.W, A.H);
  }

  // ---- loop ----------------------------------------------------------------
  function frame(now) {
    raf = 0;
    if (A.state !== "play") return;
    var dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    game.update(dt);
    render();
    if (A.state === "play") raf = requestAnimationFrame(frame);
  }
  function run() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // ---- states --------------------------------------------------------------
  function setState(s) {
    A.state = s;
    stageEl.setAttribute("data-state", s);
    pauseBtn.disabled = !(s === "play" || s === "paused");
    pauseBtn.textContent = s === "paused" ? "Resume" : "Pause";
    restartBtn.disabled = !(s === "play" || s === "paused" || s === "over");
    renderOverlay();
    if (s === "play") run();
    else { stop(); render(); }
  }
  function start() {
    if (!game) return;
    if (A.state === "over" && performance.now() - overAt < 500) return;
    result = null;
    game.reset();
    setState("play");
    focusScreen();
    // Bring the whole screen into view before the action starts.
    var r = screenEl.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) screenEl.scrollIntoView({ block: "nearest" });
  }
  function focusScreen() {
    try { canvas.focus({ preventScroll: true }); } catch (e) { canvas.focus(); }
  }
  function pause() {
    if (A.state !== "play") return;
    if (game.release) game.release();
    setState("paused");
  }
  function resume() {
    if (A.state !== "paused") return;
    setState("play");
    focusScreen();
  }

  function node(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label, fn, primary) {
    var b = node("button", primary ? "arcade-btn arcade-btn--primary" : "arcade-btn", label);
    b.type = "button";
    b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    return b;
  }
  function renderOverlay() {
    var s = A.state;
    overlay.textContent = "";
    overlay.hidden = s === "play";
    if (s === "play") return;
    var box = node("div", "arcade-overlay__box");
    if (s === "loading") {
      box.appendChild(node("p", "arcade-overlay__note", "Loading…"));
    } else if (s === "error") {
      box.appendChild(node("p", "arcade-overlay__note", "This game failed to load. Check your connection and pick it again."));
    } else if (s === "ready") {
      box.appendChild(node("h2", null, game.title));
      (game.rules || []).forEach(function (line) { box.appendChild(node("p", null, line)); });
      var row = node("div", "arcade-overlay__actions");
      row.appendChild(button("Play", start, true));
      box.appendChild(row);
      box.appendChild(node("p", "arcade-overlay__note", "or press Space"));
    } else if (s === "paused") {
      box.appendChild(node("h2", null, "Paused"));
      var prow = node("div", "arcade-overlay__actions");
      prow.appendChild(button("Resume", resume, true));
      prow.appendChild(button("Restart", start, false));
      box.appendChild(prow);
      box.appendChild(node("p", "arcade-overlay__note", "P or Esc resumes"));
    } else if (s === "over" && result) {
      box.appendChild(node("h2", null, result.title));
      var sc = node("p", "arcade-overlay__score", String(result.score));
      box.appendChild(sc);
      box.appendChild(node("p", "arcade-overlay__best" + (result.isBest ? " is-new" : ""),
        result.isBest ? "New best!" : "best " + A.best));
      if (result.rows.length) {
        var dl = node("dl", "arcade-results");
        result.rows.forEach(function (r) {
          dl.appendChild(node("dt", null, r[0]));
          dl.appendChild(node("dd", null, String(r[1])));
        });
        box.appendChild(dl);
      }
      if (result.note) box.appendChild(node("p", "arcade-overlay__note", result.note));
      var orow = node("div", "arcade-overlay__actions");
      orow.appendChild(button("Play again", start, true));
      box.appendChild(orow);
    }
    overlay.appendChild(box);
  }
  // A click anywhere on the start or pause screen is as good as the button.
  overlay.addEventListener("click", function () {
    if (A.state === "ready") start();
    else if (A.state === "paused") resume();
  });

  // ---- picking a game ------------------------------------------------------
  function select(id, fromUser) {
    if (!meta[id]) id = order[0];
    if (id === gameId) return;
    stop();
    if (game && game.release) game.release();
    game = null; result = null; gameId = id;
    cards.forEach(function (c) {
      c.setAttribute("aria-pressed", c.getAttribute("data-game") === id ? "true" : "false");
    });
    titleEl.textContent = meta[id].title;
    helpEl.textContent = "";
    A.best = readBest(id);
    showBest(id);
    if (fromUser && window.history && history.replaceState) {
      history.replaceState(null, "", "#" + id);
    }
    setState("loading");
    load(id, function (ok) {
      if (gameId !== id) return;      // another card was picked meanwhile
      if (!ok) { setState("error"); return; }
      game = factories[id](A);
      helpEl.textContent = game.help || "";
      game.reset();
      setState("ready");
    });
  }
  function load(id, cb) {
    if (factories[id]) { cb(true); return; }
    if (waiting[id]) { waiting[id].push(cb); return; }
    waiting[id] = [cb];
    var s = document.createElement("script");
    s.src = "/arcade/" + id + ".js";
    s.onerror = function () {
      var list = waiting[id] || [];
      waiting[id] = null;
      list.forEach(function (f) { f(false); });
    };
    document.head.appendChild(s);
  }
  window.Arcade = {
    register: function (id, factory) {
      factories[id] = factory;
      var list = waiting[id] || [];
      waiting[id] = null;
      list.forEach(function (f) { f(true); });
    },
  };

  cards.forEach(function (c) {
    c.addEventListener("click", function () {
      select(c.getAttribute("data-game"), true);
      // On a phone the picker can push the stage below the fold.
      var r = stageEl.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight * 0.55) {
        stageEl.scrollIntoView({ behavior: A.reduced ? "auto" : "smooth", block: "start" });
      }
    });
  });
  window.addEventListener("hashchange", function () { select(location.hash.slice(1), false); });

  // ---- toolbar -------------------------------------------------------------
  pauseBtn.addEventListener("click", function () {
    if (A.state === "play") pause(); else resume();
  });
  restartBtn.addEventListener("click", function () {
    overAt = 0;
    start();
  });
  soundBtn.addEventListener("click", function () {
    soundOn = !soundOn;
    store.set("arcade-sound", soundOn ? "1" : "0");
    showSound();
    if (soundOn) A.tone(660, 0.12);
  });
  showSound();

  // ---- input ---------------------------------------------------------------
  function point(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * A.W / (r.width || 1),
      y: (e.clientY - r.top) * A.H / (r.height || 1),
      type: e.pointerType,
    };
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (A.state !== "play") return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* stale pointer */ }
    audio();
    if (game.down) game.down(point(e));
  });
  canvas.addEventListener("pointermove", function (e) {
    if (A.state === "play" && game.move) game.move(point(e));
  });
  function pointerUp(e) {
    if (A.state === "play" && game.up) game.up(point(e));
  }
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  function interactive(t) {
    return !!t && t !== canvas && /^(BUTTON|A|INPUT|TEXTAREA|SELECT|SUMMARY)$/.test(t.tagName || "");
  }
  function onScreen() {
    var r = stageEl.getBoundingClientRect();
    return r.bottom > 80 && r.top < window.innerHeight - 80;
  }
  var SCROLL_KEYS = { Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };
  window.addEventListener("keydown", function (e) {
    if (!game || e.ctrlKey || e.metaKey || e.altKey || interactive(e.target)) return;
    var code = e.code || (e.key === " " ? "Space" : e.key);
    if (A.state === "play") {
      if (code === "KeyP" || code === "Escape") { e.preventDefault(); pause(); return; }
      if (code === "KeyM") { soundBtn.click(); return; }
      if (SCROLL_KEYS[code]) e.preventDefault();
      if (!e.repeat) { audio(); if (game.key) game.key(code, true); }
      return;
    }
    if (!onScreen()) return;
    if (code === "Space" || code === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      if (A.state === "paused") resume(); else start();
    } else if (A.state === "paused" && (code === "KeyP" || code === "Escape")) {
      e.preventDefault(); resume();
    } else if (code === "KeyR" && (A.state === "paused" || A.state === "over")) {
      overAt = 0; start();
    } else if (code === "KeyM") {
      soundBtn.click();
    }
  });
  window.addEventListener("keyup", function (e) {
    var code = e.code || (e.key === " " ? "Space" : e.key);
    if (A.state === "play" && game && game.key) game.key(code, false);
  });

  // ---- pausing when nobody is looking --------------------------------------
  window.addEventListener("blur", pause);
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      if (!entries[entries.length - 1].isIntersecting) pause();
    }, { threshold: 0.15 }).observe(canvas);
  }

  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(screenEl);
  window.addEventListener("resize", resize);
  if (document.fonts && document.fonts.load) {
    // Canvas text does not wait for web fonts; repaint once they are in.
    Promise.all([
      document.fonts.load("700 16px 'JetBrains Mono'"),
      document.fonts.load("400 16px 'JetBrains Mono'"),
    ]).then(render, function () {});
  }

  order.forEach(showBest);
  resize();
  select(location.hash.slice(1) || order[0], false);
})();
