// Concept map for /map.html, drawn from /map.json (built by compute_map in
// src/main.ts). The page is only this graph.
//
// Layout: prerequisites flow in one direction (left to right; top to bottom on
// a portrait screen), so every arrow points the same way and a chain of posts
// reads as a path. A small force simulation does the rest: each "read A before
// B" edge wants B one step downstream of A, posts repel, footprints (node plus
// label) never overlap, and posts of a theme drift together. It runs to rest
// before the first paint and is deterministic, so the map looks the same on
// every visit.
//
// Drawing: the layout lives in world space; every frame maps it to the screen,
// so nodes and labels keep a readable pixel size at any zoom. Labels are placed
// greedily (focused and well-connected posts first) and skipped where they
// would collide, which keeps a phone screen legible: zooming in reveals the
// rest. Behind the SVG a low-resolution canvas shades each theme's territory
// (a thresholded density field, one bump per post).
//
// Colours come from CSS (`--map-<theme>` and the classes in main.css), so the
// graph follows the dark-mode toggle.
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LABEL_FONT = 12, LABEL_LINE = 14, LABEL_CHARS = 20;
  var TICKS = 900;                 // layout steps before the first paint
  var ALPHA_REST = 0.12;           // the simulation settles (and is dragged) at this strength
  var CELL = 3;                    // CSS px per cell of the theme tint
  var TINT_R = 96;                 // world radius of one post's patch of tint
  var MIN_HEIGHT = 420;
  var ZOOM_MIN = 0.25, ZOOM_MAX = 5;

  var page = document.querySelector(".map-page");
  var stage = page && page.querySelector(".map-stage");
  var svg = stage && stage.querySelector(".map-svg");
  if (!svg || !window.fetch) return;

  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var reduceMotion = mq("(prefers-reduced-motion: reduce)");
  var coarse = mq("(pointer: coarse)");

  fetch("/map.json").then(function (r) { return r.json(); }).then(init);

  function el(name, attrs, parent) {
    var e = document.createElementNS(SVG_NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function h(tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function f1(v) { return Math.round(v * 10) / 10; }
  // Deterministic jitter in [0, 1) so the layout never depends on Math.random.
  function hash01(i) {
    var s = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    return s - Math.floor(s);
  }

  // "Title: subtitle (aside)" -> "Title", wrapped to at most two short lines.
  function labelLines(title) {
    var t = title.split(/[:(?]| - | — /)[0].trim() || title;
    var words = t.split(/\s+/), lines = [""];
    for (var i = 0; i < words.length; i++) {
      var cur = lines[lines.length - 1];
      var next = cur ? cur + " " + words[i] : words[i];
      if (next.length <= LABEL_CHARS || !cur) {
        lines[lines.length - 1] = next;
      } else if (lines.length < 2) {
        lines.push(words[i]);
      } else {
        lines[1] = lines[1] + " …";
        break;
      }
    }
    return lines.map(function (l) {
      return l.length > LABEL_CHARS + 2 ? l.slice(0, LABEL_CHARS) + "…" : l;
    });
  }

  function parseColour(str) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((str || "").trim());
    if (!m) return [128, 128, 128];
    var hex = m[1];
    if (hex.length === 3) hex = hex.replace(/./g, "$&$&");
    return [0, 2, 4].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); });
  }

  function niceDate(iso) {
    var d = new Date(iso + "T00:00:00Z");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    });
  }

  function init(data) {
    var themesBox = page.querySelector(".map-themes");
    var search = page.querySelector(".map-search");
    var panel = stage.querySelector(".map-panel");
    var tip = stage.querySelector(".map-tip");
    var hint = stage.querySelector(".map-hint");
    var legendBox = stage.querySelector(".map-legend");
    var zoomBox = stage.querySelector(".map-zoom");
    var tint = stage.querySelector(".map-tint");
    var tctx = tint.getContext("2d");
    themesBox.hidden = false;
    stage.hidden = false;

    var themeKeys = [], themeTitle = {};
    data.themes.forEach(function (t) { themeKeys.push(t.key); themeTitle[t.key] = t.title; });

    // ---- model ----------------------------------------------------------
    var measurer = document.createElement("canvas").getContext("2d");
    function textWidth(s, px) {
      measurer.font = px + "px 'Open Sans', sans-serif";
      return measurer.measureText(s).width;
    }

    var byId = {};
    var nodes = data.nodes.map(function (n, i) {
      var node = {
        data: n, index: i,
        p: 0, q: 0, vp: 0, vq: 0,   // position along / across the flow
        x: 0, y: 0,                 // the same position in world space
        held: false,                // dragged or dropped by the reader
        r: 5 + 2.6 * Math.sqrt(n.readingTime),
        lines: labelLines(n.title),
        hay: (n.title + " " + n.tags.join(" ") + " " + (themeTitle[n.theme] || "")).toLowerCase(),
        parents: [], children: [], series: [], tagged: [],
        degree: 0, layer: null, depth: 0, topo: 0,
        lit: true, hot: false, role: "",
      };
      byId[n.id] = node;
      return node;
    });
    function measureLabels() {
      nodes.forEach(function (nd) {
        nd.labelW = Math.max.apply(null, nd.lines.map(function (l) {
          return textWidth(l, LABEL_FONT);
        })) + 6;
        nd.labelH = nd.lines.length * LABEL_LINE;
      });
    }
    measureLabels();

    var edges = [];
    data.edges.forEach(function (e) {
      var s = byId[e.source], t = byId[e.target];
      if (!s || !t) return;
      var edge = { type: e.type, s: s, t: t, hot: false, lit: true };
      edges.push(edge);
      if (e.type === "prereq") {
        s.children.push(t); t.parents.push(s);
      } else if (e.type === "series") {
        s.series.push(t); t.series.push(s);
      } else {
        s.tagged.push(t); t.tagged.push(s);
      }
      if (e.type !== "tag") { s.degree++; t.degree++; }
    });

    // Topological order and depth (the longest chain of prerequisites above a
    // post). src/prereqs.ts guarantees the edges are acyclic.
    (function () {
      var left = {}, queue = [], order = 0;
      nodes.forEach(function (nd) {
        left[nd.data.id] = nd.parents.length;
        if (!nd.parents.length) queue.push(nd);
      });
      while (queue.length) {
        var nd = queue.shift();
        nd.topo = order++;
        nd.parents.forEach(function (p) { nd.depth = Math.max(nd.depth, p.depth + 1); });
        nd.children.forEach(function (c) {
          if (--left[c.data.id] === 0) queue.push(c);
        });
      }
      nodes.forEach(function (nd) {
        if (nd.parents.length) {
          nd.layer = nd.depth;
        } else if (nd.children.length) {
          // A starting point sits one step before the first post it feeds,
          // rather than far away in column zero.
          nd.layer = Math.min.apply(null, nd.children.map(function (c) { return c.depth; })) - 1;
        }
      });
    })();

    function closure(node, key) {
      var seen = {}, out = [];
      (function walk(n) {
        n[key].forEach(function (m) {
          if (seen[m.data.id]) return;
          seen[m.data.id] = true;
          out.push(m);
          walk(m);
        });
      })(node);
      return out;
    }
    function byTopo(a, b) { return a.topo - b.topo; }

    // Order the themes across the flow so that themes with prerequisites
    // between them end up next to each other.
    function themeOrder() {
      if (themeKeys.length > 6) return themeKeys.slice();
      var weight = [];
      edges.forEach(function (e) {
        if (e.type !== "tag" && e.s.data.theme !== e.t.data.theme) {
          weight.push([e.s.data.theme, e.t.data.theme]);
        }
      });
      var best = themeKeys.slice(), bestCost = Infinity;
      (function permute(done, rest) {
        if (!rest.length) {
          var cost = 0;
          weight.forEach(function (w) {
            cost += Math.abs(done.indexOf(w[0]) - done.indexOf(w[1]));
          });
          if (cost < bestCost) { bestCost = cost; best = done; }
          return;
        }
        rest.forEach(function (k, i) {
          permute(done.concat(k), rest.slice(0, i).concat(rest.slice(i + 1)));
        });
      })([], themeKeys);
      return best;
    }

    // ---- layout ---------------------------------------------------------
    var flow = "right";             // or "down" on a portrait stage
    var STEP = 190;                 // distance between a post and the next one downstream
    var QMAX = 320;                 // half the room across the flow; both follow the stage's shape
    var posVersion = 0;

    function step(alpha) {
      var n = nodes.length, i, j, a, b, dp, dq, d2, d, f, fp, fq, c;
      var minGap = STEP * 0.5;
      var cen = {};
      for (i = 0; i < n; i++) {
        a = nodes[i];
        c = cen[a.data.theme] || (cen[a.data.theme] = { p: 0, q: 0, n: 0 });
        c.p += a.p; c.q += a.q + a.oq; c.n++;
      }
      for (i = 0; i < n; i++) {
        a = nodes[i];
        for (j = i + 1; j < n; j++) {
          b = nodes[j];
          dp = b.p - a.p; dq = (b.q + b.oq) - (a.q + a.oq);
          d2 = Math.max(dp * dp + dq * dq, 25);
          d = Math.sqrt(d2);
          f = 2600 / d2 * alpha;                      // charge
          fp = dp / d * f; fq = dq / d * f;
          // Footprints (node + label) must not overlap: separate along the
          // shallower axis. Not scaled by alpha, so it holds at rest.
          var op = (a.sp + b.sp) / 2 - Math.abs(dp);
          var oq = (a.sq + b.sq) / 2 - Math.abs(dq);
          if (op > 0 && oq > 0) {
            if (oq < op) fq += (dq < 0 ? -1 : 1) * oq * 0.22;
            else fp += (dp < 0 ? -1 : 1) * op * 0.22;
          }
          a.vp -= fp; a.vq -= fq; b.vp += fp; b.vq += fq;
        }
      }
      for (i = 0; i < edges.length; i++) {
        var e = edges[i];
        a = e.s; b = e.t;
        dp = b.p - a.p; dq = b.q - a.q;
        if (e.type === "prereq") {
          fp = (STEP - dp) * 0.085 * alpha;           // one step downstream…
          fq = -dq * 0.04 * alpha;                    // …and roughly level
          if (dp < minGap) fp += (minGap - dp) * 0.2; // arrows keep pointing forward
          a.vp -= fp; b.vp += fp; a.vq -= fq; b.vq += fq;
        } else {
          var loose = a.layer === null || b.layer === null;
          var len = e.type === "series" ? 80 : 210;
          var k = e.type === "series" ? 0.04 : loose ? 0.012 : 0.0025;
          d = Math.max(Math.sqrt(dp * dp + dq * dq), 1);
          f = (d - len) / d * k * alpha;
          a.vp += dp * f; a.vq += dq * f; b.vp -= dp * f; b.vq -= dq * f;
        }
      }
      for (i = 0; i < n; i++) {
        a = nodes[i];
        c = cen[a.data.theme];
        // Themes hold together across the flow; posts with no prerequisite
        // edges at all are free along it too, and settle near their theme.
        a.vp += (c.p / c.n - a.p) * (a.layer === null ? 0.012 : 0.0015) * alpha;
        a.vq += (c.q / c.n - a.q - a.oq) * 0.012 * alpha;
        a.vp -= a.p * 0.002 * alpha;
        a.vq -= a.q * 0.004 * alpha;
        // Soft walls across the flow: the map spreads along it instead, so
        // it ends up shaped like the stage it is drawn in.
        var over = Math.abs(a.q + a.oq) + a.sq / 2 - QMAX;
        if (over > 0) a.vq -= (a.q + a.oq < 0 ? -1 : 1) * over * 0.3;
        if (a.held) { a.vp = a.vq = 0; continue; }
        a.vp *= 0.55; a.vq *= 0.55;
        a.p += a.vp; a.q += a.vq;
      }
    }

    function sync() {
      var horiz = flow === "right";
      nodes.forEach(function (nd) {
        nd.x = horiz ? nd.p : nd.q;
        nd.y = horiz ? nd.q : nd.p;
      });
      posVersion++;
    }

    function layout() {
      var horiz = flow === "right";
      var order = themeOrder(), pos = {};
      order.forEach(function (k, i) { pos[k] = i; });
      var maxLayer = 0, area = 0, i;
      nodes.forEach(function (nd) { if (nd.layer !== null) maxLayer = Math.max(maxLayer, nd.layer); });

      nodes.forEach(function (nd) {
        // Footprint along (sp) and across (sq) the flow. Labels sit under a
        // node in a left-to-right flow and beside it in a top-down one; either
        // way that is an offset across the flow (oq).
        var w = horiz ? Math.max(2 * nd.r, nd.labelW) + 18 : 2 * nd.r + nd.labelW + 24;
        var hgt = horiz ? 2 * nd.r + nd.labelH + 18 : Math.max(2 * nd.r, nd.labelH) + 16;
        nd.sp = horiz ? w : hgt;
        nd.sq = horiz ? hgt : w;
        nd.oq = horiz ? (nd.labelH + 4) / 2 : (nd.labelW + 6) / 2;
        nd.held = false;
        nd.vp = nd.vq = 0;
        area += w * hgt;
      });

      // Shape the world like the stage so the map fills it: footprints cover
      // a bit over a third of a world with the stage's aspect ratio.
      var aspect = clamp((width - 60) / Math.max(height - 86, 120), 0.45, 2.6);
      var mean = Math.sqrt(area / nodes.length);          // a typical footprint, side to side
      area *= 2.45;
      var worldW = Math.sqrt(area * aspect), worldH = Math.sqrt(area / aspect);
      var along = (horiz ? worldW : worldH) - mean * (horiz ? 1.5 : 0.7);
      STEP = clamp(along / Math.max(maxLayer, 1), horiz ? 170 : 100, horiz ? 320 : 180);
      QMAX = (horiz ? worldH : worldW) * 0.46;

      // First guess, one column per layer. A post outside the prerequisite
      // graph borrows the column of the posts it shares tags with.
      var cols = [];
      for (i = 0; i <= maxLayer; i++) cols.push([]);
      nodes.forEach(function (nd) {
        var col = nd.layer;
        nd.near = [];
        if (col === null) {
          nd.near = nd.tagged.filter(function (m) { return m.layer !== null; });
          col = nd.near.length
            ? Math.round(nd.near.reduce(function (sum, m) { return sum + m.layer; }, 0) / nd.near.length)
            : nd.index % (maxLayer + 1);
        }
        nd.col = clamp(col, 0, maxLayer);
        cols[nd.col].push(nd);
        nd.q = pos[nd.data.theme] * 1000 + nd.index;  // by theme, then by date
      });
      // Order each column to keep links short and uncrossed: a few sweeps of
      // "sit at the mean of your neighbours in the next column", as in a
      // layered graph drawing.
      function spread(col) {
        col.sort(function (a, b) { return a.q - b.q; });
        var total = 0;
        col.forEach(function (nd) { total += nd.sq; });
        var at = -total / 2;
        col.forEach(function (nd) { nd.q = at + nd.sq / 2 - nd.oq; at += nd.sq; });
      }
      function pull(nd, list) {
        if (!list.length) return;
        var sum = 0;
        list.forEach(function (m) { sum += m.q; });
        nd.q = sum / list.length;
      }
      cols.forEach(spread);
      for (var pass = 0; pass < 4; pass++) {
        for (i = 1; i <= maxLayer; i++) {
          cols[i].forEach(function (nd) { pull(nd, nd.layer === null ? nd.near : nd.parents); });
          spread(cols[i]);
        }
        for (i = maxLayer - 1; i >= 0; i--) {
          cols[i].forEach(function (nd) { pull(nd, nd.layer === null ? nd.near : nd.children); });
          spread(cols[i]);
        }
      }
      nodes.forEach(function (nd) {
        nd.p = nd.col * STEP + (nd.layer === null ? (hash01(nd.index) - 0.5) * 40 : 0);
      });

      var alpha = 1;
      for (var t = 0; t < TICKS; t++) {
        step(alpha);
        alpha = Math.max(ALPHA_REST, alpha * 0.993);
      }
      // Centre on the origin and remember this arrangement for "reset".
      var p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      nodes.forEach(function (nd) {
        p0 = Math.min(p0, nd.p); p1 = Math.max(p1, nd.p);
        q0 = Math.min(q0, nd.q); q1 = Math.max(q1, nd.q);
      });
      nodes.forEach(function (nd) {
        nd.p -= (p0 + p1) / 2; nd.q -= (q0 + q1) / 2;
        nd.p0 = nd.p; nd.q0 = nd.q;
      });
      sync();
    }

    // ---- state ----------------------------------------------------------
    var view = { k: 1, x: 0, y: 0 };
    var width = 0, height = 0;
    var hover = null, keyNode = null, selected = null, focusNode = null;
    var themeFocus = null, query = [], showTags = false, anyDim = false;

    function sx(x) { return x * view.k + view.x; }
    function sy(y) { return y * view.k + view.y; }
    function radius(nd) { return nd.r * clamp(Math.sqrt(view.k), 0.7, 1.4); }

    function matches(nd) {
      for (var i = 0; i < query.length; i++) {
        var t = query[i];
        if (t.charAt(0) === "#") {
          var tag = t.slice(1);
          if (!nd.data.tags.some(function (x) { return x.indexOf(tag) === 0; })) return false;
        } else if (nd.hay.indexOf(t) === -1) {
          return false;
        }
      }
      return true;
    }
    function passes(nd) {
      return (!themeFocus || nd.data.theme === themeFocus) && matches(nd);
    }

    // Focusing a post lights its whole reading path: everything it builds on,
    // everything that builds on it, and its series (and tag) neighbours.
    function computeLit() {
      var f = hover || keyNode || selected;
      focusNode = f;
      nodes.forEach(function (nd) { nd.role = ""; });
      if (f) {
        closure(f, "parents").forEach(function (m) { m.role = "up"; });
        closure(f, "children").forEach(function (m) { m.role = "down"; });
        f.series.forEach(function (m) { if (!m.role) m.role = "side"; });
        if (showTags) f.tagged.forEach(function (m) { if (!m.role) m.role = "side"; });
        f.role = "self";
      }
      anyDim = false;
      nodes.forEach(function (nd) {
        nd.hot = !!nd.role;
        nd.lit = f ? nd.hot : passes(nd);
        if (!nd.lit) anyDim = true;
      });
      var up = function (nd) { return nd.role === "up" || nd.role === "self"; };
      var down = function (nd) { return nd.role === "down" || nd.role === "self"; };
      edges.forEach(function (e) {
        if (!f) {
          e.hot = false;
        } else if (e.type === "prereq") {
          e.hot = (up(e.s) && up(e.t)) || (down(e.s) && down(e.t));
        } else {
          e.hot = e.s === f || e.t === f;
        }
        e.lit = f ? e.hot : e.s.lit && e.t.lit;
      });
    }

    // ---- scene ----------------------------------------------------------
    var gLinks = el("g", { class: "map-links" }, svg);
    var gCaptions = el("g", { class: "map-captions" }, svg);
    var gNodes = el("g", { class: "map-nodes" }, svg);
    var captions = [];

    function buildScene() {
      edges.forEach(function (e) {
        e.g = el("g", {
          class: "map-link map-link--" + e.type + " map-from--" + e.s.data.theme,
        }, gLinks);
        e.path = el("path", { class: "map-link__line" }, e.g);
        if (e.type === "prereq") e.head = el("path", { class: "map-link__head" }, e.g);
      });
      themeKeys.forEach(function (key) {
        var text = (themeTitle[key] || key).toUpperCase();
        var t = el("text", { class: "map-caption map-caption--" + key }, gCaptions);
        t.textContent = text;
        captions.push({ key: key, el: t, w: textWidth(text, 10.5) + text.length * 1.5 + 8, h: 14 });
      });
      // DOM order is reading order, so Tab walks the map along the flow.
      nodes.slice().sort(function (a, b) { return a.p - b.p || a.q - b.q; })
        .forEach(function (nd, i) {
          var d = nd.data;
          nd.g = el("a", {
            class: "map-node map-node--" + d.theme,
            href: d.url,
            "aria-label": d.title + ". " + themeTitle[d.theme] + ", " + d.readingTime +
              " minute read.",
          }, gNodes);
          nd.g.style.setProperty("--i", i);
          nd.g.__node = nd;
          nd.ring = el("circle", { class: "map-node__ring" }, nd.g);
          nd.dot = el("circle", { class: "map-node__dot" }, nd.g);
          nd.label = el("text", { class: "map-label", "font-size": LABEL_FONT }, nd.g);
          nd.lines.forEach(function (line, k) {
            var span = el("tspan", { class: "map-label__line", x: 0, dy: k ? LABEL_LINE : 0 }, nd.label);
            span.textContent = line;
          });
        });
    }

    // ---- theme tint -----------------------------------------------------
    var tcols = 0, trows = 0, timg = null, field = null, tintSig = "";
    var themeRGB = {}, dark = false, colourVersion = 0;
    function readColours() {
      var cs = getComputedStyle(document.documentElement);
      themeKeys.forEach(function (k) {
        themeRGB[k] = parseColour(cs.getPropertyValue("--map-" + k));
      });
      dark = document.documentElement.getAttribute("data-theme") === "dark";
      colourVersion++;
    }

    function drawTint() {
      if (!tcols) return;
      var sig = [view.k, view.x, view.y, themeFocus, posVersion, colourVersion, tcols, trows].join("|");
      if (sig === tintSig) return;
      tintSig = sig;
      var px = timg.data, T0 = 0.1, T1 = 0.36, i;
      var strength = dark ? 1.35 : 1;
      for (i = 0; i < px.length; i++) px[i] = 0;
      var R = TINT_R * view.k / CELL, inv = 1 / (R * R);
      themeKeys.forEach(function (key) {
        var any = false;
        for (i = 0; i < field.length; i++) field[i] = 0;
        nodes.forEach(function (nd) {
          if (nd.data.theme !== key) return;
          var cx = sx(nd.x) / CELL, cy = sy(nd.y) / CELL;
          var x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(tcols - 1, Math.ceil(cx + R));
          var y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(trows - 1, Math.ceil(cy + R));
          for (var y = y0; y <= y1; y++) {
            var dy = y + 0.5 - cy, row = y * tcols;
            for (var x = x0; x <= x1; x++) {
              var dx = x + 0.5 - cx, q = (dx * dx + dy * dy) * inv;
              if (q < 1) { field[row + x] += (1 - q) * (1 - q); any = true; }
            }
          }
        });
        if (!any) return;
        var rgb = themeRGB[key];
        var gain = strength * (themeFocus && themeFocus !== key ? 0.3 : 1);
        for (i = 0; i < field.length; i++) {
          var f = field[i];
          if (f <= T0) continue;
          var s = f >= T1 ? 1 : (f - T0) / (T1 - T0);
          s = s * s * (3 - 2 * s);
          // A soft fill, a little deeper where posts are dense, with a faint
          // rim so each territory has a shoreline.
          var a = gain * (0.085 * s + 0.05 * Math.min(1, Math.max(0, (f - T1) / 1.6)) +
            0.07 * 4 * s * (1 - s));
          var o = i * 4, a0 = px[o + 3] / 255;
          if (a0 === 0) {
            px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = a * 255;
          } else {
            var ao = a + a0 * (1 - a), w0 = a0 * (1 - a);
            px[o] = (rgb[0] * a + px[o] * w0) / ao;
            px[o + 1] = (rgb[1] * a + px[o + 1] * w0) / ao;
            px[o + 2] = (rgb[2] * a + px[o + 2] * w0) / ao;
            px[o + 3] = ao * 255;
          }
        }
      });
      tctx.putImageData(timg, 0, 0);
    }

    // ---- drawing --------------------------------------------------------
    function draw() {
      computeLit();
      drawTint();

      // The dot grid on the stage pans and zooms with the map.
      var grid = 26 * view.k;
      while (grid < 18) grid *= 2;
      while (grid > 36) grid /= 2;
      stage.style.backgroundSize = f1(grid) + "px " + f1(grid) + "px";
      stage.style.backgroundPosition = f1(view.x) + "px " + f1(view.y) + "px";

      var horiz = flow === "right";
      edges.forEach(function (e) {
        var show = e.type !== "tag" || showTags;
        e.g.style.display = show ? "" : "none";
        if (!show) return;
        var x1 = sx(e.s.x), y1 = sy(e.s.y), x2 = sx(e.t.x), y2 = sy(e.t.y);
        var r1 = radius(e.s), r2 = radius(e.t), d, c;
        if (e.type === "prereq" && horiz) {
          // Leave from the right of the source, arrive level at the left of
          // the target: an S-curve, so fans and merges stay readable.
          var ax = x1 + r1 + 1, tx = x2 - r2 - 2, bx = tx - 5.5;
          c = Math.max(Math.abs(bx - ax) * 0.5, 20);
          d = "M" + f1(ax) + "," + f1(y1) + "C" + f1(ax + c) + "," + f1(y1) + " " +
            f1(bx - c) + "," + f1(y2) + " " + f1(bx) + "," + f1(y2);
          e.head.setAttribute("d", "M" + f1(tx) + "," + f1(y2) + "l-6.5,-3.3v6.6z");
        } else if (e.type === "prereq") {
          var ay = y1 + r1 + 1, ty = y2 - r2 - 2, by = ty - 5.5;
          c = Math.max(Math.abs(by - ay) * 0.5, 20);
          d = "M" + f1(x1) + "," + f1(ay) + "C" + f1(x1) + "," + f1(ay + c) + " " +
            f1(x2) + "," + f1(by - c) + " " + f1(x2) + "," + f1(by);
          e.head.setAttribute("d", "M" + f1(x2) + "," + f1(ty) + "l-3.3,-6.5h6.6z");
        } else {
          // Undirected: rim to rim, tag links with a slight bow.
          var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
          var ux = dx / len, uy = dy / len, bow = e.type === "tag" ? 0.1 : 0;
          var px0 = x1 + ux * (r1 + 2), py0 = y1 + uy * (r1 + 2);
          var px1 = x2 - ux * (r2 + 2), py1 = y2 - uy * (r2 + 2);
          d = "M" + f1(px0) + "," + f1(py0) + "Q" + f1((px0 + px1) / 2 - uy * len * bow) + "," +
            f1((py0 + py1) / 2 + ux * len * bow) + " " + f1(px1) + "," + f1(py1);
        }
        e.path.setAttribute("d", d);
        e.g.classList.toggle("is-hot", e.hot);
        e.g.classList.toggle("is-dim", !e.lit);
      });

      nodes.forEach(function (nd) {
        var r = radius(nd);
        nd.g.setAttribute("transform", "translate(" + f1(sx(nd.x)) + "," + f1(sy(nd.y)) + ")");
        nd.dot.setAttribute("r", f1(r));
        nd.ring.setAttribute("r", f1(r + 5));
        nd.g.classList.toggle("is-dim", !nd.lit);
        nd.g.classList.toggle("is-hot", nd.hot);
        nd.g.classList.toggle("is-focus", nd === focusNode);
        nd.g.classList.toggle("is-selected", nd === selected);
      });

      placeLabels();
      placeTip();
    }

    // Greedy label placement: the focused post first, then its path, then by
    // how connected a post is. Each label tries the slots around its node and
    // is dropped if every one collides; theme captions take what room is left.
    // The controls drawn over the stage: labels keep out from under them.
    var overlays = null;
    function overlayBoxes() {
      if (overlays) return overlays;
      var o = stage.getBoundingClientRect();
      overlays = [search, legendBox, zoomBox, hint, panel].filter(function (n) {
        return n && !n.hidden && !n.classList.contains("is-gone");
      }).map(function (n) {
        var r = n.getBoundingClientRect();
        return { x: r.left - o.left - 4, y: r.top - o.top - 4, w: r.width + 8, h: r.height + 8 };
      });
      return overlays;
    }

    function placeLabels() {
      var horiz = flow === "right";
      var boxes = overlayBoxes().slice();
      var circles = nodes.map(function (nd) {
        return { nd: nd, x: sx(nd.x), y: sy(nd.y), r: radius(nd) + 1 };
      });
      function free(b, self) {
        if (b.x < 2 || b.y < 2 || b.x + b.w > width - 2 || b.y + b.h > height - 2) return false;
        for (var i = 0; i < boxes.length; i++) if (overlaps(b, boxes[i])) return false;
        for (i = 0; i < circles.length; i++) {
          // Faded posts are scenery: a label may run across them.
          if (circles[i].nd !== self && (!anyDim || circles[i].nd.lit) && hitsCircle(b, circles[i])) return false;
        }
        return true;
      }
      var order = nodes.slice().sort(function (a, b) {
        return (b === focusNode) - (a === focusNode) || b.hot - a.hot || b.lit - a.lit ||
          b.degree - a.degree || b.data.readingTime - a.data.readingTime;
      });
      order.forEach(function (nd) {
        nd.label.style.display = "none";
        if (anyDim && !nd.lit) return;
        var cx = sx(nd.x), cy = sy(nd.y), r = radius(nd);
        if (cx < -40 || cy < -40 || cx > width + 40 || cy > height + 40) return;
        var w = nd.labelW, hgt = nd.labelH;
        var g = r * 0.7 + 2; // diagonal offset clearing the circle
        var below = { x: cx - w / 2, y: cy + r + 3 }, above = { x: cx - w / 2, y: cy - r - 3 - hgt };
        var right = { x: cx + r + 5, y: cy - hgt / 2 }, left = { x: cx - r - 5 - w, y: cy - hgt / 2 };
        var slots = (horiz ? [below, above, right, left] : [right, left, below, above]).concat([
          { x: cx + g, y: cy + g }, { x: cx - g - w, y: cy + g },
          { x: cx + g, y: cy - g - hgt }, { x: cx - g - w, y: cy - g - hgt },
        ]);
        for (var i = 0; i < slots.length; i++) {
          var b = { x: slots[i].x, y: slots[i].y, w: w, h: hgt };
          if (!free(b, nd)) continue;
          boxes.push(b);
          nd.label.style.display = "";
          nd.label.setAttribute("transform", "translate(" + f1(b.x + w / 2 - cx) + "," +
            f1(b.y + LABEL_FONT - 1 - cy) + ")");
          return;
        }
      });

      captions.forEach(function (cap) {
        cap.el.style.display = "none";
        // Captions name whole territories, so they step aside while a path,
        // a search or another theme is being picked out.
        if (focusNode || query.length || (themeFocus && themeFocus !== cap.key)) return;
        var mine = circles.filter(function (c) { return c.nd.data.theme === cap.key; });
        if (!mine.length) return;
        var cx = 0, cy = 0;
        mine.forEach(function (c) { cx += c.x; cy += c.y; });
        cx /= mine.length; cy /= mine.length;
        // Spiral out from the theme's centre of mass to the first free spot,
        // but not so far that the caption lands on someone else's ground.
        var rings = width < 560 ? 4 : 12;
        for (var ring = 0; ring < rings; ring++) {
          for (var s = 0; s < (ring ? 10 : 1); s++) {
            var ang = -Math.PI / 2 + s * Math.PI / 5 + ring * 0.4;
            var b = {
              x: cx + Math.cos(ang) * ring * 34 - cap.w / 2,
              y: cy + Math.sin(ang) * ring * 26 - cap.h / 2,
              w: cap.w, h: cap.h,
            };
            if (!free(b, null)) continue;
            boxes.push(b);
            cap.el.style.display = "";
            cap.el.setAttribute("transform", "translate(" + f1(b.x + cap.w / 2) + "," +
              f1(b.y + 10.5) + ")");
            return;
          }
        }
      });
    }

    function overlaps(a, b) {
      return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    }
    function hitsCircle(b, c) {
      var nx = Math.max(b.x, Math.min(c.x, b.x + b.w));
      var ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
      return (nx - c.x) * (nx - c.x) + (ny - c.y) * (ny - c.y) < c.r * c.r;
    }

    // ---- view -----------------------------------------------------------
    function measureStage() {
      var full = document.fullscreenElement === page;
      // Fill what is left of the viewport: the page should not need to scroll.
      var rest = full
        ? stage.getBoundingClientRect().top + 10
        : document.body.offsetHeight - stage.offsetHeight;
      stage.style.height = Math.max(MIN_HEIGHT, Math.round(window.innerHeight - rest)) + "px";
      overlays = null;
      width = stage.clientWidth;
      height = stage.clientHeight;
      svg.setAttribute("width", width);
      svg.setAttribute("height", height);
      svg.setAttribute("viewBox", "0 0 " + width + " " + height);
      tcols = Math.ceil(width / CELL);
      trows = Math.ceil(height / CELL);
      tint.width = tcols;
      tint.height = trows;
      timg = tctx.createImageData(tcols, trows);
      field = new Float32Array(tcols * trows);
      tintSig = "";
    }
    function pickFlow() { return width / height < 0.8 ? "down" : "right"; }

    // The view that frames `list` (footprints included) inside the stage,
    // clear of the controls along the bottom edge.
    function worldBox(list) {
      var horiz = flow === "right";
      var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      list.forEach(function (nd) {
        var hw = horiz ? Math.max(nd.r, nd.labelW / 2) : nd.r;
        var hh = horiz ? nd.r : Math.max(nd.r, nd.labelH / 2);
        b.x0 = Math.min(b.x0, nd.x - hw);
        b.x1 = Math.max(b.x1, nd.x + (horiz ? hw : nd.r + 6 + nd.labelW));
        b.y0 = Math.min(b.y0, nd.y - hh);
        b.y1 = Math.max(b.y1, nd.y + (horiz ? nd.r + 4 + nd.labelH : hh));
      });
      return b;
    }
    function fitTarget(list) {
      var b = worldBox(list);
      var narrow = width < 560;
      // Room for the search box (top, on a phone) and the legend (bottom).
      var inset = { l: narrow ? 14 : 30, r: narrow ? 14 : 30, t: narrow ? 54 : 28, b: narrow ? 68 : 58 };
      var w = width - inset.l - inset.r, hgt = height - inset.t - inset.b;
      var k = clamp(Math.min(w / Math.max(b.x1 - b.x0, 1), hgt / Math.max(b.y1 - b.y0, 1)), ZOOM_MIN, 1.4);
      return {
        k: k,
        x: inset.l + w / 2 - k * (b.x0 + b.x1) / 2,
        y: inset.t + hgt / 2 - k * (b.y0 + b.y1) / 2,
      };
    }
    function litNodes() {
      var list = nodes.filter(passes);
      return list.length ? list : nodes;
    }

    var anim = null;
    function stopAnim() {
      if (anim) { cancelAnimationFrame(anim.raf); anim = null; }
    }
    function animateTo(target, ms) {
      stopAnim();
      if (reduceMotion || !ms) {
        view.k = target.k; view.x = target.x; view.y = target.y;
        draw();
        return;
      }
      // Tween the zoom geometrically and the world point at the stage centre
      // linearly, so the motion reads as one move rather than a slide.
      var k0 = view.k, cx0 = (width / 2 - view.x) / k0, cy0 = (height / 2 - view.y) / k0;
      var cx1 = (width / 2 - target.x) / target.k, cy1 = (height / 2 - target.y) / target.k;
      var t0 = null;
      anim = { raf: requestAnimationFrame(function frame(now) {
        if (t0 === null) t0 = now;
        var t = Math.min(1, (now - t0) / ms);
        var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        view.k = k0 * Math.pow(target.k / k0, e);
        view.x = width / 2 - view.k * (cx0 + (cx1 - cx0) * e);
        view.y = height / 2 - view.k * (cy0 + (cy1 - cy0) * e);
        draw();
        if (t < 1) anim.raf = requestAnimationFrame(frame);
        else anim = null;
      }) };
    }
    function zoomAt(px, py, factor) {
      var k = clamp(view.k * factor, ZOOM_MIN, ZOOM_MAX);
      view.x = px - (px - view.x) * k / view.k;
      view.y = py - (py - view.y) * k / view.k;
      view.k = k;
      draw();
    }
    function zoomBy(factor) {
      var k = clamp(view.k * factor, ZOOM_MIN, ZOOM_MAX);
      animateTo({
        k: k,
        x: width / 2 - (width / 2 - view.x) * k / view.k,
        y: height / 2 - (height / 2 - view.y) * k / view.k,
      }, 200);
    }

    function sheet() { return mq("(max-width: 640px)"); }
    // Bring a post (and, with `path`, everything it builds on and leads to)
    // into the part of the stage the panel does not cover. It pans as little
    // as it can, zooms out only if the path does not fit, and never zooms in.
    function reveal(nd, path) {
      var x0 = 24, y0 = width < 560 ? 50 : 24, x1 = width - 24, y1 = height - 56, pad = 14;
      if (!panel.hidden) {
        if (sheet()) y1 = height - panel.offsetHeight - 10;
        else x1 = width - panel.offsetWidth - 26;
      }
      var list = [nd];
      if (path) list = list.concat(closure(nd, "parents"), closure(nd, "children"), nd.series);
      var b = worldBox(list);
      var k = Math.max(ZOOM_MIN, Math.min(view.k,
        (x1 - x0 - 2 * pad) / Math.max(b.x1 - b.x0, 1),
        (y1 - y0 - 2 * pad) / Math.max(b.y1 - b.y0, 1)));
      // Keep the post where it is on screen, then slide just far enough.
      var x = clamp(sx(nd.x) - k * nd.x, x0 + pad - k * b.x0, x1 - pad - k * b.x1);
      var y = clamp(sy(nd.y) - k * nd.y, y0 + pad - k * b.y0, y1 - pad - k * b.y1);
      if (Math.abs(k - view.k) < 1e-3 && Math.abs(x - view.x) < 1 && Math.abs(y - view.y) < 1) return;
      animateTo({ k: k, x: x, y: y }, 380);
    }

    // ---- simulation while dragging --------------------------------------
    var running = false, drag = null;
    function reheat() {
      if (running) return;
      running = true;
      var cool = 40;
      (function frame() {
        step(ALPHA_REST);
        step(ALPHA_REST);
        sync();
        draw();
        if (drag) cool = 40;
        if (drag || cool-- > 0) requestAnimationFrame(frame);
        else running = false;
      })();
    }

    // ---- panel and tooltip ----------------------------------------------
    function related(nd) {
      var skip = {};
      skip[nd.data.id] = true;
      closure(nd, "parents").concat(closure(nd, "children")).forEach(function (m) {
        skip[m.data.id] = true;
      });
      return nodes.map(function (m) {
        return { node: m, shared: m.data.tags.filter(function (t) {
          return nd.data.tags.indexOf(t) !== -1;
        }) };
      }).filter(function (o) {
        return !skip[o.node.data.id] && o.shared.length;
      }).sort(function (a, b) {
        return b.shared.length - a.shared.length || (a.node.data.date < b.node.data.date ? 1 : -1);
      }).slice(0, 4);
    }

    function renderPanel() {
      var nd = selected;
      panel.hidden = !nd;
      panel.textContent = "";
      overlays = null;
      if (!nd) return;
      var d = nd.data;
      // Belt and braces for the same ghost click: the panel ignores input
      // for a moment after it opens.
      panel.style.pointerEvents = "none";
      setTimeout(function () { panel.style.pointerEvents = ""; }, 300);

      var close = h("button", "map-panel__close", "×", panel);
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.addEventListener("click", function () { select(null); });

      var theme = h("p", "map-panel__theme", null, panel);
      h("span", "map-swatch map-swatch--" + d.theme, null, theme);
      h("span", "map-panel__theme-name", themeTitle[d.theme], theme);
      var title = h("h2", "map-panel__title", null, panel);
      h("a", "map-panel__title-link", d.title, title).href = d.url;
      h("p", "map-panel__meta", niceDate(d.date) + " · " + d.readingTime + " min read", panel);

      if (d.tags.length) {
        var tags = h("p", "map-panel__tags", null, panel);
        d.tags.forEach(function (t) {
          var b = h("button", "tag map-panel__tag", "#" + t, tags);
          b.type = "button";
          b.title = "Show every post tagged " + t;
          b.addEventListener("click", function () {
            search.value = "#" + t;
            select(null);
            setQuery(search.value, true);
          });
        });
      }

      h("a", "button map-panel__open", "Read post →", panel).href = d.url;

      function list(heading, items, ordered, note) {
        if (!items.length && !note) return;
        var sec = h("div", "map-panel__sec", null, panel);
        h("h3", "map-panel__h", heading, sec);
        if (!items.length) { h("p", "map-panel__note", note, sec); return; }
        var ul = h(ordered ? "ol" : "ul", "map-panel__list", null, sec);
        items.forEach(function (it) {
          var m = it.node || it;
          var li = h("li", "map-panel__item", null, ul);
          var b = h("button", "map-panel__link", null, li);
          b.type = "button";
          h("span", "map-swatch map-swatch--" + m.data.theme, null, b);
          h("span", "map-panel__link-title", m.data.title, b);
          if (it.shared) h("span", "map-panel__link-note", it.shared.map(function (t) { return "#" + t; }).join(" "), b);
          b.addEventListener("click", function () { select(m); });
        });
      }
      var up = closure(nd, "parents").sort(byTopo);
      list(up.length > 1 ? "Read first, in this order" : "Read first", up, up.length > 1,
        "Nothing: this is a good place to start.");
      list("Then read", nd.children.slice().sort(byTopo), false);
      list("Related by tag", related(nd), false);

      panel.scrollTop = 0;
    }

    function showTip(nd) {
      tip.hidden = !nd || coarse;
      if (tip.hidden) return;
      tip.textContent = "";
      h("span", "map-tip__title", nd.data.title, tip);
      h("span", "map-tip__meta", nd.data.readingTime + " min read · " + themeTitle[nd.data.theme], tip);
    }
    function placeTip() {
      if (tip.hidden || !hover) return;
      var x = sx(hover.x), y = sy(hover.y), r = radius(hover);
      var w = tip.offsetWidth, hgt = tip.offsetHeight;
      var above = y - r - 12 - hgt > 4;
      tip.style.left = f1(clamp(x, w / 2 + 6, Math.max(w / 2 + 6, width - w / 2 - 6))) + "px";
      tip.style.top = f1(above ? y - r - 12 : y + r + 12 + hgt) + "px";
    }

    function setHash() {
      try {
        history.replaceState(null, "", location.pathname + location.search +
          (selected ? "#" + selected.data.id : ""));
      } catch (e) { /* file:// and sandboxed frames */ }
    }

    function select(nd) {
      selected = nd;
      renderPanel();
      setHash();
      if (nd) reveal(nd, true);
      draw();
    }
    function setHover(nd) {
      if (nd === hover) return;
      hover = nd;
      svg.classList.toggle("is-over", !!nd);
      showTip(nd);
      draw();
    }
    // A post in the map is a link: Ctrl/Cmd-click opens a tab, a click selects
    // it and shows its reading path, and a second click (or Enter) opens it.
    function activate(nd, ev) {
      if (ev && (ev.ctrlKey || ev.metaKey)) { window.open(nd.data.url, "_blank"); return; }
      if (selected === nd) { location.href = nd.data.url; return; }
      select(nd);
    }

    function setQuery(value, frame) {
      query = value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      search.classList.toggle("is-empty", query.length > 0 && !nodes.some(passes));
      if (frame) animateTo(fitTarget(litNodes()), 420);
      else draw();
    }
    function setTheme(key) {
      themeFocus = key;
      themesBox.classList.toggle("has-focus", !!key);
      themesBox.querySelectorAll(".map-chip").forEach(function (chip) {
        chip.setAttribute("aria-pressed",
          chip.getAttribute("data-theme-key") === key ? "true" : "false");
      });
      search.classList.toggle("is-empty", query.length > 0 && !nodes.some(passes));
      animateTo(fitTarget(litNodes()), 420);
    }
    function resetMap() {
      nodes.forEach(function (nd) {
        nd.p = nd.p0; nd.q = nd.q0; nd.vp = nd.vq = 0; nd.held = false;
      });
      sync();
      animateTo(fitTarget(litNodes()), 420);
    }

    // ---- pointer --------------------------------------------------------
    var pointers = {}, pinch = null, pan = null, moved = false;

    function local(ev) {
      var rect = svg.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    }
    function nodeAt(target) {
      var a = target && target.closest && target.closest("a.map-node");
      return a ? a.__node : null;
    }
    function dismissHint() {
      if (hint.classList.contains("is-gone")) return;
      hint.classList.add("is-gone");
      overlays = null;
      draw();
    }

    svg.addEventListener("pointerdown", function (ev) {
      // Middle and right clicks are the browser's: new tab, context menu.
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      var p = local(ev);
      pointers[ev.pointerId] = p;
      try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic events */ }
      stopAnim();
      dismissHint();
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        // Second finger: switch from drag/pan to pinch zoom.
        drag = null; pan = null;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        return;
      }
      if (ids.length > 2) return;
      moved = false;
      var nd = nodeAt(ev.target);
      if (nd) drag = { node: nd, start: p };
      else pan = { x: p.x, y: p.y, vx: view.x, vy: view.y };
    });

    svg.addEventListener("pointermove", function (ev) {
      var p = local(ev);
      if (pointers[ev.pointerId]) pointers[ev.pointerId] = p;
      if (pinch) {
        var ids = Object.keys(pointers);
        if (ids.length < 2) return;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        view.x += mx - pinch.x; view.y += my - pinch.y;   // two fingers also pan
        zoomAt(mx, my, d / pinch.d);
        pinch.d = d; pinch.x = mx; pinch.y = my;
        return;
      }
      if (drag) {
        if (!moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 5) return;
        if (!moved) { moved = true; setHover(null); svg.classList.add("is-dragging"); }
        var nd = drag.node, wx = (p.x - view.x) / view.k, wy = (p.y - view.y) / view.k;
        nd.held = true;
        nd.p = flow === "right" ? wx : wy;
        nd.q = flow === "right" ? wy : wx;
        reheat();
        return;
      }
      if (pan) {
        if (!moved && Math.hypot(p.x - pan.x, p.y - pan.y) < 4) return;
        moved = true;
        svg.classList.add("is-panning");
        view.x = pan.vx + p.x - pan.x;
        view.y = pan.vy + p.y - pan.y;
        draw();
        return;
      }
      if (ev.pointerType === "mouse") setHover(nodeAt(ev.target));
    });

    function release(ev) {
      if (!pointers[ev.pointerId]) return;
      delete pointers[ev.pointerId];
      if (pinch) {
        if (!Object.keys(pointers).length) pinch = null;
        return;
      }
      var d = drag, p = pan;
      drag = null; pan = null;
      svg.classList.remove("is-panning");
      svg.classList.remove("is-dragging");
      if (ev.type === "pointercancel" || moved) return;  // a dropped node stays where it was put
      if (d) activate(d.node, ev);
      else if (p && selected) select(null);
    }
    svg.addEventListener("pointerup", release);
    // A tap must not also become a click on whatever the panel has just put
    // under the finger (touch clicks are hit-tested again after the tap).
    svg.addEventListener("touchend", function (ev) { ev.preventDefault(); }, { passive: false });
    svg.addEventListener("pointercancel", release);
    svg.addEventListener("pointerleave", function (ev) {
      if (ev.pointerType === "mouse" && !drag && !pan) setHover(null);
    });

    // Pointer clicks are handled above; this keeps the links from navigating
    // on their own and gives keyboard activation (Enter) the same behaviour.
    svg.addEventListener("click", function (ev) {
      var nd = nodeAt(ev.target);
      if (!nd) return;
      ev.preventDefault();
      if (ev.detail === 0) activate(nd, ev);
    });
    svg.addEventListener("dblclick", function (ev) {
      if (nodeAt(ev.target)) return;
      var p = local(ev);
      var k = clamp(view.k * 1.6, ZOOM_MIN, ZOOM_MAX);
      animateTo({ k: k, x: p.x - (p.x - view.x) * k / view.k, y: p.y - (p.y - view.y) * k / view.k }, 220);
    });

    svg.addEventListener("wheel", function (ev) {
      ev.preventDefault();
      stopAnim();
      dismissHint();
      var p = local(ev);
      var dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      // A trackpad pinch arrives as a ctrl+wheel with small deltas.
      zoomAt(p.x, p.y, Math.exp(-dy * (ev.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });

    // ---- keyboard -------------------------------------------------------
    svg.addEventListener("focusin", function (ev) {
      var nd = nodeAt(ev.target), visible = true;
      try { visible = ev.target.matches(":focus-visible"); } catch (e) { /* older engines */ }
      if (!nd || !visible) return;
      keyNode = nd;
      reveal(nd, false);
      draw();
    });
    svg.addEventListener("focusout", function () {
      if (!keyNode) return;
      keyNode = null;
      draw();
    });

    // Arrow keys step to the nearest post in that direction.
    function moveFocus(from, key) {
      var dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
      var best = null, bestScore = Infinity;
      nodes.forEach(function (nd) {
        if (nd === from || !nd.lit) return;
        var dx = nd.x - from.x, dy = nd.y - from.y;
        var along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1] - dy * dir[0]);
        if (along <= 0 || across > along * 2.5) return;
        var score = along + across * 2;
        if (score < bestScore) { bestScore = score; best = nd; }
      });
      if (best) best.g.focus();
    }

    document.addEventListener("keydown", function (ev) {
      var t = ev.target;
      var typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || "") || t.isContentEditable);
      if (ev.key === "Escape") {
        if (t === search && search.value) { search.value = ""; setQuery("", true); }
        else if (selected) select(null);
        else if (themeFocus) setTheme(null);
        return;
      }
      if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === "/") { ev.preventDefault(); search.focus(); }
      else if (ev.key === "+" || ev.key === "=") zoomBy(1.4);
      else if (ev.key === "-" || ev.key === "_") zoomBy(1 / 1.4);
      else if (ev.key === "0") resetMap();
      else if (/^Arrow/.test(ev.key)) {
        var nd = nodeAt(document.activeElement);
        if (nd) { ev.preventDefault(); moveFocus(nd, ev.key); }
      }
    });

    // ---- controls -------------------------------------------------------
    search.addEventListener("input", function () { setQuery(search.value, false); });
    search.addEventListener("keydown", function (ev) {
      if (ev.key !== "Enter" || !query.length) return;
      var hits = nodes.filter(passes);
      if (!hits.length) return;
      var first = query[0].replace(/^#/, "");
      hits.sort(function (a, b) {
        var ia = a.data.title.toLowerCase().indexOf(first), ib = b.data.title.toLowerCase().indexOf(first);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || b.degree - a.degree;
      });
      select(hits[0]);
    });

    themesBox.querySelectorAll(".map-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var key = chip.getAttribute("data-theme-key");
        if (selected) select(null);
        setTheme(themeFocus === key ? null : key);
      });
    });

    stage.querySelectorAll(".map-legend__toggle").forEach(function (btn) {
      btn.addEventListener("click", function () {
        showTags = !showTags;
        btn.setAttribute("aria-pressed", showTags ? "true" : "false");
        draw();
      });
    });

    var fullBtn = stage.querySelector('[data-zoom="full"]');
    if (fullBtn && page.requestFullscreen && document.fullscreenEnabled) fullBtn.hidden = false;
    stage.querySelectorAll("[data-zoom]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var z = btn.getAttribute("data-zoom");
        dismissHint();
        if (z === "reset") resetMap();
        else if (z === "full") {
          if (document.fullscreenElement) document.exitFullscreen();
          else page.requestFullscreen();
        } else zoomBy(z === "in" ? 1.4 : 1 / 1.4);
      });
    });

    function refit(force) {
      var w0 = width, h0 = height;
      measureStage();
      if (!force && width === w0 && Math.abs(height - h0) < 60) return;
      var next = pickFlow();
      if (next !== flow) { flow = next; layout(); }
      stopAnim();
      var target = fitTarget(litNodes());
      view.k = target.k; view.x = target.x; view.y = target.y;
      draw();
    }
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { refit(false); }, 100);
    });
    document.addEventListener("fullscreenchange", function () { refit(true); });

    // Recolour the tint when the dark-mode toggle flips.
    new MutationObserver(function () { readColours(); draw(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // ---- go -------------------------------------------------------------
    hint.textContent = coarse
      ? "Drag to pan · pinch to zoom · tap a post"
      : "Drag to pan · scroll to zoom · click a post to trace its reading path";
    readColours();
    measureStage();
    flow = pickFlow();
    layout();
    buildScene();
    var start = fitTarget(nodes);
    view.k = start.k; view.x = start.x; view.y = start.y;

    var wanted = "";
    try { wanted = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* malformed hash */ }
    if (byId[wanted]) {
      selected = byId[wanted];
      renderPanel();
    }
    if (!reduceMotion) {
      svg.classList.add("is-intro");
      setTimeout(function () { svg.classList.remove("is-intro"); }, 1600);
    }
    draw();
    setTimeout(dismissHint, 9000);

    // Label widths were measured with whatever font was ready; once the
    // real one has loaded, measure again so placement is exact.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        measureLabels();
        captions.forEach(function (cap) {
          var text = cap.el.textContent;
          cap.w = textWidth(text, 10.5) + text.length * 1.5 + 8;
        });
        draw();
      });
    }
  }
})();
