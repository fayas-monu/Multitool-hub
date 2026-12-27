/* ==========================================================================
   MULTI TOOL HUB v7 — corporate shell, credits, navigation, assistant launcher
   Loaded last on every canonical page. No decorative motion or 3D effects.
   ========================================================================== */
(function () {
  "use strict";
  var MTH = window.MTH;
  if (!MTH) return;
  var CREDIT = "\u00A9 2026 MULTI TOOL HUB \u00B7 Developed by chank!nd3 p4d4y41! | Fayas monu";
  MTH.version = "7.0";
  MTH.credit = CREDIT;

  var inSub = /\/tools\/|\/legal\//.test(location.pathname.replace(/\\/g, "/"));
  var base = inSub ? "../" : "";
  function href(p) { return base + p; }
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }
  function icon(name, size) {
    try { return MTH.ui.icon(name, "", size || 15); } catch (e) { return ""; }
  }

  /* ---------- logo lockup ---------- */
  function fixLogo() {
    document.querySelectorAll("svg.brand-mark").forEach(function (svg) {
      var span = document.createElement("span");
      span.className = "brand-mark brand-mark--v7";
      span.setAttribute("role", "img");
      span.setAttribute("aria-label", "MTH");
      span.textContent = "MTH";
      if (svg.parentNode) svg.parentNode.replaceChild(span, svg);
    });
    document.querySelectorAll(".brand-mark:not(.brand-mark--v7)").forEach(function (el) {
      el.classList.add("brand-mark--v7");
      el.textContent = "MTH";
    });
    document.querySelectorAll(".brand-tag").forEach(function (el) {
      el.textContent = "Local-first utility suite";
    });
  }

  /* ---------- navigation / header ---------- */
  function fixNav() {
    document.querySelectorAll(".header-nav a, .mobile-nav a, .footer-col a").forEach(function (a) {
      var h = a.getAttribute("href") || "";
      if (/After Hours/i.test(a.textContent) || /^(\.\.\/)?entertainment\.html$|#focus$/.test(h)) {
        if (/#focus/.test(h)) a.setAttribute("href", href("entertainment.html"));
        var arrow = a.querySelector("span[aria-hidden]");
        a.textContent = "Recess";
        if (arrow) a.appendChild(arrow);
      }
    });
    var actions = document.querySelector(".header-actions");
    if (actions && !actions.querySelector("[data-ai-open]")) {
      var ai = document.createElement("button");
      ai.type = "button";
      ai.className = "header-ai-btn";
      ai.setAttribute("data-ai-open", "");
      ai.setAttribute("aria-label", "Open Hub Assistant");
      ai.innerHTML = icon("spark", 14) + '<span class="ai-label">Assistant</span>';
      actions.insertBefore(ai, actions.firstChild);
    }
    var nav = document.querySelector(".footer-col");
    if (nav && !nav.querySelector('a[href$="entertainment.html"]')) {
      var link = document.createElement("a");
      link.href = href("entertainment.html");
      link.textContent = "Recess";
      nav.appendChild(link);
    }
  }

  /* ---------- credits / version ---------- */
  function fixCredits() {
    document.querySelectorAll(".credit, [data-credit-copy]").forEach(function (el) {
      el.textContent = CREDIT;
      el.setAttribute("data-credit-copy", "");
      el.setAttribute("title", "Copy developer credit");
    });
    var walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var v = node.nodeValue || "";
      if (/Fayaz Mon\.?|Unique Hacker|FAYAS MONU|chank!nd3/i.test(v) && v.indexOf("chank!nd3 p4d4y41! | Fayas monu") === -1) {
        if (v.length < 180) node.nodeValue = CREDIT;
      }
    });
    document.querySelectorAll(".footer-meta").forEach(function (el) {
      el.textContent = "Static build \u00B7 v" + MTH.version + " \u00B7 2026";
    });
  }

  /* ---------- dynamic counts ---------- */
  function fixCounts() {
    var n = (MTH.tools || []).length;
    document.querySelectorAll("[data-total-tools]").forEach(function (el) { el.textContent = n; });
    document.querySelectorAll('input[data-search]').forEach(function (input) {
      input.setAttribute("placeholder", "Search " + n + " tools \u2014 try \u201cmerge pdf\u201d");
    });
    document.querySelectorAll("[data-total-workspaces]").forEach(function (el) { el.textContent = (MTH.categories || []).length; });
  }

  /* ---------- AI launcher ---------- */
  function openAssistant(seed) {
    if (window.MTHAssistant && window.MTHAssistant.open) {
      window.MTHAssistant.open(seed);
      return true;
    }
    window.dispatchEvent(new CustomEvent("mth:ai-open", { detail: { seed: seed || "" } }));
    return false;
  }
  window.MTHOpenAssistant = openAssistant;

  document.addEventListener("click", function (e) {
    var open = e.target.closest("[data-ai-open]");
    if (open) {
      e.preventDefault();
      openAssistant(open.getAttribute("data-ai-prompt") || open.getAttribute("data-ai-seed") || "");
      return;
    }
    var prompt = e.target.closest("[data-ai-prompt]");
    if (prompt) {
      e.preventDefault();
      openAssistant(prompt.getAttribute("data-ai-prompt") || "");
    }
  });

  /* ---------- misc polish ---------- */
  function polish() {
    document.documentElement.setAttribute("data-v7", "1");
    function syncThemeColor() {
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
        m.setAttribute("content", dark ? "#0d131b" : "#143a5a");
      });
    }
    syncThemeColor();
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      b.addEventListener("click", function () { setTimeout(syncThemeColor, 30); });
    });
  }

  function init() {
    fixLogo();
    fixNav();
    fixCredits();
    fixCounts();
    polish();
    var mo = new MutationObserver(function () {
      if (document.querySelector("svg.brand-mark, .brand-mark:not(.brand-mark--v7)")) fixLogo();
      if (document.querySelector(".credit:not([data-v7-fixed])")) {
        document.querySelectorAll(".credit").forEach(function (el) { el.setAttribute("data-v7-fixed", "1"); });
        fixCredits();
      }
    });
    try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }

  ready(init);
})();
