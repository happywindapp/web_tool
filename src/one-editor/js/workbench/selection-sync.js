// Two-way selection highlight sync between linked views (View 1 ⇄ View 2): uses CM6 decorations for editors and CSS Custom Highlight API for preview DOM so neither side loses focus or its native selection.
const SelectionSync = (() => {
  // BIG: whole-doc scans per selection change cost ~10 ms/MB, so very large linked tabs are not synced.
  const MAX_LEN = 5000, HL_NAME = "oe-sync-sel", BIG = 1e6, DELAY = 60;
  let setEff = null, field = null, ext = null;
  let domHits = [], svgHits = [], htmlFrames = [];
  let selTimer = null, edTimer = null;

  function extension() {
    if (ext) return ext;
    const { StateField, StateEffect } = CM.state, { Decoration, EditorView } = CM.view;
    setEff = StateEffect.define();
    const mark = Decoration.mark({ class: "cm-sync-sel" });
    field = StateField.define({
      create: () => Decoration.none,
      update(set, tr) {
        set = set.map(tr.changes);
        for (const e of tr.effects) {
          if (!e.is(setEff)) continue;
          const r = e.value;
          set = r && r[1] > r[0] ? Decoration.set([mark.range(r[0], r[1])]) : Decoration.none;
        }
        return set;
      },
      provide: f => EditorView.decorations.from(f),
    });
    return ext = CM.state.Prec.low(field);
  }

  function areLinked(a, b, ga, gb) {
    if (!a || !b || a.id === b.id) return false;
    const ra = Docs.root(a), rb = Docs.root(b);
    if (ra.id === rb.id) return true;
    if (a.kind === "output" && a.link?.src === rb.id) return true;
    if (b.kind === "output" && b.link?.src === ra.id) return true;
    if (a.kind === "output" && b.kind === "output" && a.link?.src && a.link.src === b.link?.src) return true;
    if (typeof Compare !== "undefined" && Compare.active && Array.isArray(Compare.pair)) {
      const [p0, p1] = Compare.pair;
      if ((ga === p0 && gb === p1) || (ga === p1 && gb === p0)) return true;
    }
    return false;
  }

  function clearDom() {
    if (typeof CSS !== "undefined" && CSS.highlights) CSS.highlights.delete(HL_NAME);
    for (const el of domHits) el.classList.remove("pv-sync-hit");
    domHits = [];
    for (const rec of svgHits) {
      rec.el.style.paintOrder = rec.paintOrder;
      rec.el.style.stroke = rec.stroke;
      rec.el.style.strokeWidth = rec.strokeWidth;
      rec.el.style.strokeLinejoin = rec.strokeLinejoin;
    }
    svgHits = [];
    for (const h of htmlFrames) { try { h.win.postMessage({ oeHighlight: h.token, text: "" }, "*"); } catch { /* ignore */ } }
    htmlFrames = [];
  }

  function clearEditor(g) {
    if (!setEff || !g?.view) return;
    if (g.view.state.field(field, false)?.size) g.view.dispatch({ effects: setEff.of(null) });
  }

  function clearAll(exceptGroupIdx = -1) {
    clearDom();
    for (const g of Views.groups.slice(0, Views.count)) if (g.i !== exceptGroupIdx) clearEditor(g);
  }

  function highlightEditor(g, doc, text, hint) {
    if (!setEff || !g?.view || !doc) return;
    if (g.view.state.doc.length > BIG) { clearEditor(g); return; }
    const targetText = g.view.state.doc.toString();
    const isMd = Docs.effectiveLang(doc) === "Markdown" || doc.kind === "note";
    const m = SelectionSyncPure.findBestMatch(targetText, text, { ...hint, flexibleMd: isMd });
    if (!m) { clearEditor(g); return; }
    const len = g.view.state.doc.length, from = Math.max(0, Math.min(m.from, len)), to = Math.max(from, Math.min(m.to, len));
    if (to <= from) { clearEditor(g); return; }
    g.view.dispatch({ effects: [setEff.of([from, to]), CM.view.EditorView.scrollIntoView(from, { y: "nearest" })] });
  }

  function collectTextNodes(root) {
    const segs = [];
    let flat = "";
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest("script, style, button, .pv-node-pop, .tr-bi-ic")) return NodeFilter.FILTER_REJECT;
        return n.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const start = flat.length;
      flat += n.nodeValue;
      segs.push({ node: n, start, end: flat.length });
    }
    return { flat, segs };
  }

  function rangeFromSegs(segs, from, to) {
    let startNode = null, startOff = 0, endNode = null, endOff = 0;
    for (const s of segs) {
      if (!startNode && from < s.end) { startNode = s.node; startOff = Math.max(0, from - s.start); }
      if (to <= s.end) { endNode = s.node; endOff = Math.max(0, to - s.start); break; }
    }
    if (!startNode || !endNode) return null;
    const r = document.createRange();
    r.setStart(startNode, startOff);
    r.setEnd(endNode, endOff);
    return r;
  }

  function findDomRange(root, text, hint) {
    if (hint.preferLine > 0) {
      const blocks = [...root.querySelectorAll("[data-line]")]
        .map(el => ({ el, dist: Math.abs(+el.dataset.line - hint.preferLine) }))
        .filter(x => x.dist <= 4)
        .sort((a, b) => a.dist - b.dist);
      for (const b of blocks) {
        const { flat, segs } = collectTextNodes(b.el);
        const m = SelectionSyncPure.findBestMatch(flat, text, { prefix: hint.prefix, suffix: hint.suffix });
        if (m) return rangeFromSegs(segs, m.from, m.to);
      }
    }
    const { flat, segs } = collectTextNodes(root);
    const m = SelectionSyncPure.findBestMatch(flat, text, { prefix: hint.prefix, suffix: hint.suffix, ratio: hint.ratio });
    return m ? rangeFromSegs(segs, m.from, m.to) : null;
  }

  function scrollRangeIntoBox(box, range) {
    const rr = range.getBoundingClientRect(), br = box.getBoundingClientRect();
    if (!rr.width && !rr.height) return;
    if (rr.top < br.top + 8 || rr.bottom > br.bottom - 8) {
      box.scrollTop += (rr.top - br.top) - br.height * 0.35;
    }
  }

  function highlightSvg(svg, text, hint) {
    const cands = SelectionSyncPure.buildCandidates(text);
    const texts = [...svg.querySelectorAll("text")];
    let best = null, bestScore = -Infinity;
    for (const el of texts) {
      const val = (el.textContent || "").trim();
      if (!val) continue;
      const hit = cands.some(c => val === c || val.includes(c) || c.includes(val));
      if (!hit) continue;
      let score = cands.includes(val) ? 50 : 10;
      const ln = +el.closest("[data-mm-line]")?.getAttribute("data-mm-line") || 0;
      if (ln && hint.preferLine) score += 100 / (1 + Math.abs(ln - hint.preferLine));
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (!best) return;
    svgHits.push({ el: best, paintOrder: best.style.paintOrder, stroke: best.style.stroke, strokeWidth: best.style.strokeWidth, strokeLinejoin: best.style.strokeLinejoin });
    best.style.paintOrder = "stroke";
    best.style.stroke = "rgba(14, 116, 144, .42)";
    best.style.strokeWidth = "6px";
    best.style.strokeLinejoin = "round";
  }

  function highlightPane(doc, text, hint) {
    const view = PreviewPane.viewOf(doc.id);
    if (!view || !view.el) return;
    if (view.svg) { highlightSvg(view.svg, text, hint); return; }
    if (view.frame && view.token && view.editing && view.frame.contentWindow) {
      try {
        const plain = text.includes("<") ? text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : text;
        view.frame.contentWindow.postMessage({ oeHighlight: view.token, text: plain || text }, "*");
        htmlFrames.push({ win: view.frame.contentWindow, token: view.token });
      } catch { /* ignore */ }
      return;
    }
    const range = findDomRange(view.el, text, hint);
    if (!range) return;
    if (typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function") {
      const cur = CSS.highlights.get(HL_NAME);
      if (cur) cur.add(range); else CSS.highlights.set(HL_NAME, new Highlight(range));
    } else {
      const host = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest("td, th, p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, .tn, .tr-bi-body");
      if (host) { host.classList.add("pv-sync-hit"); domHits.push(host); }
    }
    scrollRangeIntoBox(view.el.querySelector(".tr-out") || view.el, range);
  }

  function syncPeers(srcGroupIdx, srcDoc, text, hint) {
    clearAll(srcGroupIdx);
    if (!text || !text.trim() || text.length > MAX_LEN) return;
    for (const g of Views.groups.slice(0, Views.count)) {
      if (g.i === srcGroupIdx || !g.active) continue;
      const peer = Docs.get(g.active);
      if (!areLinked(srcDoc, peer, srcGroupIdx, g.i)) continue;
      if (PreviewPane.isPane(peer)) highlightPane(peer, text, hint);
      else highlightEditor(g, peer, text, hint);
    }
  }

  // Called when an EditorView's selection changes; runs after a short pause (drag-selecting fires on every mouse move) and outside CM's update cycle.
  function fromEditor(g, doc) {
    if (Views.count < 2 || !doc || PreviewPane.isPane(doc)) return;
    clearTimeout(edTimer);
    edTimer = setTimeout(() => { if (g.active === doc.id && Docs.get(doc.id)) syncFromEditor(g, doc, g.view.state); }, DELAY);
  }

  function syncFromEditor(g, doc, state) {
    const sel = state.selection.main;
    clearEditor(g);
    if (sel.empty || sel.to - sel.from > MAX_LEN || state.doc.length > BIG) { clearAll(g.i); return; }
    const text = state.sliceDoc(sel.from, sel.to);
    if (!text.trim()) { clearAll(g.i); return; }
    const total = Math.max(1, state.doc.length);
    const hint = {
      prefix: state.sliceDoc(Math.max(0, sel.from - 32), sel.from),
      suffix: state.sliceDoc(sel.to, Math.min(total, sel.to + 32)),
      ratio: sel.from / total,
      preferLine: state.doc.lineAt(sel.from).number,
      preferStart: sel.from,
      preferEnd: sel.to,
    };
    syncPeers(g.i, doc, text, hint);
  }

  // Called from an isolated iframe (e.g. HTML preview edit mode) when the user selects text inside it.
  function fromExternal(outDoc, payload) {
    if (!outDoc || Views.count < 2) return;
    const gi = Views.where(outDoc.id);
    if (gi < 0) return;
    const text = String(payload?.text || "");
    if (!text.trim() || text.length > MAX_LEN) { clearAll(gi); return; }
    syncPeers(gi, outDoc, text, { prefix: payload.prefix || "", suffix: payload.suffix || "", ratio: payload.ratio });
  }

  function handleDomSelection() {
    if (Views.count < 2) return;
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) return;
    const anchorEl = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    const pvhost = anchorEl?.closest?.(".pvhost");
    if (!pvhost) return;
    const groupEl = pvhost.closest(".group"), g = Views.groups.find(x => x.el === groupEl);
    if (!g || !g.active) return;
    const doc = Docs.get(g.active);
    if (!doc || !PreviewPane.isPane(doc)) return;
    if (sel.isCollapsed) { clearAll(g.i); return; }
    const text = sel.toString();
    if (!text.trim() || text.length > MAX_LEN) { clearAll(g.i); return; }
    const range = sel.rangeCount ? sel.getRangeAt(0) : null;
    const startEl = range ? (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) : anchorEl;
    const lineEl = startEl?.closest?.("[data-line]");
    const cellEl = startEl?.closest?.("td[data-r]");
    const preferLine = lineEl ? +lineEl.dataset.line : cellEl ? (+cellEl.dataset.r + 2) : 0;
    const blockEl = lineEl || cellEl || startEl?.closest?.("p, li, h1, h2, h3, h4, h5, h6, td, th, .tn, .tr-bi-body") || startEl;
    const blockTxt = blockEl?.textContent || "";
    const pos = blockTxt.indexOf(text);
    const hint = {
      preferLine,
      prefix: pos > 0 ? blockTxt.slice(Math.max(0, pos - 32), pos) : "",
      suffix: pos >= 0 ? blockTxt.slice(pos + text.length, pos + text.length + 32) : "",
    };
    syncPeers(g.i, doc, text, hint);
  }

  function init() {
    document.addEventListener("selectionchange", () => {
      clearTimeout(selTimer);
      selTimer = setTimeout(handleDomSelection, 40);
    });
    Docs.on(type => { if (type === "remove") clearAll(); });
  }

  return { init, extension, fromEditor, fromExternal, clearAll };
})();
