/* ==========================================================================
   MULTI TOOL HUB — Per-page PDF Crop & Page Builder
   Every page carries its own crop rectangle, margin insets, target size,
   fit behaviour, rotation and inclusion flag. All processing is local.
   ========================================================================== */
(function () {
  "use strict";
  var MTH = window.MTH;
  if (!MTH) return;

  var PT = { pt: 1, mm: 25.4 / 72, "in": 1 / 72, "%": 100 };
  var SIZES = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
    a3: [841.89, 1190.55],
    tabloid: [792, 1224]
  };
  var SIZE_LABELS = {
    source: "Exact crop",
    a4: "A4",
    letter: "Letter",
    legal: "Legal",
    a3: "A3",
    tabloid: "Tabloid",
    custom: "Custom size"
  };

  function makeEntry() {
    return {
      rect: { x: 0, y: 0, w: 1, h: 1 },
      sizeKey: "source",
      orientation: "auto",
      fitMode: "fit",
      custom: [595.28, 841.89],
      rotate: 0,
      include: true
    };
  }
  function cloneEntry(e) { return JSON.parse(JSON.stringify(e)); }

  var state = {
    file: null, pdf: null, count: 0, page: 1,
    entries: [], // index 0..count-1, source page number = index + 1
    order: [],   // output order of source indices
    unit: "mm",       // margin/inset unit
    outUnit: "mm",    // displayed output size unit
    busy: false, output: null, drag: null, renderToken: 0
  };

  function stage() { return MTH.tool.stage(); }
  function q(sel) { return stage().querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(stage().querySelectorAll(sel)); }
  function cur() { return state.entries[state.page - 1] || makeEntry(); }
  function fmt(v, digits) {
    if (!isFinite(v)) return "—";
    var d = digits == null ? 1 : digits;
    return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace(/\.0+$/, "");
  }
  function toUnit(pt, unit, dim) {
    if (unit === "%") return dim ? pt / dim * 100 : 0;
    return pt * (PT[unit] || 1);
  }
  function fromUnit(val, unit, dim) {
    if (unit === "%") return dim ? val / 100 * dim : 0;
    return val / (PT[unit] || 1);
  }

  /* ------------------------------------------------------------ markup --- */
  function shell() {
    var unitOpts = ["%", "mm", "in", "pt"].map(function (u) {
      return '<option value="' + u + '"' + (u === state.unit ? " selected" : "") + '>' + (u === "%" ? "Percent (%)" : u.toUpperCase()) + "</option>";
    }).join("");
    var outUnitOpts = ["mm", "in", "pt"].map(function (u) {
      return '<option value="' + u + '"' + (u === state.outUnit ? " selected" : "") + '>' + u.toUpperCase() + "</option>";
    }).join("");

    MTH.tool.mount(
      MTH.ui.dropzone({
        accept: ".pdf,application/pdf", icon: "crop",
        title: "Drop a PDF to build precise page crops",
        hint: "Set a different crop box, output size and rotation for every page — drag handles or type exact margins.",
        meta: ["PDF", "Per-page control", "Exact units", "Local only"]
      }) +
      '<section class="panel" data-workspace hidden>' +
        '<div class="panel-head"><div><h2 data-file-name>Document</h2><p data-file-meta></p></div>' +
          '<div class="panel-actions"><button class="btn btn--sm btn--ghost" data-change>Choose another</button></div></div>' +

        '<div class="settings">' +
          '<div class="settings-section">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:12px">' +
              '<h3 class="settings-title" style="margin:0">Page ' +
                '<button class="icon-btn icon-btn--sm" data-prev aria-label="Previous page">' + MTH.ui.icon("left") + "</button> " +
                '<span class="tag" data-page-label>1 of 1</span> ' +
                '<button class="icon-btn icon-btn--sm" data-next aria-label="Next page">' + MTH.ui.icon("right") + "</button>" +
              "</h3>" +
              '<div class="row"><label class="check-line"><input type="checkbox" data-include checked> Include in output</label></div>' +
            "</div>" +
            '<div class="preview-frame" data-frame>' +
              '<div class="crop-stage" data-crop-stage hidden><canvas data-canvas></canvas><div class="crop-overlay" data-overlay>' +
                '<div class="crop-shade" data-shade="top"></div><div class="crop-shade" data-shade="bottom"></div><div class="crop-shade" data-shade="left"></div><div class="crop-shade" data-shade="right"></div>' +
                '<div class="crop-box" data-box>' +
                  '<span class="crop-handle" data-h="nw"></span><span class="crop-handle" data-h="n"></span><span class="crop-handle" data-h="ne"></span><span class="crop-handle" data-h="e"></span>' +
                  '<span class="crop-handle" data-h="se"></span><span class="crop-handle" data-h="s"></span><span class="crop-handle" data-h="sw"></span><span class="crop-handle" data-h="w"></span>' +
                "</div>" +
                '<div class="crop-readout" data-readout></div>' +
              "</div></div>" +
            "</div>" +
            '<div class="tiny muted" style="margin-top:8px;text-align:center">Drag the box or its eight handles, drag outside to draw a new region, or type exact margins below. Changes apply to <strong>this page only</strong>.</div>' +

            '<div class="row" style="margin-top:12px">' +
              '<button class="btn btn--sm btn--ghost" data-autotrim>' + MTH.ui.icon("wand") + " Auto-trim page</button>" +
              '<button class="btn btn--sm btn--ghost" data-autotrim-all>Auto-trim all pages</button>' +
              '<button class="btn btn--sm btn--subtle" data-full>Full page</button>' +
              '<button class="btn btn--sm btn--subtle" data-copy-all>Copy settings to all</button>' +
            "</div>" +
          "</div>" +

          '<div class="settings-section">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 class="settings-title" style="margin:0">Exact margins &amp; crop size</h3>' +
              '<label class="inline tiny" style="gap:6px"><span class="muted">Unit</span><select class="select" data-unit style="width:auto;min-height:30px;padding:3px 26px 3px 8px">' + unitOpts + "</select></label></div>" +
            '<div class="grid-4">' +
              '<div class="field"><label for="crop-left">Left</label><input class="input" id="crop-left" type="number" min="0" step="0.1" data-inset="left"></div>' +
              '<div class="field"><label for="crop-top">Top</label><input class="input" id="crop-top" type="number" min="0" step="0.1" data-inset="top"></div>' +
              '<div class="field"><label for="crop-right">Right</label><input class="input" id="crop-right" type="number" min="0" step="0.1" data-inset="right"></div>' +
              '<div class="field"><label for="crop-bottom">Bottom</label><input class="input" id="crop-bottom" type="number" min="0" step="0.1" data-inset="bottom"></div>' +
            "</div>" +
            '<div class="hint">Measured from the visible edges of <strong>this page</strong>. Use % for proportional margins, or mm / in / pt for print-accurate trims.</div>' +
          "</div>" +

          '<div class="settings-section">' +
            '<h3 class="settings-title">Output page size &amp; orientation</h3>' +
            '<div class="grid-3">' +
              '<div class="field"><label for="crop-size">Target size</label><select class="input" id="crop-size" data-size>' +
                '<option value="source">Exact crop (original scale)</option>' +
                '<option value="a4">A4</option><option value="letter">Letter</option><option value="legal">Legal</option>' +
                '<option value="a3">A3</option><option value="tabloid">Tabloid</option><option value="custom">Custom dimensions…</option>' +
              "</select></div>" +
              '<div class="field"><label for="crop-orient">Orientation</label><select class="input" id="crop-orient" data-orient>' +
                '<option value="auto">Preset default</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option>' +
              "</select></div>" +
              '<div class="field"><label for="crop-fit">Scale mode</label><select class="input" id="crop-fit" data-fit>' +
                '<option value="fit">Fit inside (keep proportions)</option><option value="fill">Fill &amp; trim edges</option><option value="stretch">Stretch to exact size</option>' +
              "</select></div>" +
            "</div>" +
            '<div class="grid-3" data-custom-wrap hidden>' +
              '<div class="field"><label for="crop-w">Width</label><input class="input" id="crop-w" type="number" min="10" step="0.1" data-custom-w></div>' +
              '<div class="field"><label for="crop-h">Height</label><input class="input" id="crop-h" type="number" min="10" step="0.1" data-custom-h></div>' +
              '<div class="field"><label for="crop-out-unit">Custom unit</label><select class="input" id="crop-out-unit" data-out-unit>' + outUnitOpts + "</select></div>" +
            "</div>" +
            '<div class="hint" data-size-hint>Cropped content keeps its exact point dimensions; no rescaling is applied.</div>' +
          "</div>" +

          '<div class="settings-section">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 class="settings-title" style="margin:0">Page rotation &amp; batch assignment</h3>' +
              '<label class="inline tiny" style="gap:6px"><span class="muted">Rotate this page</span><select class="select" data-rotate style="width:auto;min-height:30px;padding:3px 26px 3px 8px">' +
                '<option value="0">0°</option><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">270° clockwise</option>' +
              "</select></label></div>" +
            '<div class="row" style="gap:8px">' +
              '<input class="input" data-batch-range placeholder="Pages, e.g. 2-5, 8" style="max-width:190px">' +
              '<select class="select" data-batch-mode style="max-width:220px">' +
                '<option value="ratio">Copy crop proportions</option>' +
                '<option value="insets">Copy exact margins</option>' +
                '<option value="all">Copy crop + size + rotation</option>' +
              "</select>" +
              '<button class="btn btn--sm btn--ghost" data-batch-apply>Apply to pages</button>' +
            "</div>" +
            '<div class="hint">Batch assignment updates only the listed pages. Every page can still be tuned individually below.</div>' +
          "</div>" +

          '<div class="settings-section">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 class="settings-title" style="margin:0">Page-by-page plan</h3>' +
              '<div class="row"><button class="btn btn--sm btn--subtle" data-reverse>Reverse order</button><button class="btn btn--sm btn--subtle" data-reset-all>Reset all</button></div></div>' +
            '<div class="crop-table-wrap"><table class="crop-table"><thead><tr>' +
              '<th style="width:34px">#</th><th style="width:42px">Use</th><th>Crop size</th><th>Output size</th><th style="width:56px">Rot.</th><th style="width:118px">Order</th>' +
            "</tr></thead><tbody data-plan></tbody></table></div>" +
            '<div class="hint">Click any row to edit that page. Arrows change its position in the exported PDF; uncheck <strong>Use</strong> to omit it.</div>' +
            '<div class="notice" style="margin-top:12px"><strong>How output is built:</strong> each page is embedded as vector content from its own crop box into its own output page size. Text and vectors stay selectable. Content outside the page is clipped by the PDF viewer.</div>' +
          "</div>" +
        "</div>" +

        '<div class="panel-foot"><div class="stat-grid" data-stats style="flex:1"></div></div>' +
        '<div class="action-bar"><button class="btn" data-run>Build cropped PDF</button><span class="grow"></span><span class="action-note">The original document is never modified.</span></div>' +
        '<div style="padding:0 16px 16px">' + MTH.ui.progress("crop-prog", "Ready") + MTH.ui.status("crop-status") + "</div>" +
      "</section>" +
      '<div data-result></div>'
    );

    MTH.tool.bindDrop(stage(), { accept: ".pdf,application/pdf", onFiles: function (files) { load(files[0]); } });
    q("[data-change]").addEventListener("click", async function () {
      var files = await MTH.pick(".pdf,application/pdf", false);
      if (files.length) load(files[0]);
    });
    q("[data-prev]").addEventListener("click", function () { go(-1); });
    q("[data-next]").addEventListener("click", function () { go(1); });
    q("[data-autotrim]").addEventListener("click", function () { autoTrim([state.page]); });
    q("[data-autotrim-all]").addEventListener("click", function () {
      var all = []; for (var i = 1; i <= state.count; i++) all.push(i);
      autoTrim(all);
    });
    q("[data-full]").addEventListener("click", function () {
      cur().rect = { x: 0, y: 0, w: 1, h: 1 };
      syncAll();
      MTH.status("crop-status", "Page " + state.page + " reset to its full size.", "ok");
    });
    q("[data-copy-all]").addEventListener("click", function () {
      var src = cloneEntry(cur());
      state.entries.forEach(function (e, i) {
        if (i === state.page - 1) return;
        var cp = cloneEntry(src);
        if (cp.sizeKey === "custom") cp.custom = src.custom.slice();
        state.entries[i] = cp;
      });
      syncAll();
      MTH.status("crop-status", "Page " + state.page + "'s crop, size and rotation copied to all pages.", "ok");
    });
    q("[data-include]").addEventListener("change", function () {
      cur().include = q("[data-include]").checked;
      renderPlan(); updateStats();
    });
    q("[data-unit]").addEventListener("change", function () {
      // Convert current page inset inputs to the new unit without changing the rectangle.
      state.unit = q("[data-unit]").value;
      syncInputs(); renderPlan(); updateStats();
    });
    qa("[data-inset]").forEach(function (input) {
      input.addEventListener("change", applyInsets);
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") applyInsets(); });
    });
    q("[data-size]").addEventListener("change", function () {
      cur().sizeKey = q("[data-size]").value;
      syncInputs(); renderPlan(); updateStats();
    });
    q("[data-orient]").addEventListener("change", function () {
      cur().orientation = q("[data-orient]").value;
      syncInputs(); renderPlan(); updateStats();
    });
    q("[data-fit]").addEventListener("change", function () {
      cur().fitMode = q("[data-fit]").value;
      syncInputs(); renderPlan(); updateStats();
    });
    q("[data-out-unit]").addEventListener("change", function () {
      var old = state.outUnit;
      state.outUnit = q("[data-out-unit]").value;
      var e = cur();
      e.custom = e.custom.map(function (pt) { return fromUnit(toUnit(pt, old), state.outUnit); });
      syncInputs(); renderPlan(); updateStats();
    });
    ["[data-custom-w]", "[data-custom-h]"].forEach(function (sel) {
      q(sel).addEventListener("change", function () {
        var e = cur();
        var w = parseFloat(q("[data-custom-w]").value), h = parseFloat(q("[data-custom-h]").value);
        if (isFinite(w) && w > 0) e.custom[0] = fromUnit(w, state.outUnit);
        if (isFinite(h) && h > 0) e.custom[1] = fromUnit(h, state.outUnit);
        syncInputs(); renderPlan(); updateStats();
      });
    });
    q("[data-rotate]").addEventListener("change", function () {
      cur().rotate = Number(q("[data-rotate]").value) || 0;
      renderPage(); renderPlan(); updateStats();
    });
    q("[data-batch-apply]").addEventListener("click", applyBatch);
    q("[data-reverse]").addEventListener("click", function () {
      state.order.reverse();
      renderPlan(); updateStats();
      MTH.status("crop-status", "Export order reversed.", "ok");
    });
    q("[data-reset-all]").addEventListener("click", function () {
      state.entries = state.entries.map(makeEntry);
      for (var i = 0; i < state.count; i++) state.order[i] = i;
      state.page = 1;
      syncAll();
      MTH.status("crop-status", "Every page reset to its full original size.", "ok");
    });
    bindCrop();
    q("[data-run]").addEventListener("click", run);
  }

  /* ------------------------------------------------------------- loading -- */
  async function load(file) {
    if (!file) return;
    resetOutput();
    state.file = file;
    state.page = 1;
    state.busy = false;
    if (state.pdf) { MTH.pdf.destroy(state.pdf); state.pdf = null; }
    var ws = q("[data-workspace]");
    ws.hidden = false;
    q("[data-file-name]").textContent = file.name;
    q("[data-file-meta]").textContent = MTH.fmtBytes(file.size);
    MTH.status("crop-status", "Opening " + file.name + "…");
    try {
      var pdf = await MTH.pdf.load(file);
      state.pdf = pdf;
      state.count = pdf.numPages;
      state.entries = [];
      state.order = [];
      for (var i = 0; i < state.count; i++) { state.entries.push(makeEntry()); state.order.push(i); }
      q("[data-crop-stage]").hidden = false;
      await cacheGeometry();
      await renderPage();
      syncAll();
      MTH.status("crop-status", state.count + " page" + (state.count === 1 ? "" : "s") + " ready. Each page can have its own crop and size.", "ok");
    } catch (e) {
      q("[data-crop-stage]").hidden = true;
      if (e.needsPassword) {
        MTH.status("crop-status", "", "");
        q("[data-frame]").innerHTML = '<div class="notice notice--warn" style="max-width:640px">' + MTH.ui.icon("lock") +
          " <strong>This PDF is password-protected.</strong> Cropping writes a new file, so make an unencrypted copy first with <a href=\"" +
          MTH.esc(MTH.sitePath("tools/unlock.html")) + "\">Unlock PDF</a> using the password you know.</div>";
      } else {
        MTH.status("crop-status", MTH.friendlyError(e), "err");
        MTH.reportError(e, "crop-load");
      }
    }
  }

  function go(delta) {
    var next = MTH.clamp(state.page + delta, 1, state.count || 1);
    if (next === state.page) return;
    state.page = next;
    renderPage(); syncInputs(); renderPlan(); updateStats();
  }
  function selectPage(n) {
    var next = MTH.clamp(n, 1, state.count || 1);
    state.page = next;
    renderPage(); syncInputs(); renderPlan(); updateStats();
  }

  /* ------------------------------------------------- geometry / preview --- */
  async function pageGeometry(pageNumber, entry) {
    var page = await state.pdf.getPage(pageNumber);
    var base = page.getViewport({ scale: 1, rotation: 0 });
    var rot = (((page.rotate || 0) + (entry.rotate || 0)) % 360 + 360) % 360;
    var vis = page.getViewport({ scale: 1, rotation: rot });
    return { page: page, base: base, vis: vis, rot: rot, width: vis.width, height: vis.height };
  }
  function targetPoints(entry, g) {
    var cw = entry.rect.w * g.width, ch = entry.rect.h * g.height;
    if (entry.sizeKey === "source") return [cw, ch];
    var out;
    if (entry.sizeKey === "custom") out = entry.custom.slice();
    else out = (SIZES[entry.sizeKey] || SIZES.a4).slice();
    if (entry.orientation === "portrait" && out[0] > out[1]) out.reverse();
    if (entry.orientation === "landscape" && out[0] < out[1]) out.reverse();
    return out;
  }

  async function renderPage() {
    if (!state.pdf) return;
    var token = ++state.renderToken;
    var frame = q("[data-frame]");
    var canvas = q("[data-canvas]");
    var entry = cur();
    try {
      var g = await pageGeometry(state.page, entry);
      if (token !== state.renderToken) return;
      var maxW = Math.max(240, (frame.clientWidth || 760) - 36);
      var scale = Math.min(maxW / g.width, 780 / g.height, 2.4);
      await MTH.pdf.render(g.page, canvas, { scale: scale, rotation: g.rot, pixelRatio: Math.min(2, window.devicePixelRatio || 1) });
      if (token !== state.renderToken) return;
      q("[data-crop-stage]").hidden = false;
      q("[data-page-label]").textContent = "Page " + state.page + " of " + state.count;
      q("[data-prev]").disabled = state.page <= 1;
      q("[data-next]").disabled = state.page >= state.count;
      q("[data-rotate]").value = String(entry.rotate || 0);
      q("[data-include]").checked = entry.include !== false;
      paintCrop();
    } catch (e) {
      MTH.status("crop-status", MTH.friendlyError(e), "err");
    }
  }

  function paintCrop() {
    var box = q("[data-box]");
    if (!box || !state.pdf) return;
    var r = cur().rect;
    box.style.left = (r.x * 100) + "%";
    box.style.top = (r.y * 100) + "%";
    box.style.width = (r.w * 100) + "%";
    box.style.height = (r.h * 100) + "%";
    function shade(pos, l, t, w, h) {
      var el = q('[data-shade="' + pos + '"]');
      if (!el) return;
      el.style.left = l + "%"; el.style.top = t + "%";
      el.style.width = w + "%"; el.style.height = h + "%";
    }
    shade("top", 0, 0, 100, r.y * 100);
    shade("bottom", 0, (r.y + r.h) * 100, 100, (1 - r.y - r.h) * 100);
    shade("left", 0, r.y * 100, r.x * 100, r.h * 100);
    shade("right", (r.x + r.w) * 100, r.y * 100, (1 - r.x - r.w) * 100, r.h * 100);
    var readout = q("[data-readout]");
    if (readout) {
      var canvas = q("[data-canvas]");
      var pw = Math.round(r.w * (canvas.width || 0)), ph = Math.round(r.h * (canvas.height || 0));
      readout.textContent = pw + " × " + ph + " px · " + Math.round(r.w * 100) + "% × " + Math.round(r.h * 100) + "%";
    }
    syncInputs();
    updateStats();
  }

  function bindCrop() {
    var overlay = q("[data-overlay]");
    function point(e) {
      var r = overlay.getBoundingClientRect();
      return {
        x: MTH.clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1),
        y: MTH.clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1)
      };
    }
    overlay.addEventListener("pointerdown", function (e) {
      if (!state.pdf) return;
      var handle = e.target.closest("[data-h]");
      var box = e.target.closest("[data-box]");
      var p = point(e);
      var r = cur().rect;
      if (handle) state.drag = { type: "resize", h: handle.dataset.h, start: p, orig: cloneEntry(r) };
      else if (box) state.drag = { type: "move", start: p, orig: cloneEntry(r) };
      else {
        state.drag = { type: "create", start: p };
        cur().rect = { x: p.x, y: p.y, w: .001, h: .001 };
        paintCrop();
      }
      try { overlay.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    overlay.addEventListener("pointermove", function (e) {
      if (!state.drag) return;
      var p = point(e), d = state.drag, r;
      if (d.type === "move") {
        r = {
          x: MTH.clamp(d.orig.x + (p.x - d.start.x), 0, 1 - d.orig.w),
          y: MTH.clamp(d.orig.y + (p.y - d.start.y), 0, 1 - d.orig.h),
          w: d.orig.w, h: d.orig.h
        };
      } else if (d.type === "create") {
        var x1 = Math.min(d.start.x, p.x), y1 = Math.min(d.start.y, p.y);
        var x2 = Math.max(d.start.x, p.x), y2 = Math.max(d.start.y, p.y);
        r = { x: x1, y: y1, w: Math.max(.001, x2 - x1), h: Math.max(.001, y2 - y1) };
      } else {
        var o = d.orig;
        var left = o.x, top = o.y, right = o.x + o.w, bottom = o.y + o.h;
        if (d.h.indexOf("w") !== -1) left = MTH.clamp(p.x, 0, right - .02);
        if (d.h.indexOf("e") !== -1) right = MTH.clamp(p.x, left + .02, 1);
        if (d.h.indexOf("n") !== -1) top = MTH.clamp(p.y, 0, bottom - .02);
        if (d.h.indexOf("s") !== -1) bottom = MTH.clamp(p.y, top + .02, 1);
        r = { x: left, y: top, w: right - left, h: bottom - top };
      }
      cur().rect = r;
      paintCrop();
      e.preventDefault();
    });
    function end(e) {
      if (!state.drag) return;
      if (cur().rect.w < .02 || cur().rect.h < .02) cur().rect = { x: .05, y: .05, w: .9, h: .9 };
      state.drag = null;
      paintCrop(); renderPlan(); updateStats();
      try { overlay.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    overlay.addEventListener("pointerup", end);
    overlay.addEventListener("pointercancel", end);
  }

  /* ---------------------------------------------------------- insets ----- */
  var syncToken = 0;
  async function syncInputs() {
    if (!state.pdf) return;
    var token = ++syncToken;
    var g = await pageGeometry(state.page, cur());
    if (token !== syncToken) return;
    var r = cur().rect, u = state.unit;
    q("[data-unit]").value = u;
    q('[data-inset="left"]').value = fmt(toUnit(r.x * g.width, u, g.width), u === "%" ? 1 : 2);
    q('[data-inset="right"]').value = fmt(toUnit((1 - r.x - r.w) * g.width, u, g.width), u === "%" ? 1 : 2);
    q('[data-inset="top"]').value = fmt(toUnit(r.y * g.height, u, g.height), u === "%" ? 1 : 2);
    q('[data-inset="bottom"]').value = fmt(toUnit((1 - r.y - r.h) * g.height, u, g.height), u === "%" ? 1 : 2);

    var e = cur();
    q("[data-size]").value = e.sizeKey;
    q("[data-orient]").value = e.orientation || "auto";
    q("[data-fit]").value = e.fitMode || "fit";
    q("[data-out-unit]").value = state.outUnit;
    var custom = e.sizeKey === "custom";
    q("[data-custom-wrap]").hidden = !custom;
    if (custom) {
      q("[data-custom-w]").value = fmt(toUnit(e.custom[0], state.outUnit), 2);
      q("[data-custom-h]").value = fmt(toUnit(e.custom[1], state.outUnit), 2);
    }
    var size = targetPoints(e, g);
    q("[data-size-hint]").innerHTML = e.sizeKey === "source"
      ? "Output page equals the <strong>" + fmt(size[0], 1) + " × " + fmt(size[1], 1) + " pt</strong> crop box at 1:1 scale. Set a target size above to rescale or standardise this page."
      : "This page will be built at <strong>" + fmt(toUnit(size[0], state.outUnit), 1) + " × " + fmt(toUnit(size[1], state.outUnit), 1) + " " + state.outUnit.toUpperCase() + "</strong> (" +
        (e.fitMode === "fill" ? "fill and trim" : e.fitMode === "stretch" ? "stretch" : "fit proportionally") + ").";
  }

  async function applyInsets() {
    if (!state.pdf) return;
    var g = await pageGeometry(state.page, cur());
    var u = state.unit;
    function val(side) {
      var n = parseFloat(q('[data-inset="' + side + '"]').value);
      var dim = side === "left" || side === "right" ? g.width : g.height;
      return isFinite(n) && n >= 0 ? fromUnit(n, u, dim) / dim : 0;
    }
    var l = val("left"), t = val("top"), rt = val("right"), bt = val("bottom");
    var w = 1 - l - rt, h = 1 - t - bt;
    if (w < .02 || h < .02) {
      MTH.status("crop-status", "Those margins leave less than 2% of the page. Increase the crop area.", "warn");
      syncInputs(); return;
    }
    cur().rect = { x: l, y: t, w: w, h: h };
    paintCrop(); renderPlan(); updateStats();
    MTH.status("crop-status", "Page " + state.page + " margins updated.", "ok");
  }

  /* ------------------------------------------------------- auto-trim ---- */
  async function autoTrim(pages) {
    if (!state.pdf || !pages.length) return;
    var btn = q(pages.length === 1 ? "[data-autotrim]" : "[data-autotrim-all]");
    MTH.busy(btn, true);
    btn.dataset.busyText = "Scanning…";
    var trimCount = 0;
    try {
      for (var i = 0; i < pages.length; i++) {
        var n = pages[i], e = state.entries[n - 1];
        var g = await pageGeometry(n, e);
        MTH.status("crop-status", "Scanning page " + n + " of " + state.count + " for content margins…");
        var scale = Math.min(2, 1400 / Math.max(g.base.width, g.base.height));
        var vp = g.page.getViewport({ scale: scale, rotation: g.rot });
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        var ctx = canvas.getContext("2d", { alpha: false });
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await g.page.render({ canvasContext: ctx, viewport: vp, background: "#ffffff" }).promise;
        var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        var minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0, found = false;
        for (var y = 0; y < canvas.height; y += 2) {
          for (var x = 0; x < canvas.width; x += 2) {
            var idx = (y * canvas.width + x) * 4;
            if (data[idx] < 244 || data[idx + 1] < 244 || data[idx + 2] < 244) {
              found = true;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        canvas.width = 0; canvas.height = 0;
        if (!found) continue;
        var pad = 8;
        minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
        maxX = Math.min(vp.width, maxX + pad); maxY = Math.min(vp.height, maxY + pad);
        e.rect = {
          x: minX / vp.width, y: minY / vp.height,
          w: Math.max(.02, (maxX - minX) / vp.width),
          h: Math.max(.02, (maxY - minY) / vp.height)
        };
        trimCount++;
        if (i % 4 === 0) { MTH.progress("crop-prog", (i + 1) / pages.length, "Scanned " + (i + 1) + " of " + pages.length); await MTH.sleep(0); }
      }
      paintCrop(); renderPlan(); updateStats();
      MTH.progress("crop-prog", null);
      MTH.status("crop-status", trimCount
        ? "Auto-trimmed " + trimCount + " page" + (trimCount === 1 ? "" : "s") + ". Fine-tune any page with the handles or exact margins."
        : "No printable content was detected on the selected pages.", trimCount ? "ok" : "warn");
    } catch (e) {
      MTH.status("crop-status", MTH.friendlyError(e), "err");
      MTH.reportError(e, "crop-trim");
    } finally {
      MTH.busy(btn, false);
    }
  }

  /* ----------------------------------------------------------- batch ----- */
  function applyBatch() {
    var raw = q("[data-batch-range]").value.trim();
    if (!raw) { MTH.status("crop-status", "Enter a page range first, for example 2-5, 8.", "warn"); return; }
    var list;
    try { list = MTH.ranges(raw, state.count); }
    catch (e) { MTH.status("crop-status", e.message, "err"); return; }
    if (!list.length) { MTH.status("crop-status", "That range matched no pages.", "warn"); return; }
    var mode = q("[data-batch-mode]").value;
    var src = cur();
    var srcGeom = null;
    pageGeometry(state.page, src).then(function (g) {
      srcGeom = g;
      var ptInsets = {
        l: src.rect.x * g.width,
        t: src.rect.y * g.height,
        r: (1 - src.rect.x - src.rect.w) * g.width,
        b: (1 - src.rect.y - src.rect.h) * g.height
      };
      list.forEach(function (idx) {
        var e = state.entries[idx];
        if (mode === "ratio") { e.rect = cloneEntry(src.rect); }
        else if (mode === "insets") {
          e._pendingInsets = ptInsets;
        } else {
          e.rect = cloneEntry(src.rect);
          e.sizeKey = src.sizeKey; e.orientation = src.orientation;
          e.fitMode = src.fitMode; e.custom = src.custom.slice();
          e.rotate = src.rotate;
        }
      });
      return resolvePendingInsets();
    }).then(function () {
      paintCrop(); renderPlan(); updateStats();
      MTH.status("crop-status", "Updated " + list.length + " page" + (list.length === 1 ? "" : "s") + ".", "ok");
    }).catch(function (e) { MTH.status("crop-status", MTH.friendlyError(e), "err"); });
  }

  async function resolvePendingInsets() {
    for (var i = 0; i < state.entries.length; i++) {
      var e = state.entries[i];
      if (!e._pendingInsets) continue;
      var g = await pageGeometry(i + 1, e);
      var ins = e._pendingInsets;
      var l = MTH.clamp(ins.l / g.width, 0, .96);
      var t = MTH.clamp(ins.t / g.height, 0, .96);
      var r = MTH.clamp(ins.r / g.width, 0, 1 - l - .02);
      var b = MTH.clamp(ins.b / g.height, 0, 1 - t - .02);
      var w = 1 - l - r, h = 1 - t - b;
      if (w >= .02 && h >= .02) e.rect = { x: l, y: t, w: w, h: h };
      delete e._pendingInsets;
    }
  }

  /* ------------------------------------------------------------- plan ---- */
  function syncAll() { syncInputs(); paintCrop(); renderPlan(); updateStats(); }

  function renderPlan() {
    var host = q("[data-plan]");
    if (!host || !state.pdf) return;
    var u = state.unit, ou = state.outUnit;
    host.innerHTML = state.order.map(function (idx, pos) {
      var e = state.entries[idx];
      var n = idx + 1;
      var active = n === state.page;
      var g = null;
      // Geometry is async; render cached values synchronously from page dimensions.
      var meta = state.geoCache && state.geoCache[n];
      var g = meta ? visibleDims(meta, e.rotate) : null;
      var cw = g ? (u === "%" ? e.rect.w * 100 : toUnit(e.rect.w * g.w, u)) : 0;
      var ch = g ? (u === "%" ? e.rect.h * 100 : toUnit(e.rect.h * g.h, u)) : 0;
      var tp = g ? targetPointsCached(e, g) : [0, 0];
      var dims = g ? fmt(cw, u === "%" ? 0 : 1) + " × " + fmt(ch, u === "%" ? 0 : 1) + " " + u : "—";
      var out = g ? fmt(toUnit(tp[0], ou), 1) + " × " + fmt(toUnit(tp[1], ou), 1) + " " + ou : "—";
      return '<tr class="' + (active ? "is-active" : "") + '" data-pick="' + n + '">' +
        '<td class="num">' + (pos + 1) + "</td>" +
        '<td><input type="checkbox" data-row-include="' + n + '"' + (e.include !== false ? " checked" : "") + ' aria-label="Include page ' + n + '"></td>' +
        '<td data-plan-crop>' + dims + "</td>" +
        '<td data-plan-out>' + out + "</td>" +
        '<td>' + (e.rotate ? e.rotate + "°" : "—") + "</td>" +
        '<td><div class="row" style="gap:2px;flex-wrap:nowrap">' +
          '<button class="icon-btn icon-btn--sm" data-move="up" data-row="' + pos + '" title="Move earlier" aria-label="Move page ' + n + ' earlier"' + (pos === 0 ? " disabled" : "") + ">" + MTH.ui.icon("up", "", 12) + "</button>" +
          '<button class="icon-btn icon-btn--sm" data-move="down" data-row="' + pos + '" title="Move later" aria-label="Move page ' + n + ' later"' + (pos === state.order.length - 1 ? " disabled" : "") + ">" + MTH.ui.icon("down", "", 12) + "</button>" +
        "</div></td>" +
      "</tr>";
    }).join("");
  }

  function visibleDims(meta, extraRot) {
    var rot = (((meta.rot || 0) + (extraRot || 0)) % 360 + 360) % 360;
    return rot % 180 === 0 ? { w: meta.w, h: meta.h } : { w: meta.h, h: meta.w };
  }
  function targetPointsCached(e, g) {
    if (e.sizeKey === "source") return [e.rect.w * g.w, e.rect.h * g.h];
    var out = e.sizeKey === "custom" ? e.custom.slice() : (SIZES[e.sizeKey] || SIZES.a4).slice();
    if (e.orientation === "portrait" && out[0] > out[1]) out.reverse();
    if (e.orientation === "landscape" && out[0] < out[1]) out.reverse();
    return out;
  }

  async function cacheGeometry() {
    if (!state.pdf) return;
    var cache = {};
    for (var i = 1; i <= state.count; i++) {
      var p = await state.pdf.getPage(i);
      var base = p.getViewport({ scale: 1, rotation: 0 });
      cache[i] = { w: base.width, h: base.height, rot: ((p.rotate || 0) % 360 + 360) % 360 };
    }
    state.geoCache = cache;
    renderPlan();
  }

  function bindPlan() {
    var host = q("[data-plan]");
    host.addEventListener("click", function (e) {
      var mv = e.target.closest("[data-move]");
      if (mv) {
        e.stopPropagation();
        var pos = Number(mv.dataset.row), dir = mv.dataset.move === "up" ? -1 : 1;
        var to = pos + dir;
        if (to < 0 || to >= state.order.length) return;
        var tmp = state.order[pos]; state.order[pos] = state.order[to]; state.order[to] = tmp;
        renderPlan(); updateStats();
        return;
      }
      var inc = e.target.closest("[data-row-include]");
      if (inc) {
        e.stopPropagation();
        state.entries[Number(inc.dataset.rowInclude) - 1].include = inc.checked;
        renderPlan(); updateStats();
        return;
      }
      var row = e.target.closest("[data-pick]");
      if (row) selectPage(Number(row.dataset.pick));
    });
  }

  function updateStats() {
    var stats = q("[data-stats]");
    if (!stats) return;
    var included = state.order.filter(function (idx) { return state.entries[idx].include !== false; }).length;
    var custom = state.entries.filter(function (e) {
      return e.sizeKey !== "source" || e.rotate || e.rect.x || e.rect.y || e.rect.w < 1 || e.rect.h < 1;
    }).length;
    stats.innerHTML =
      MTH.ui.stat("Pages", state.count || "—") +
      MTH.ui.stat("Included", included || "—") +
      MTH.ui.stat("Customised", custom) +
      MTH.ui.stat("Margin unit", state.unit.toUpperCase()) +
      MTH.ui.stat("Input size", state.file ? MTH.fmtBytes(state.file.size) : "—");
    var run = q("[data-run]");
    if (run) run.disabled = state.busy || !state.file || !included;
  }

  function resetOutput() {
    state.output = null;
    var host = stage() && stage().querySelector("[data-result]");
    if (host) host.innerHTML = "";
  }

  /* -------------------------------------------------------- vector build - */
  function drawEmbedded(embedded, bw, bh, tw, th, rot, fitMode) {
    if (embedded.width < 1 || embedded.height < 1 || bw < 1 || bh < 1) {
      throw new Error("A crop region is too small. Make it larger and try again.");
    }
    var rotN = ((rot % 360) + 360) % 360;
    var visW = rotN % 180 === 0 ? bw : bh;
    var visH = rotN % 180 === 0 ? bh : bw;
    var sx, sy;
    if (fitMode === "stretch") {
      sx = tw / visW; sy = th / visH;
    } else {
      var s = fitMode === "fill" ? Math.max(tw / visW, th / visH) : Math.min(tw / visW, th / visH);
      sx = s; sy = s;
    }
    var vW = visW * sx, vH = visH * sy;
    var ox = (tw - vW) / 2, oy = (th - vH) / 2;
    var lsx = rotN % 180 === 0 ? sx : sy;
    var lsy = rotN % 180 === 0 ? sy : sx;
    var x, y;
    if (rotN === 90) { x = ox; y = oy + vH; }
    else if (rotN === 180) { x = ox + vW; y = oy + vH; }
    else if (rotN === 270) { x = ox + vW; y = oy; }
    else { x = ox; y = oy; }
    var opts = { x: x, y: y, xScale: lsx, yScale: lsy };
    if (rotN) opts.rotate = PDFLib.degrees(360 - rotN);
    embedded.drawPage(opts);
  }

  async function run() {
    if (state.busy || !state.file || !state.pdf) return;
    var included = state.order.filter(function (idx) { return state.entries[idx].include !== false; });
    if (!included.length) { MTH.status("crop-status", "Include at least one page.", "warn"); return; }
    var btn = q("[data-run]");
    state.busy = true;
    btn.dataset.busyText = "Building…";
    MTH.busy(btn, true);
    resetOutput();
    MTH.progress("crop-prog", 0, "Opening the document…");
    try {
      var lib = await MTH.pdf.openLib(state.file);
      var libPages = lib.getPages();
      var out = await PDFLib.PDFDocument.create();
      out.setProducer("MULTI TOOL HUB");
      out.setCreator("MULTI TOOL HUB \u00B7 local per-page crop");
      try { out.setTitle(MTH.baseName(state.file.name)); } catch (e) {}
      var sizes = [];

      for (var i = 0; i < included.length; i++) {
        var idx = included[i];
        var entry = state.entries[idx];
        var g = await pageGeometry(idx + 1, entry);
        var libPage = libPages[idx];
        if (!libPage) throw new Error("Source page " + (idx + 1) + " is missing.");

        var x1 = entry.rect.x * g.width, y1 = entry.rect.y * g.height;
        var x2 = (entry.rect.x + entry.rect.w) * g.width, y2 = (entry.rect.y + entry.rect.h) * g.height;
        var a = g.vis.convertToPdfPoint(x1, y1);
        var b = g.vis.convertToPdfPoint(x2, y2);
        var box = {
          left: MTH.clamp(Math.min(a[0], b[0]), 0, libPage.getWidth()),
          bottom: MTH.clamp(Math.min(a[1], b[1]), 0, libPage.getHeight()),
          right: MTH.clamp(Math.max(a[0], b[0]), 0, libPage.getWidth()),
          top: MTH.clamp(Math.max(a[1], b[1]), 0, libPage.getHeight())
        };
        if (box.right - box.left < 2 || box.top - box.bottom < 2) {
          throw new Error("The crop box on page " + (idx + 1) + " is too small. Enlarge it and try again.");
        }
        var tp = targetPoints(entry, g);
        if (tp[0] < 10 || tp[1] < 10 || tp[0] > 14400 || tp[1] > 14400) {
          throw new Error("Page " + (idx + 1) + " has an invalid output size. Use dimensions between 10 pt and 14400 pt.");
        }
        var dest = out.addPage([tp[0], tp[1]]);
        var embedded = await out.embedPage(libPage, box);
        drawEmbedded(embedded, box.right - box.left, box.top - box.bottom, tp[0], tp[1], g.rot, entry.sizeKey === "source" ? "stretch" : entry.fitMode || "fit");
        sizes.push(tp);

        if (i % 3 === 0 || i === included.length - 1) {
          MTH.progress("crop-prog", (i + 1) / included.length, "Built " + (i + 1) + " of " + included.length + " pages");
          await MTH.sleep(0);
        }
      }
      var bytes = await out.save({ useObjectStreams: true, addDefaultPage: false });
      var name = MTH.baseName(state.file.name) + "-cropped.pdf";
      var blob = new Blob([bytes], { type: "application/pdf" });
      state.output = { blob: blob, name: name };
      MTH.progress("crop-prog", 1, "Complete");
      MTH.download(blob, name, "application/pdf");
      MTH.status("crop-status", "Ready: " + name + " · " + included.length + " page" + (included.length === 1 ? "" : "s") + " · " + MTH.fmtBytes(blob.size) + ".", "ok");
      stage().querySelector("[data-result]").innerHTML = MTH.tool.resultPanel({
        title: "Cropped PDF is ready",
        meta: included.length + " page" + (included.length === 1 ? "" : "s") + " built with per-page crops and sizes \u00B7 " + MTH.fmtBytes(blob.size),
        buttons: '<button class="btn btn--sm" data-download-result>' + MTH.ui.icon("download") + "Download again</button>"
      });
      stage().querySelector("[data-download-result]").addEventListener("click", function () {
        if (state.output) MTH.download(state.output.blob, state.output.name, "application/pdf");
      });
      MTH.toast("PDF cropped", "ok");
    } catch (e) {
      MTH.progress("crop-prog", null);
      MTH.status("crop-status", MTH.friendlyError(e), "err");
      MTH.reportError(e, "crop");
    } finally {
      state.busy = false;
      MTH.busy(btn, false);
      updateStats();
    }
  }

  function init() {
    shell();
    bindPlan();
    window.addEventListener("resize", MTH.debounce(function () { if (state.pdf) { renderPage(); cacheGeometry(); } }, 160));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
