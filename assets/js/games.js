/* ==========================================================================
   MULTI TOOL HUB — Recess games: Snake & 2048
   Self-contained, local-only Canvas games. No network, no accounts, no ads.
   ========================================================================== */
(function () {
  "use strict";
  var MTH = window.MTH;
  if (!MTH) return;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function best(key, fallback) {
    var v = MTH.store.get("games." + key, fallback);
    return typeof v === "number" && isFinite(v) ? v : fallback;
  }
  function saveBest(key, value) { MTH.store.set("games." + key, value); }

  /* ---------------------------------------------------------------- Snake */
  function Snake(root) {
    var GRID = 20;
    var canvas = $("[data-snake-canvas]", root);
    var ctx = canvas && canvas.getContext("2d");
    if (!ctx) return;
    var scoreEl = $("[data-snake-score]", root);
    var bestEl = $("[data-snake-best]", root);
    var stateEl = $("[data-snake-state]", root);
    var speedEl = $("[data-snake-speed]", root);
    var overlay = $("[data-snake-overlay]", root);
    var state = {
      snake: [], dir: { x: 1, y: 0 }, queue: [], food: null,
      score: 0, best: best("snake", 0), speed: 110,
      timer: null, running: false, over: false, paused: false
    };

    function sizeCanvas() {
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var css = Math.min(440, Math.max(260, root.clientWidth - 40 || 400));
      canvas.style.width = css + "px";
      canvas.style.height = css + "px";
      canvas.width = Math.round(css * dpr);
      canvas.height = Math.round(css * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function placeFood() {
      var free = [];
      for (var y = 0; y < GRID; y++) {
        for (var x = 0; x < GRID; x++) {
          var hit = false;
          for (var i = 0; i < state.snake.length; i++) {
            if (state.snake[i].x === x && state.snake[i].y === y) { hit = true; break; }
          }
          if (!hit) free.push({ x: x, y: y });
        }
      }
      state.food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
    }

    function reset() {
      clearInterval(state.timer);
      state.timer = null;
      state.snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
      state.dir = { x: 1, y: 0 };
      state.queue = [];
      state.score = 0;
      state.running = false;
      state.over = false;
      state.paused = false;
      placeFood();
      sync();
    }

    function sync() {
      if (scoreEl) scoreEl.textContent = String(state.score);
      if (bestEl) bestEl.textContent = String(state.best);
      if (stateEl) stateEl.textContent = state.over ? "Game over" : state.running ? (state.paused ? "Paused" : "Running") : "Ready";
      if (overlay) {
        overlay.hidden = !state.over && state.running;
        if (state.over) {
          $(" [data-snake-final] ", overlay) && ($("[data-snake-final]", overlay).textContent = String(state.score));
          overlay.querySelector("[data-snake-overlay-title]").textContent = "Run complete";
          overlay.querySelector("[data-snake-overlay-sub]").textContent = state.score >= state.best && state.score > 0
            ? "New personal best on this device."
            : "Press Start to run another round.";
        }
      }
      draw();
    }

    function draw() {
      if (!ctx || !canvas) return;
      var w = parseFloat(canvas.style.width) || 400;
      var cell = w / GRID;
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      ctx.clearRect(0, 0, w, w);
      ctx.fillStyle = dark ? "#0f1720" : "#f5f7f9";
      ctx.fillRect(0, 0, w, w);
      ctx.strokeStyle = dark ? "#1e2a38" : "#e4e9ef";
      ctx.lineWidth = 1;
      for (var g = 1; g < GRID; g++) {
        var p = Math.round(g * cell) + .5;
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, w); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
      }
      if (state.food) {
        ctx.fillStyle = dark ? "#d09b45" : "#a96f16";
        ctx.fillRect(state.food.x * cell + cell * .18, state.food.y * cell + cell * .18, cell * .64, cell * .64);
      }
      state.snake.forEach(function (seg, i) {
        var head = i === 0;
        ctx.fillStyle = head ? (dark ? "#7fb6e0" : "#143f63") : (dark ? "#3c6e96" : "#23547b");
        ctx.fillRect(seg.x * cell + 1, seg.y * cell + 1, cell - 2, cell - 2);
        if (head) {
          ctx.fillStyle = dark ? "#0f1720" : "#e8f0f6";
          var ex = seg.x * cell + cell * (state.dir.x > 0 ? .62 : state.dir.x < 0 ? .22 : .42);
          var ey = seg.y * cell + cell * (state.dir.y > 0 ? .62 : state.dir.y < 0 ? .22 : .42);
          ctx.fillRect(ex, ey, Math.max(2, cell * .16), Math.max(2, cell * .16));
        }
      });
    }

    function step() {
      if (state.queue.length) state.dir = state.queue.shift();
      var head = { x: state.snake[0].x + state.dir.x, y: state.snake[0].y + state.dir.y };
      if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID) return finish();
      var eaten = state.food && head.x === state.food.x && head.y === state.food.y;
      var body = eaten ? state.snake : state.snake.slice(0, -1);
      for (var i = 0; i < body.length; i++) {
        if (body[i].x === head.x && body[i].y === head.y) return finish();
      }
      state.snake.unshift(head);
      if (eaten) {
        state.score += 10;
        if (state.score > state.best) { state.best = state.score; saveBest("snake", state.best); }
        placeFood();
        if (!state.food) return finish();
      }
      sync();
    }

    function finish() {
      clearInterval(state.timer);
      state.timer = null;
      state.running = false;
      state.over = true;
      sync();
    }

    function start() {
      if (state.over) reset();
      if (state.running && !state.paused) return;
      state.paused = false;
      state.running = true;
      clearInterval(state.timer);
      state.timer = setInterval(step, state.speed);
      sync();
    }

    function pause() {
      if (!state.running) return;
      state.paused = !state.paused;
      if (state.paused) { clearInterval(state.timer); state.timer = null; }
      else { clearInterval(state.timer); state.timer = setInterval(step, state.speed); }
      sync();
    }

    function turn(x, y) {
      var ref = state.queue.length ? state.queue[state.queue.length - 1] : state.dir;
      if (ref.x + x === 0 && ref.y + y === 0) return;
      if (ref.x === x && ref.y === y) return;
      if (state.queue.length < 2) state.queue.push({ x: x, y: y });
    }

    var KEYS = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0]
    };
    function onKey(e) {
      if (!root.offsetParent) return;
      var tag = (e.target && e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (KEYS[e.key]) {
        e.preventDefault();
        turn(KEYS[e.key][0], KEYS[e.key][1]);
        if (!state.running && !state.over) start();
      } else if (e.key === " ") {
        if (!root.offsetParent) return;
        e.preventDefault();
        if (state.running) pause(); else start();
      }
    }
    document.addEventListener("keydown", onKey);

    $$("[data-snake-dir]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        var d = b.dataset.snakeDir.split(",");
        turn(Number(d[0]), Number(d[1]));
        if (!state.running && !state.over) start();
      });
    });
    $("[data-snake-start]", root).addEventListener("click", start);
    $("[data-snake-pause]", root).addEventListener("click", pause);
    $("[data-snake-reset]", root).addEventListener("click", function () { reset(); draw(); });
    if (speedEl) speedEl.addEventListener("change", function () {
      state.speed = Number(speedEl.value) || 110;
      if (state.running && !state.paused) { clearInterval(state.timer); state.timer = setInterval(step, state.speed); }
    });
    window.addEventListener("resize", MTH.debounce(sizeCanvas, 120));
    document.addEventListener("mth:theme", draw);
    reset();
    sizeCanvas();
  }

  /* ---------------------------------------------------------------- 2048 */
  function Game2048(root) {
    var gridEl = $("[data-2048-grid]", root);
    var scoreEl = $("[data-2048-score]", root);
    var bestEl = $("[data-2048-best]", root);
    var stateEl = $("[data-2048-state]", root);
    if (!gridEl) return;
    var N = 4;
    var state = {
      cells: [], score: 0, best: best("2048", 0),
      prev: null, over: false, won: false, keepPlaying: false
    };

    function blank() { return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }
    function emptyCells() {
      var out = [];
      for (var i = 0; i < N * N; i++) if (!state.cells[i]) out.push(i);
      return out;
    }
    function spawn() {
      var free = emptyCells();
      if (!free.length) return;
      var idx = free[Math.floor(Math.random() * free.length)];
      state.cells[idx] = Math.random() < .9 ? 2 : 4;
    }
    function slideLine(line) {
      var vals = line.filter(function (v) { return v > 0; });
      var out = [], gained = 0;
      for (var i = 0; i < vals.length; i++) {
        if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
          var merged = vals[i] * 2;
          out.push(merged);
          gained += merged;
          i++;
        } else out.push(vals[i]);
      }
      while (out.length < N) out.push(0);
      return { line: out, gained: gained };
    }
    function lineIndices(dir) {
      var lines = [];
      for (var i = 0; i < N; i++) {
        var idx = [];
        for (var j = 0; j < N; j++) {
          if (dir === "left") idx.push(i * N + j);
          else if (dir === "right") idx.push(i * N + (N - 1 - j));
          else if (dir === "up") idx.push(j * N + i);
          else idx.push((N - 1 - j) * N + i);
        }
        lines.push(idx);
      }
      return lines;
    }
    function move(dir) {
      if (state.over || (state.won && !state.keepPlaying)) return;
      var before = state.cells.slice(), beforeScore = state.score;
      var gained = 0, changed = false;
      lineIndices(dir).forEach(function (idx) {
        var res = slideLine(idx.map(function (i) { return state.cells[i]; }));
        gained += res.gained;
        idx.forEach(function (cellIndex, k) {
          if (state.cells[cellIndex] !== res.line[k]) changed = true;
          state.cells[cellIndex] = res.line[k];
        });
      });
      if (!changed) return;
      state.prev = { cells: before, score: beforeScore, won: state.won, keepPlaying: state.keepPlaying };
      state.score += gained;
      if (state.score > state.best) { state.best = state.score; saveBest("2048", state.best); }
      spawn();
      if (state.cells.indexOf(2048) > -1 && !state.won) state.won = true;
      if (!emptyCells().length && !canMove()) state.over = true;
      sync();
    }
    function canMove() {
      for (var i = 0; i < N; i++) {
        for (var j = 0; j < N; j++) {
          var v = state.cells[i * N + j];
          if (!v) return true;
          if (j + 1 < N && v === state.cells[i * N + j + 1]) return true;
          if (i + 1 < N && v === state.cells[(i + 1) * N + j]) return true;
        }
      }
      return false;
    }
    function reset() {
      state.cells = blank();
      state.score = 0;
      state.prev = null;
      state.over = false;
      state.won = false;
      state.keepPlaying = false;
      spawn(); spawn();
      sync();
    }
    function undo() {
      if (!state.prev) return;
      var p = state.prev;
      state.cells = p.cells; state.score = p.score; state.won = p.won;
      state.keepPlaying = p.keepPlaying; state.over = false; state.prev = null;
      sync();
    }
    function sync() {
      gridEl.innerHTML = state.cells.map(function (v) {
        return '<div class="g2048-cell' + (v ? " has-val" : "") + '" data-val="' + v + '">' + (v || "") + "</div>";
      }).join("");
      if (scoreEl) scoreEl.textContent = String(state.score);
      if (bestEl) bestEl.textContent = String(state.best);
      if (stateEl) stateEl.textContent = state.over ? "No moves left" : state.won && !state.keepPlaying ? "2048 reached" : "In play";
      var banner = $("[data-2048-banner]", root);
      if (banner) {
        var show = state.over || (state.won && !state.keepPlaying);
        banner.hidden = !show;
        if (show) {
          banner.querySelector("[data-2048-banner-title]").textContent = state.over ? "No moves left" : "2048 reached";
          banner.querySelector("[data-2048-banner-sub]").textContent = state.over
            ? "Final score " + state.score + ". Start a new board or undo one move."
            : "Score " + state.score + ". Continue or start a new board.";
          banner.querySelector("[data-2048-continue]").hidden = state.over;
        }
      }
    }
    var KEYS = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right"
    };
    document.addEventListener("keydown", function (e) {
      if (!root.offsetParent) return;
      var tag = (e.target && e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (KEYS[e.key]) { e.preventDefault(); move(KEYS[e.key]); }
    });
    $$("[data-2048-dir]", root).forEach(function (b) {
      b.addEventListener("click", function () { move(b.dataset["2048Dir"]); });
    });
    $("[data-2048-new]", root).addEventListener("click", reset);
    $("[data-2048-undo]", root).addEventListener("click", undo);
    $("[data-2048-continue]", root).addEventListener("click", function () { state.keepPlaying = true; sync(); });
    reset();
  }

  function init() {
    var snake = $("[data-snake]");
    if (snake) Snake(snake);
    var g2048 = $("[data-2048]");
    if (g2048) Game2048(g2048);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
