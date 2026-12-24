// Image tab annotation layer (Snagit / Greenshot style): arrow, rect, step badge (1, 2, 3...), blur/mosaic, text, freehand pen; Undo/Redo/Clear; baked into PNG alongside ImageRedact.
const ImageAnnotate = (() => {
  const COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#111827"];
  const TOOLS = [["arrow", "↗", "Mũi tên"], ["rect", "▭", "Khung chữ nhật"], ["step", "①", "Đánh số bước"], ["blur", "▦", "Làm mờ (mosaic)"], ["text", "T", "Chữ"], ["pen", "✎", "Bút vẽ tay"]];
  const state = new WeakMap();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function get(t) {
    if (!state.has(t)) state.set(t, { on: false, tool: "arrow", color: COLORS[0], width: 4, items: [], redo: [], stepN: 1, canvas: null, bar: null });
    return state.get(t);
  }
  const has = t => !!state.get(t)?.items.length;
  const annotatedName = name => String(name).replace(/\.[^./\\]+$/, "") + " (annotated).png";

  function drawItem(g, it, srcBmp) {
    g.save();
    g.strokeStyle = it.color;
    g.fillStyle = it.color;
    g.lineWidth = it.width;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (it.tool === "rect") {
      g.strokeRect(it.x, it.y, it.w, it.h);
    } else if (it.tool === "arrow") {
      const dx = it.x2 - it.x1, dy = it.y2 - it.y1, ang = Math.atan2(dy, dx), head = Math.max(12, it.width * 4);
      g.beginPath();
      g.moveTo(it.x1, it.y1);
      g.lineTo(it.x2, it.y2);
      g.stroke();
      g.beginPath();
      g.moveTo(it.x2, it.y2);
      g.lineTo(it.x2 - head * Math.cos(ang - 0.45), it.y2 - head * Math.sin(ang - 0.45));
      g.lineTo(it.x2 - head * Math.cos(ang + 0.45), it.y2 - head * Math.sin(ang + 0.45));
      g.closePath();
      g.fill();
    } else if (it.tool === "pen" && it.pts.length > 1) {
      g.beginPath();
      g.moveTo(it.pts[0][0], it.pts[0][1]);
      for (let i = 1; i < it.pts.length; i++) g.lineTo(it.pts[i][0], it.pts[i][1]);
      g.stroke();
    } else if (it.tool === "step") {
      const r = Math.max(14, it.width * 4.2);
      g.beginPath();
      g.arc(it.x, it.y, r, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "#fff";
      g.stroke();
      g.fillStyle = "#fff";
      g.font = "700 " + Math.round(r * 1.15) + "px system-ui,sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(it.n), it.x, it.y + 1);
    } else if (it.tool === "text") {
      const fs = Math.max(16, it.width * 5.5);
      g.font = "700 " + fs + "px system-ui,sans-serif";
      g.textBaseline = "top";
      g.lineWidth = Math.max(3, Math.round(fs / 6));
      g.strokeStyle = "#fff";
      g.strokeText(it.text, it.x, it.y);
      g.fillStyle = it.color;
      g.fillText(it.text, it.x, it.y);
    } else if (it.tool === "blur" && srcBmp) {
      const x = Math.max(0, Math.round(it.x)), y = Math.max(0, Math.round(it.y));
      const w = Math.max(1, Math.round(it.w)), h = Math.max(1, Math.round(it.h));
      const blk = Math.max(8, Math.round(Math.min(w, h) / 6));
      const sw = Math.max(1, Math.ceil(w / blk)), sh = Math.max(1, Math.ceil(h / blk));
      const tmp = document.createElement("canvas"); tmp.width = sw; tmp.height = sh;
      const tg = tmp.getContext("2d");
      tg.imageSmoothingEnabled = true;
      tg.drawImage(srcBmp, x, y, w, h, 0, 0, sw, sh);
      g.imageSmoothingEnabled = false;
      g.drawImage(tmp, 0, 0, sw, sh, x, y, w, h);
    }
    g.restore();
  }

  function render(t, draft = null) {
    const s = get(t);
    if (!s.canvas || !t.w || !t.h) return;
    if (s.canvas.width !== t.w || s.canvas.height !== t.h) { s.canvas.width = t.w; s.canvas.height = t.h; }
    const g = s.canvas.getContext("2d");
    g.clearRect(0, 0, t.w, t.h);
    const list = draft ? [...s.items, draft] : s.items;
    for (const it of list) drawItem(g, it, t.ui.img);
  }

  function imgPoint(t, e) {
    const r = t.ui.img.getBoundingClientRect();
    return {
      x: Math.min(Math.max(0, (e.clientX - r.left) * t.w / r.width), t.w),
      y: Math.min(Math.max(0, (e.clientY - r.top) * t.h / r.height), t.h),
    };
  }

  function ensureUi(t) {
    const s = get(t);
    if (s.canvas) return;
    const c = s.canvas = el("canvas", "imt-ann");
    c.hidden = true;
    t.ui.wrap.append(c);

    const bar = s.bar = el("div", "imt-ann-bar");
    bar.hidden = true;
    const toolBtns = [];
    for (const [id, icon, tip] of TOOLS) {
      const b = el("button", "fi-nav" + (s.tool === id ? " on" : ""), icon);
      b.type = "button";
      b.title = T(tip);
      b.onclick = () => { s.tool = id; toolBtns.forEach(([k, x]) => x.classList.toggle("on", k === id)); };
      toolBtns.push([id, b]);
      bar.append(b);
    }
    const sep = el("span", "sep");
    bar.append(sep);
    const swatches = [];
    for (const col of COLORS) {
      const b = el("button", "imt-sw" + (s.color === col ? " on" : ""));
      b.type = "button";
      b.style.background = col;
      b.title = col;
      b.onclick = () => { s.color = col; swatches.forEach(x => x.classList.toggle("on", x === b)); };
      swatches.push(b);
      bar.append(b);
    }
    const wSel = el("select", "imt-lang");
    [[2, "2px"], [4, "4px"], [6, "6px"], [10, "10px"]].forEach(([v, l]) => wSel.append(new Option(l, String(v))));
    wSel.value = String(s.width);
    wSel.title = T("Độ dày nét");
    wSel.onchange = () => { s.width = +wSel.value; };
    const undoB = el("button", "fi-nav", "↶"), redoB = el("button", "fi-nav", "↷"), clrB = el("button", "fi-nav", "🧹");
    undoB.type = redoB.type = clrB.type = "button";
    undoB.title = T("Hoàn tác chú thích (Ctrl+Z)"); redoB.title = T("Làm lại chú thích"); clrB.title = T("Xoá mọi chú thích");
    undoB.onclick = () => undo(t);
    redoB.onclick = () => redo(t);
    clrB.onclick = () => { if (s.items.length) { s.items = []; s.redo = []; s.stepN = 1; render(t); } };
    const doneB = el("button", "fi-nav main", "✓ " + T("Xong"));
    doneB.type = "button";
    doneB.onclick = () => toggle(t, false);
    bar.append(wSel, undoB, redoB, clrB, doneB);
    t.ui.root.insertBefore(bar, t.ui.stage);

    let drag = null;
    c.addEventListener("pointerdown", e => {
      if (!s.on || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const pt = imgPoint(t, e);
      if (s.tool === "step") {
        s.items.push({ tool: "step", x: pt.x, y: pt.y, n: s.stepN++, color: s.color, width: s.width });
        s.redo = [];
        render(t);
        return;
      }
      if (s.tool === "text") {
        const txt = prompt(T("Nhập chữ chú thích:"));
        if (txt && txt.trim()) {
          s.items.push({ tool: "text", x: pt.x, y: pt.y, text: txt.trim(), color: s.color, width: s.width });
          s.redo = [];
          render(t);
        }
        return;
      }
      c.setPointerCapture(e.pointerId);
      drag = s.tool === "pen" ? { tool: "pen", color: s.color, width: s.width, pts: [[pt.x, pt.y]] }
        : s.tool === "arrow" ? { tool: "arrow", color: s.color, width: s.width, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }
          : { tool: s.tool, color: s.color, width: s.width, x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 };
    });
    c.addEventListener("pointermove", e => {
      if (!drag) return;
      const pt = imgPoint(t, e);
      if (drag.tool === "pen") drag.pts.push([pt.x, pt.y]);
      else if (drag.tool === "arrow") { drag.x2 = pt.x; drag.y2 = pt.y; }
      else { drag.x = Math.min(drag.x0, pt.x); drag.y = Math.min(drag.y0, pt.y); drag.w = Math.abs(pt.x - drag.x0); drag.h = Math.abs(pt.y - drag.y0); }
      render(t, drag);
    });
    const finish = () => {
      if (!drag) return;
      const ok = drag.tool === "pen" ? drag.pts.length > 1 : drag.tool === "arrow" ? Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1) > 4 : drag.w > 4 && drag.h > 4;
      if (ok) { s.items.push(drag); s.redo = []; }
      drag = null;
      render(t);
    };
    c.addEventListener("pointerup", finish);
    c.addEventListener("pointercancel", finish);
  }

  function toggle(t, force) {
    if (!t?.w) { StatusBar.msg(T("Mở 1 ảnh trước khi chú thích."), "warn"); return; }
    ensureUi(t);
    const s = get(t);
    s.on = force ?? !s.on;
    s.canvas.hidden = !s.on && !s.items.length;
    s.canvas.classList.toggle("draw", s.on);
    s.bar.hidden = !s.on;
    if (s.on) { render(t); StatusBar.msg(T("Chế độ chú thích ảnh: kéo để vẽ mũi tên / khung / làm mờ / bút, bấm để đánh số bước / chữ.")); }
  }

  function undo(t) {
    const s = state.get(t);
    if (!s?.items.length) return false;
    const it = s.items.pop();
    s.redo.push(it);
    if (it.tool === "step") s.stepN = Math.max(1, s.stepN - 1);
    render(t);
    return true;
  }

  function redo(t) {
    const s = state.get(t);
    if (!s?.redo.length) return false;
    const it = s.redo.pop();
    s.items.push(it);
    if (it.tool === "step") s.stepN++;
    render(t);
    return true;
  }

  function paintOnto(g, t, bmp, r0 = { x: 0, y: 0 }) {
    const s = state.get(t);
    if (!s?.items.length) return;
    g.save();
    g.translate(-r0.x, -r0.y);
    for (const it of s.items) drawItem(g, it, bmp);
    g.restore();
  }

  function reset(t) {
    const s = state.get(t);
    if (!s) return;
    s.items = []; s.redo = []; s.stepN = 1; s.on = false;
    if (s.bar) s.bar.hidden = true;
    if (s.canvas) { s.canvas.hidden = true; s.canvas.classList.remove("draw"); }
  }

  return { toggle, undo, redo, has, paintOnto, reset, annotatedName };
})();
