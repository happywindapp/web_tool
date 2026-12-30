// Standalone, dependency-free viewer code embedded inside exported interactive HTML files.
// Never put the literal script opening tag anywhere in this file (build enforces that rule).
const InteractiveHtmlViewer = (() => {
  function __dgViewerMain() {
    const rawEl = document.getElementById("dg-data");
    if (!rawEl) return;
    let data;
    try { data = JSON.parse(rawEl.textContent || "{}"); } catch { return; }
    const views = Array.isArray(data.views) ? data.views : [];
    const L = data.labels || {};
    const stage = document.getElementById("stage");
    const viewEl = document.getElementById("view");
    const selView = document.getElementById("selView");
    const btnBack = document.getElementById("btnBack");
    const zPct = document.getElementById("zPct");
    const btnIso = document.getElementById("btnIso");
    const sBar = document.getElementById("sBar");
    const sIn = document.getElementById("sIn");
    const sCnt = document.getElementById("sCnt");
    const tip = document.getElementById("tip");
    const srcPanel = document.getElementById("srcPanel");
    const srcPre = document.getElementById("srcPre");
    const btnSrc = document.getElementById("btnSrc");

    let curIdx = 0, drillStack = [], focusMode = false;
    let s = 1, tx = 0, ty = 0, drag = null, pinch = null, downPos = null;
    let searchItems = [], searchHits = [], hitIdx = -1;
    const touches = new Map();
    const DROP_TAGS = "script,iframe,frame,frameset,object,embed,link,meta,base,form,input,button,textarea,audio,video,animate,animateMotion,animateTransform,set,discard,handler,listener";
    const URL_ATTR = /^(?:href|xlink:href|src|action|formaction)$/i;
    const SAFE_URL = /^(?:#|data:image\/(?:png|jpe?g|gif|webp|svg\+xml)[;,])/i;
    const BAD_VAL = /(?:java|vb)script:|data:text\/html/i;

    function parseSafeSvg(svgStr) {
      const cleaned = String(svgStr || "").replace(/^\s*<\?xml[^>]*>/i, "").replace(/^\s*<!DOCTYPE[^>]*>/i, "");
      const doc = new DOMParser().parseFromString(cleaned, "image/svg+xml");
      let root = doc.documentElement;
      if (!root || root.localName.toLowerCase() !== "svg") {
        const htmlDoc = new DOMParser().parseFromString(cleaned, "text/html");
        root = htmlDoc.querySelector("svg");
      }
      if (!root) return null;
      root.querySelectorAll(DROP_TAGS).forEach(n => n.remove());
      for (const el of [root, ...root.querySelectorAll("*")]) {
        for (const a of [...el.attributes]) {
          const val = a.value.replace(/[\s\0-\x1f]+/g, "");
          if (/^on|^ping$/i.test(a.name) || (URL_ATTR.test(a.name) && !SAFE_URL.test(a.value.trim())) || BAD_VAL.test(val)) {
            el.removeAttribute(a.name);
          }
        }
      }
      return document.importNode(root, true);
    }

    const curSvg = () => stage.querySelector("svg");
    const applyTf = () => {
      stage.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + s + ")";
      zPct.textContent = Math.round(s * 100) + "%";
    };
    function zoomAt(f, cx, cy) {
      const ns = Math.min(20, Math.max(0.05, s * f));
      tx = cx - (cx - tx) * ns / s;
      ty = cy - (cy - ty) * ns / s;
      s = ns;
      applyTf();
    }
    function fit() {
      const r = viewEl.getBoundingClientRect(), w = stage.offsetWidth, h = stage.offsetHeight;
      if (!w || !h || !r.width || !r.height) return;
      s = Math.max(0.05, Math.min((r.width - 32) / w, (r.height - 32) / h));
      tx = (r.width - w * s) / 2;
      ty = Math.max(12, (r.height - h * s) / 2);
      applyTf();
    }
    function focusBox(bx, by, bw, bh) {
      const r = viewEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fs = Math.min((r.width * 0.65) / Math.max(bw, 40), (r.height * 0.65) / Math.max(bh, 40));
      s = Math.min(2.5, Math.max(0.6, fs));
      tx = r.width / 2 - (bx + bw / 2) * s;
      ty = r.height / 2 - (by + bh / 2) * s;
      applyTf();
    }
    const midZoom = f => { const r = viewEl.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2); };

    function indexSearch() {
      const svg = curSvg();
      searchItems = [];
      if (!svg) return;
      const seen = new Set();
      const add = (el, txt) => {
        const label = String(txt || "").replace(/\s+/g, " ").trim();
        if (!label || seen.has(el)) return;
        seen.add(el);
        searchItems.push({ el, lo: label.toLowerCase() });
      };
      const nodes = svg.querySelectorAll("g.node");
      if (nodes.length) {
        nodes.forEach(g => add(g, g.textContent));
        svg.querySelectorAll("g.cluster").forEach(g => { const t = g.querySelector(":scope > text"); if (t) add(g, t.textContent); });
        return;
      }
      const mmd = svg.querySelectorAll("g.node, g.cluster, g.actor, g[id^='entity-'], g.classGroup");
      if (mmd.length) { mmd.forEach(g => add(g, g.textContent)); return; }
      svg.querySelectorAll("text, foreignObject").forEach(el => {
        if (el.localName === "text" && el.closest("foreignObject")) return;
        add(el.closest("g") || el, el.textContent);
      });
    }
    const clearHits = () => curSvg()?.querySelectorAll(".nav-hit").forEach(e => e.classList.remove("nav-hit"));
    function jumpHit(idx) {
      clearHits();
      if (!searchHits.length) { sCnt.textContent = sIn.value.trim() ? (L.noHit || "0") : ""; return; }
      hitIdx = ((idx % searchHits.length) + searchHits.length) % searchHits.length;
      const el = searchHits[hitIdx].el;
      el.classList.add("nav-hit");
      const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
      focusBox((er.left - sr.left) / s, (er.top - sr.top) / s, er.width / s, er.height / s);
      sCnt.textContent = (hitIdx + 1) + "/" + searchHits.length;
    }
    function runSearch() {
      const q = sIn.value.trim().toLowerCase();
      if (!searchItems.length) indexSearch();
      searchHits = q ? searchItems.filter(it => it.lo.includes(q)) : [];
      hitIdx = -1;
      if (searchHits.length) jumpHit(0);
      else { clearHits(); sCnt.textContent = q ? (L.noHit || "0") : ""; }
    }

    const gvTitle = g => (g.querySelector(":scope > title")?.textContent || "").trim();
    const gvKey = str => str.split(":")[0].trim();
    function clearFocus() {
      const svg = curSvg();
      if (!svg) return;
      svg.classList.remove("focus-on");
      svg.querySelectorAll(".keep").forEach(e => e.classList.remove("keep"));
    }
    function isolateNode(nodeG) {
      const svg = curSvg();
      if (!svg || !nodeG) return false;
      clearFocus();
      const id = gvTitle(nodeG);
      if (id) {
        const keep = new Set([id]), edges = [];
        svg.querySelectorAll("g.edge").forEach(eg => {
          const m = /^(.+?)\s*(?:->|--)\s*(.+)$/.exec(gvTitle(eg));
          if (!m) return;
          const a = gvKey(m[1]), b = gvKey(m[2]);
          if (a === id || b === id) { keep.add(a); keep.add(b); edges.push(eg); }
        });
        svg.classList.add("focus-on");
        svg.querySelectorAll("g.node").forEach(g => { if (keep.has(gvTitle(g))) g.classList.add("keep"); });
        edges.forEach(eg => eg.classList.add("keep"));
        return true;
      }
      const root = svg.getScreenCTM()?.inverse();
      if (!root) return false;
      const toRoot = el => root.multiply(el.getScreenCTM());
      const boxes = [...svg.querySelectorAll("g.node, g.cluster, g.statediagram-cluster")].map(el => {
        const b = el.getBBox(), m = toRoot(el);
        const p = new DOMPoint(b.x, b.y).matrixTransform(m), q = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(m);
        return { el, x1: p.x, y1: p.y, x2: q.x, y2: q.y, frame: !el.classList.contains("node") };
      });
      const dist = (b, p) => {
        const dx = Math.max(b.x1 - p.x, 0, p.x - b.x2), dy = Math.max(b.y1 - p.y, 0, p.y - b.y2);
        return dx || dy || !b.frame ? Math.hypot(dx, dy) : Math.min(p.x - b.x1, b.x2 - p.x, p.y - b.y1, b.y2 - p.y);
      };
      const touched = p => boxes.reduce((best, b) => { const d = dist(b, p); return d < best.d ? { el: b.el, d } : best; }, { el: null, d: Infinity }).el;
      const keep = new Set([nodeG]);
      svg.querySelectorAll("[data-edge]").forEach(edge => {
        const path = edge.localName === "path" ? edge : edge.querySelector("path");
        if (!path || typeof path.getTotalLength !== "function") return;
        const m = toRoot(path), ends = [0, path.getTotalLength()].map(len => touched(path.getPointAtLength(len).matrixTransform(m)));
        if (!ends.includes(nodeG)) return;
        ends.forEach(el => { if (el) keep.add(el); });
        keep.add(edge);
        svg.querySelectorAll("g.edgeLabel [data-id]").forEach(l => {
          if (l.dataset.id === (edge.dataset.id || "")) keep.add(l.closest("g.edgeLabel"));
        });
      });
      svg.classList.add("focus-on");
      keep.forEach(el => el.classList.add("keep"));
      return true;
    }

    function updateBack() { btnBack.hidden = !drillStack.length; }
    function showView(idx, fromDrill = false) {
      if (idx < 0 || idx >= views.length) return;
      if (!fromDrill && idx !== curIdx) drillStack = [];
      curIdx = idx;
      if (selView) selView.value = String(idx);
      const v = views[idx];
      const svg = parseSafeSvg(v.svg);
      stage.replaceChildren();
      if (svg) {
        const vb = svg.viewBox?.baseVal;
        if (vb && vb.width) { svg.setAttribute("width", String(vb.width)); svg.setAttribute("height", String(vb.height)); }
        svg.style.maxWidth = "none";
        stage.append(svg);
        const drills = v.drillMap || {};
        Object.keys(drills).forEach(uid => {
          const el = svg.querySelector("#sz_" + CSS.escape(uid));
          if (el) el.classList.add("drillable");
        });
      }
      viewEl.style.backgroundColor = v.bg || "#ffffff";
      searchItems = []; searchHits = []; hitIdx = -1;
      clearFocus();
      updateBack();
      requestAnimationFrame(() => { fit(); if (!sBar.hidden) runSearch(); });
    }

    function drillInto(uid) {
      const target = views[curIdx]?.drillMap?.[uid];
      if (!target) return false;
      const ti = views.findIndex(x => x.id === target.id);
      if (ti < 0 || ti === curIdx) return false;
      drillStack.push(curIdx);
      showView(ti, true);
      return true;
    }

    const spread = () => {
      const list = [...touches.values()], r = viewEl.getBoundingClientRect();
      const a = list[0], b = list[1];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top };
    };
    const seat = () => {
      const [t] = touches.values();
      drag = t ? { dx: t.x - tx, dy: t.y - ty } : null;
      pinch = touches.size === 2 ? spread() : null;
    };

    viewEl.addEventListener("wheel", e => {
      e.preventDefault();
      const r = viewEl.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    viewEl.addEventListener("pointerdown", e => {
      if (e.button || sBar.contains(e.target)) return;
      downPos = { x: e.clientX, y: e.clientY };
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      seat();
      viewEl.setPointerCapture(e.pointerId);
      viewEl.classList.add("grab");
    });
    // Pointer capture makes #view the target of clicks, so the element is looked up under the pointer.
    const under = (e, sel) => document.elementsFromPoint(e.clientX, e.clientY).map(n => stage.contains(n) && n.closest(sel)).find(n => n && stage.contains(n)) || null;
    viewEl.addEventListener("pointermove", e => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch) {
          const p = spread();
          tx += p.cx - pinch.cx; ty += p.cy - pinch.cy;
          zoomAt(p.d / Math.max(1, pinch.d), p.cx, p.cy);
          pinch = p;
        } else if (drag && touches.size === 1) {
          tx = e.clientX - drag.dx; ty = e.clientY - drag.dy;
          applyTf();
        }
        tip.hidden = true;
        return;
      }
      const el = under(e, "[xlink\\:title], [title], g.node, a");
      const rawTip = el && (el.getAttribute("xlink:title") || el.getAttribute("data-tip") || el.getAttribute("title") || el.querySelector?.(":scope > title")?.textContent);
      const txt = String(rawTip || "").trim();
      if (!txt) { tip.hidden = true; return; }
      tip.textContent = txt;
      tip.hidden = false;
      const vr = viewEl.getBoundingClientRect();
      const left = Math.min(vr.width - 260, Math.max(8, e.clientX - vr.left + 12));
      const top = Math.min(vr.height - 60, Math.max(8, e.clientY - vr.top + 14));
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    });
    const stopPtr = e => { touches.delete(e.pointerId); seat(); if (!touches.size) viewEl.classList.remove("grab"); };
    viewEl.addEventListener("pointerup", stopPtr);
    viewEl.addEventListener("pointercancel", stopPtr);
    viewEl.addEventListener("pointerleave", () => { tip.hidden = true; });

    viewEl.addEventListener("click", e => {
      if (sBar.contains(e.target)) return;
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const nodeG = under(e, "g.node");
      if (e.ctrlKey && nodeG && /^sz_/.test(nodeG.id) && drillInto(nodeG.id.slice(3))) return;
      if (focusMode || e.altKey) {
        if (!nodeG || !isolateNode(nodeG)) clearFocus();
      }
    });
    viewEl.addEventListener("dblclick", e => {
      if (sBar.contains(e.target)) return;
      const sz = under(e, "g.drillable");
      if (sz && drillInto(sz.id.slice(3))) e.preventDefault();
    });

    if (selView && views.length > 1) {
      views.forEach((v, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        opt.textContent = v.label || ("View " + (i + 1));
        selView.append(opt);
      });
      selView.hidden = false;
      selView.onchange = () => showView(+selView.value, false);
    }
    btnBack.onclick = () => { if (drillStack.length) showView(drillStack.pop(), true); };
    document.getElementById("zIn").onclick = () => midZoom(1.25);
    document.getElementById("zOut").onclick = () => midZoom(0.8);
    zPct.onclick = () => { const r = viewEl.getBoundingClientRect(); zoomAt(1 / s, r.width / 2, r.height / 2); };
    document.getElementById("zFit").onclick = fit;
    btnIso.onclick = () => {
      focusMode = !focusMode;
      btnIso.classList.toggle("on", focusMode);
      btnIso.setAttribute("aria-pressed", String(focusMode));
      if (!focusMode) clearFocus();
    };
    document.getElementById("btnFind").onclick = () => {
      sBar.hidden = !sBar.hidden;
      if (!sBar.hidden) { indexSearch(); sIn.focus(); sIn.select(); runSearch(); } else clearHits();
    };
    sIn.oninput = runSearch;
    document.getElementById("sPrev").onclick = () => jumpHit(hitIdx - 1);
    document.getElementById("sNext").onclick = () => jumpHit(hitIdx + 1);
    document.getElementById("sClose").onclick = () => { sBar.hidden = true; clearHits(); };
    sIn.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); sBar.hidden = true; clearHits(); }
      else if (e.key === "Enter") { e.preventDefault(); jumpHit(hitIdx + (e.shiftKey ? -1 : 1)); }
    });
    if (btnSrc && data.source) {
      btnSrc.hidden = false;
      srcPre.textContent = data.source;
      btnSrc.onclick = () => { srcPanel.hidden = !srcPanel.hidden; };
      document.getElementById("srcClose").onclick = () => { srcPanel.hidden = true; };
    }
    document.addEventListener("keydown", e => {
      if (document.activeElement === sIn) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault(); sBar.hidden = false; indexSearch(); sIn.focus(); sIn.select(); runSearch(); return;
      }
      if (e.key === "Escape") { sBar.hidden = true; clearHits(); clearFocus(); if (srcPanel) srcPanel.hidden = true; }
      else if (e.key === "+" || e.key === "=") midZoom(1.25);
      else if (e.key === "-") midZoom(0.8);
      else if (e.key === "0") fit();
      else if (e.key === "1") { const r = viewEl.getBoundingClientRect(); zoomAt(1 / s, r.width / 2, r.height / 2); }
    });
    window.addEventListener("resize", fit);
    if (views.length) showView(0, false);
  }

  function source() {
    return "(" + __dgViewerMain.toString() + ")();";
  }

  return { source };
})();
if (typeof module !== "undefined") module.exports = { InteractiveHtmlViewer };
