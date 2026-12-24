// "note-graph" op: links between notes around the source note as an SVG picture (depth, search, zoom, pan) plus the same data as a list. Password notes are left out; the result tab stores only the options.
const NoteGraph = (() => {
  const OP = "note-graph", DRAWN = 250;
  const clean = o => ({ depth: [0, 1, 2, 3].includes(o?.depth) ? o.depth : 2 });
  const opts = id => PowerUi.opts(id, OP, clean, () => clean({}));

  async function run(t, c) {
    const src = Docs.root(Docs.get(c.id)), o = opts(c.id), base = { kind: "notegraph", srcId: c.id, o };
    const fail = msg => ({ text: "", view: { ...base, nodes: [], edges: [], bad: [] }, error: Object.assign(new Error(msg), { warn: true }) });
    if (src.kind !== "note") return fail(T("Đồ thị liên kết chạy trên một ghi chú."));
    if (src.crypt || src.sealed) return fail(T("Ghi chú có mật khẩu không vào đồ thị liên kết."));
    await NoteIndex.update();
    const notes = NoteIndex.open(), { edges, bad } = NoteScan.relate(notes), dist = NoteScan.near(notes.map(n => n.id), edges, src.id, o.depth), shown = new Set(dist.keys());
    const inn = new Map(), outn = new Map(), seen = new Set(), lines = [];
    for (const e of edges) if (shown.has(e.from) && shown.has(e.to) && e.from !== e.to && !seen.has(e.from + " " + e.to)) { seen.add(e.from + " " + e.to); lines.push([e.from, e.to]); inn.set(e.to, (inn.get(e.to) || 0) + 1); outn.set(e.from, (outn.get(e.from) || 0) + 1); }
    const by = new Map(notes.map(n => [n.id, n])), nodes = [...dist].map(([id, d]) => ({ id, d, in: inn.get(id) || 0, out: outn.get(id) || 0, tags: [...new Set(by.get(id).info.tags.map(([x]) => x))] }));
    const secret = Docs.notes().filter(d => d.crypt || d.sealed).length;
    return { text: "", notes: [T("{n} ghi chú, {k} liên kết.", { n: I18n.num(nodes.length), k: I18n.num(lines.length) }), ...(secret ? [T("{n} ghi chú có mật khẩu không đưa vào.", { n: I18n.num(secret) })] : [])], view: { ...base, center: src.id, nodes, edges: lines, bad: bad.filter(b => shown.has(b.from)), secret } };
  }
  function set(srcId, o) { PowerUi.saveOpts(srcId, OP, clean(o)); return OutputLink.run(Docs.get(srcId), OP, true); }

  // From the panel / Palette: around the note in use, else any note.
  function start() {
    const d = NotePanel.current() || Docs.notes().filter(x => !x.sealed && !x.crypt).sort((a, b) => b.updated - a.updated)[0];
    if (!d) { StatusBar.msg(T("Chưa có ghi chú — bấm + để tạo."), "warn"); return; }
    if (Views.where(d.id) < 0) NoteLinks.open(d);
    return OutputLink.run(d, OP);
  }
  return { run, set, start, DRAWN };
})();

const PvNoteGraph = {
  create(p) {
    const { mk, button } = PowerUi, NS = "http://www.w3.org/2000/svg", v = { el: mk("div", "pv-ngraph"), tools: [], last: null };
    const s = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const depth = mk("select"), find = mk("input", "dq-input", null, { type: "search", spellcheck: false }), info = mk("div", "sql-info", null, { role: "status" }), pic = mk("div", "ng-pic"), list = mk("div", "ng-list dg-scroll"), bar = mk("div", "sql-actions");
    const zin = button("＋", () => zoom(0.8)), zout = button("−", () => zoom(1.25)), fit = button("⤢", () => { box = whole; view(); }), again = button("↻", () => NoteGraph.set(v.last.srcId, v.last.o));
    bar.append(depth, find, zout, zin, fit, again);
    v.el.append(bar, info, pic, list);
    let svg = null, box = null, whole = null, drag = null;
    const name = id => Docs.get(id)?.name ?? "";
    const view = () => svg?.setAttribute("viewBox", box.map(x => x.toFixed(1)).join(" "));
    function zoom(k, cx = 0.5, cy = 0.5) { if (!box) return; const w = Math.min(whole[2] * 2, Math.max(60, box[2] * k)), h = w * box[3] / box[2]; box = [box[0] + (box[2] - w) * cx, box[1] + (box[3] - h) * cy, w, h]; view(); }
    pic.addEventListener("wheel", e => { if (!e.ctrlKey || !svg) return; e.preventDefault(); const r = svg.getBoundingClientRect(); zoom(e.deltaY > 0 ? 1.15 : 0.87, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, { passive: false });
    pic.onpointerdown = e => { if (svg && e.isPrimary && !e.target.closest("[data-id]")) { drag = [e.clientX, e.clientY, ...box]; pic.setPointerCapture(e.pointerId); } };
    pic.onpointermove = e => { if (!drag) return; const r = svg.getBoundingClientRect(), k = box[2] / r.width; box = [drag[2] - (e.clientX - drag[0]) * k, drag[3] - (e.clientY - drag[1]) * k, box[2], box[3]]; view(); };
    pic.onpointerup = pic.onpointercancel = () => { drag = null; };
    const open = id => { const d = Docs.get(id); if (d) NoteLinks.open(d, { from: Docs.get(v.last.srcId) }); };
    pic.onclick = e => { const g = e.target.closest("[data-id]"); if (g) open(g.dataset.id); };

    function draw() {
      const d = v.last, some = d.nodes.slice(0, NoteGraph.DRAWN), at = new Map(some.map((n, i) => [n.id, i])), links = d.edges.filter(([a, b]) => at.has(a) && at.has(b)).map(([a, b]) => [at.get(a), at.get(b)]), P = NoteScan.layout(some.length, links);
      if (!some.length) { pic.replaceChildren(); svg = null; return; }
      const xs = P.map(q => q[0]), ys = P.map(q => q[1]), x0 = Math.min(...xs) - 60, y0 = Math.min(...ys) - 30, w = Math.max(320, Math.max(...xs) - x0 + 90), h = Math.max(200, Math.max(...ys) - y0 + 40);
      svg = s("svg", { role: "img", "aria-label": T("Đồ thị liên kết — danh sách tương đương ở bên dưới") });
      for (const [i, j] of links) { const [a, b] = [P[i], P[j]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, tx = b[0] - ux * 9, ty = b[1] - uy * 9; svg.append(s("path", { class: "ng-edge", d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}M${(tx - ux * 6 - uy * 3).toFixed(1)} ${(ty - uy * 6 + ux * 3).toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}L${(tx - ux * 6 + uy * 3).toFixed(1)} ${(ty - uy * 6 - ux * 3).toFixed(1)}` })); }
      some.forEach((n, i) => { const g = s("g", { "data-id": n.id, class: "ng-node" + (n.id === d.center ? " me" : "") }), t = s("title", {}), x = s("text", { x: P[i][0].toFixed(1), y: (P[i][1] + 19).toFixed(1), "text-anchor": "middle" }); t.textContent = name(n.id) + " · ← " + n.in + " · → " + n.out; x.textContent = name(n.id).length > 22 ? name(n.id).slice(0, 21) + "…" : name(n.id); g.append(t, s("circle", { cx: P[i][0].toFixed(1), cy: P[i][1].toFixed(1), r: 14, class: "ng-hit" }), s("circle", { cx: P[i][0].toFixed(1), cy: P[i][1].toFixed(1), r: n.id === d.center ? 8 : 6, class: "ng-dot" }), x); svg.append(g); });
      box = whole = [x0, y0, w, h]; view();
      pic.replaceChildren(svg);
    }

    function table() {
      const d = v.last, tb = mk("table", "rx-tab"), h = mk("tr");
      h.append(...[T("Ghi chú"), T("Khoảng cách"), "←", "→", "Tag"].map(x => mk("th", "", x)));
      tb.append(h);
      PowerUi.appendSliced(tb, d.nodes, n => { const tr = mk("tr"), b = button(name(n.id), () => open(n.id)), td = mk("td"); tr.dataset.id = n.id; td.append(b); tr.append(td, mk("td", "sql-num", n.d === Infinity ? "—" : String(n.d)), mk("td", "sql-num", I18n.num(n.in)), mk("td", "sql-num", I18n.num(n.out)), mk("td", "", n.tags.map(t => "#" + t).join(" "))); mark(tr, n.id); return tr; });
      list.replaceChildren(tb);
      if (d.bad.length) { const bad = mk("details", "tc-more"); bad.append(mk("summary", "", T("Liên kết gãy / chưa rõ đích") + " (" + I18n.num(d.bad.length) + ")"), ...d.bad.slice(0, 200).map(b => mk("div", "nt-bad", "[[" + b.name + "]] — " + name(b.from) + ":" + b.line))); list.append(bad); }
    }

    // Search: matches stay bright in the picture, the list keeps only them.
    const match = id => { const q = find.value.trim(); if (!q) return true; return q.startsWith("#") ? !!v.last.nodes.find(n => n.id === id)?.tags.some(t => t.startsWith(q.slice(1).toLowerCase())) : NoteScan.find(name(id), q).n > 0; };
    const mark = (tr, id) => { tr.hidden = !match(id); };
    function filter() {
      svg?.querySelectorAll("[data-id]").forEach(g => g.classList.toggle("off", !match(g.dataset.id)));
      list.querySelectorAll("tr[data-id]").forEach(tr => mark(tr, tr.dataset.id));
      const d = v.last, n = d.nodes.filter(x => match(x.id)).length;
      info.textContent = T("{n} ghi chú, {k} liên kết.", { n: I18n.num(d.nodes.length), k: I18n.num(d.edges.length) }) + (find.value.trim() ? " " + T("{n} khớp ô tìm.", { n: I18n.num(n) }) : "") + (d.nodes.length > NoteGraph.DRAWN ? " " + T("Hình vẽ {n} ghi chú gần nhất, danh sách có đủ.", { n: NoteGraph.DRAWN }) : "") + (d.secret ? " " + T("{n} ghi chú có mật khẩu không đưa vào.", { n: I18n.num(d.secret) }) : "");
    }
    find.oninput = Dom.debounce(() => { if (v.last?.center) filter(); }, 150);
    depth.onchange = () => NoteGraph.set(v.last.srcId, { ...v.last.o, depth: +depth.value });

    v.labels = () => {
      depth.replaceChildren(...[[1, T("Cách 1 liên kết")], [2, T("Cách ≤ 2")], [3, T("Cách ≤ 3")], [0, T("Tất cả ghi chú")]].map(([k, t]) => new Option(t, k)));
      depth.title = T("Độ sâu tính từ ghi chú đang chọn"); depth.setAttribute("aria-label", depth.title);
      find.placeholder = T("Tìm tên hoặc #tag…"); find.setAttribute("aria-label", find.placeholder);
      for (const [b, t] of [[zin, T("Phóng to")], [zout, T("Thu nhỏ")], [fit, T("Vừa khung")], [again, T("Dựng lại từ ghi chú hiện tại")]]) { b.title = t; b.ariaLabel = t; }
      p.type.textContent = T("Đồ thị ghi chú");
      if (v.last) render();
    };
    function render() { const d = v.last; depth.value = d.o.depth; if (!d.center) { pic.replaceChildren(); list.replaceChildren(); info.textContent = ""; svg = null; return; } draw(); table(); filter(); }
    v.show = d => { v.last = d; render(); return true; };
    // A note locked, deleted or renamed: drop it from the screen, then draw again.
    const off = Docs.on((type, d) => { if (type === "edit" || d.kind !== "note" || !v.last?.center) return; const gone = !Docs.get(d.id) || d.sealed || d.crypt; if (gone && v.last.nodes.some(n => n.id === d.id)) { pic.replaceChildren(); list.replaceChildren(); } if (gone || type === "rename") later(); });
    const later = Dom.debounce(() => { const src = Docs.get(v.last?.srcId); if (src) OutputLink.run(src, "note-graph", true); }, 200);
    v.destroy = off;
    return v;
  },
};
