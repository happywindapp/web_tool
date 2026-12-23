// Drawing ⇄ code: with ✎ on a click on a label (double-click always) renames it in the code (TwoWayEdit.replaceDiagramLabel, written with execCommand so Ctrl+Z in the code undoes it); selecting code highlights the matching label, clicking a label highlights it in the code.
const DrawingSync = (() => {
  const LANG = { mermaid: "Mermaid", plantuml: "PlantUML", dbml: "DBML", d2: "D2", structurizr: "Structurizr", graphviz: "Graphviz" };
  const CODE = { el: $("src"), hl: $("hl"), always: true };
  const mk = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});
  const pop = mk("div", "lbl-pop"), input = mk("input"), save = mk("button"), close = mk("button"), btn = $("lblEdit");
  let editing = true, pending = null, downPos = null, marks = [];

  pop.hidden = true;
  input.type = "text";
  save.type = close.type = "button";
  pop.append(input, save, close);
  $("view").append(pop);
  for (const ev of ["pointerdown", "wheel", "dblclick"]) pop.addEventListener(ev, e => e.stopPropagation());

  const labelOf = h => (h.textContent || "").replace(/\s+/g, " ").trim();
  // Label hosts: <text> (PlantUML, D2, Graphviz) and <foreignObject> (Mermaid HTML labels).
  const hosts = () => { const svg = currentSvg(); return svg ? [...svg.querySelectorAll("text, foreignObject")].filter(h => !(h.localName === "text" && h.closest("foreignObject")) && labelOf(h)) : []; };
  // PanZoomCtl captures the pointer, so the click lands on #view: hit-test by position.
  function hostAt(e) {
    for (const n of document.elementsFromPoint(e.clientX, e.clientY)) {
      if (!$("stage").contains(n)) continue;
      const h = n.closest("foreignObject") || n.closest("text");
      if (h && labelOf(h)) return h;
    }
    return null;
  }
  const wasDrag = e => !!downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6;
  const nthOf = h => hosts().filter(x => labelOf(x) === labelOf(h)).indexOf(h);

  function clearMarks() {
    for (const m of marks) {
      if (m.cls) m.el.classList.remove("sync-hit");
      else Object.assign(m.el.style, m.old);
    }
    marks = [];
  }
  function mark(h) {
    clearMarks();
    if (h.localName === "foreignObject") {
      const el = h.querySelector("div, span, p") || h;
      el.classList.add("sync-hit");
      marks.push({ el, cls: true });
      return;
    }
    const s = h.style;
    marks.push({ el: h, old: { paintOrder: s.paintOrder, stroke: s.stroke, strokeWidth: s.strokeWidth, strokeLinejoin: s.strokeLinejoin } });
    Object.assign(s, { paintOrder: "stroke", stroke: "rgba(14, 116, 144, .42)", strokeWidth: "6px", strokeLinejoin: "round" });
  }

  // The k-th same-text occurrence in the code (falls back to the first) is highlighted and scrolled into view.
  function showInCode(h) {
    const text = labelOf(h), src = $("src").value, at = [];
    for (let i = src.indexOf(text); i >= 0 && at.length < 400; i = src.indexOf(text, i + text.length)) at.push(i);
    if (!at.length) { TextSelSync.clear(); return; }
    const i = at[Math.min(Math.max(nthOf(h), 0), at.length - 1)];
    TextSelSync.highlight(CODE, i, i + text.length);
  }

  function open(h, e) {
    if (!LANG[engine.id] || $("src").readOnly) { flash(T("Tab này không sửa nhãn trên hình được — hãy sửa ở ô Mã."), "warn"); return; }
    const box = $("view").getBoundingClientRect();
    pending = { old: labelOf(h), nth: Math.max(0, nthOf(h)) };
    input.value = pending.old;
    pop.hidden = false;
    pop.style.left = Math.max(4, Math.min(e.clientX - box.left, box.width - pop.offsetWidth - 4)) + "px";
    pop.style.top = Math.max(4, Math.min(e.clientY - box.top + 12, box.height - pop.offsetHeight - 4)) + "px";
    input.focus();
    input.select();
  }

  // One minimal replacement through the editing pipeline: native undo, input event ⇒ repaint + re-render.
  function writeCode(text) {
    const ta = $("src"), ch = TwoWayEdit.minimalChange(ta.value, text);
    if (!ch) return;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ch.from, ch.to);
    const done = ch.insert ? document.execCommand("insertText", false, ch.insert) : document.execCommand("delete");
    if (!done) { ta.setRangeText(ch.insert, ch.from, ch.to, "end"); ta.dispatchEvent(new Event("input", { bubbles: true })); }
  }

  function commit() {
    const p = pending, next = input.value.trim();
    pop.hidden = true;
    pending = null;
    if (!p || !next || next === p.old) return;
    const res = TwoWayEdit.replaceDiagramLabel($("src").value, LANG[engine.id], p.old, next, p.nth);
    if (!res.matched) { flash(T("Không tìm thấy nhãn “{label}” trong mã để thay tự động — hãy sửa ở ô Mã.", { label: p.old }), "warn"); return; }
    writeCode(res.text);
  }

  function labels() {
    btn.textContent = editing ? T("✎ Đang sửa") : T("✎ Sửa nhãn");
    btn.title = T("Bật: bấm 1 lần vào chữ trên hình để sửa nhãn và ghi về ô Mã (nhấp đúp luôn sửa được). Bấm chữ cũng tô sáng chỗ đó trong mã.");
    btn.classList.toggle("on", editing);
    btn.setAttribute("aria-pressed", String(editing));
    save.textContent = T("✔ Lưu"); save.title = T("Ghi nhãn mới vào mã (Enter)");
    close.textContent = "✕"; close.title = T("Đóng (Esc)");
  }

  btn.onclick = () => { editing = !editing; labels(); };
  save.onclick = commit;
  close.onclick = () => { pop.hidden = true; pending = null; };
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); commit(); }
    else if (e.key === "Escape") { e.preventDefault(); close.onclick(); }
  });
  $("view").addEventListener("pointerdown", e => { downPos = { x: e.clientX, y: e.clientY }; }, true);
  $("view").addEventListener("click", e => {
    if (pop.contains(e.target) || wasDrag(e)) return;
    const h = hostAt(e);
    if (!h) { clearMarks(); TextSelSync.clear(); return; }
    e.preventDefault();
    mark(h);
    showInCode(h);
    if (editing) open(h, e);
  });
  $("view").addEventListener("dblclick", e => {
    const h = !pop.contains(e.target) && hostAt(e);
    if (h && !editing) { e.preventDefault(); e.stopPropagation(); open(h, e); }
  });
  // Code selection ⇒ the closest same-text label on the drawing.
  TextSelSync.watch($("src"), q => {
    clearMarks();
    if (!q || engine.external) return;
    const want = q.text.replace(/\s+/g, " ").trim(), all = hosts();
    const hits = all.filter(h => labelOf(h) === want);
    const pool = hits.length ? hits : all.filter(h => want.length > 1 && labelOf(h).includes(want));
    if (pool.length) mark(pool[Math.min(pool.length - 1, Math.floor(q.hint.ratio * pool.length))]);
  });
  I18n.onChange(labels);
  labels();

  return { labels };
})();
