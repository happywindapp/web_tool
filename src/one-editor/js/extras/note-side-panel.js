// 📓 Notes side panel: full-text search, tag filter, backlinks and links of the note in use, open checklist items, broken links. Nothing it shows is stored.
const NotePanel = (() => {
  const L = SidePanelList, el = L.el, box = $("ntList"), find = $("ntFind"), folded = new Set(["tags", "bad"]), MAX = 300;
  let tag = "", turn = 0;
  const visible = () => L.visible("notes");
  const go = (id, line) => { const d = Docs.get(id); if (d) NoteLinks.open(d, { line }); };

  // The note in use: the active tab, or the source of the active result / preview.
  function current() {
    const d = Views.activeDoc(), s = d && (d.kind === "output" ? Docs.get(d.link?.src) : Docs.root(d));
    return s?.kind === "note" ? s : null;
  }
  const lineOf = (id, n) => { const d = Docs.get(id); return (d ? Docs.text(d).split("\n")[n - 1] || "" : "").trim().slice(0, 160); };
  const hit = (id, text, line, acts = []) => L.row([text || "—", el("small", "", "  :" + line)], { title: Docs.get(id)?.name + ":" + line, onclick: () => go(id, line), acts });
  const cap = (items, n) => n > items.length ? [...items, L.empty(T("… còn {n} dòng nữa", { n: I18n.num(n - items.length) }))] : items;
  const group = (key, label, items, n = items.length, acts = []) => L.group({ key, label, count: n, folded, items: cap(items, n), acts });
  const byNote = (list, row) => { const m = new Map(); for (const x of list) m.set(x.id, [...(m.get(x.id) || []), x]); return [...m].map(([id, xs]) => group("n:" + id, "📝 " + Docs.get(id).name, xs.slice(0, 50).map(row), xs.length)); };

  function searched(notes, q) {
    const out = [];
    let n = 0;
    for (const x of notes) {
      const r = NoteScan.find(Docs.text(Docs.get(x.id)), q), named = NoteScan.find(x.name, q).n;
      if (!r.n && !named) continue;
      n++;
      if (out.length < 100) out.push(group("s:" + x.id, "📝 " + x.name, r.hits.map(h => hit(x.id, h.text, h.line)), r.n, [L.act("↗", T("Mở ghi chú"), () => go(x.id, 0))]));
    }
    return out.length ? [L.empty(T("{n} ghi chú khớp", { n: I18n.num(n) })), ...out] : [L.empty(T("Không có ghi chú nào khớp."))];
  }

  function tagged(notes) {
    const list = notes.flatMap(x => x.info.tags.filter(([t]) => t === tag || t.startsWith(tag + "/")).map(([, line]) => ({ id: x.id, line })));
    const head = L.row("🏷 #" + tag, { title: T("Bỏ lọc tag"), onclick: () => { tag = ""; render(); }, acts: [L.act("✕", T("Bỏ lọc tag"), () => { tag = ""; render(); })] });
    return [head, ...(list.length ? byNote(list, h => hit(h.id, lineOf(h.id, h.line), h.line)) : [L.empty(T("Không có ghi chú nào mang tag này."))])];
  }

  const WHY = () => ({ many: T("nhiều ghi chú cùng tên"), gone: T("đã xoá"), none: T("chưa có") });
  function overview(notes) {
    const cur = current(), { edges, bad } = NoteScan.relate(notes), out = [], why = WHY(), name = id => Docs.get(id)?.name || "";
    if (cur && !cur.sealed) {
      const me = notes.find(x => x.id === cur.id), back = edges.filter(e => e.to === cur.id && e.from !== cur.id);
      out.push(el("h4", "nt-cur", "📝 " + cur.name));
      out.push(group("back", T("Liên kết ngược (Backlinks)"), back.slice(0, MAX).map(e => L.row([name(e.from), el("small", "", "  " + lineOf(e.from, e.line))], { title: name(e.from) + ":" + e.line, onclick: () => go(e.from, e.line) })), back.length));
      const links = (me?.info.links || []).map(l => ({ l, r: NoteLinks.resolve(cur, l.k) }));
      out.push(group("links", T("Liên kết đi"), links.slice(0, MAX).map(({ l, r }) => L.row(["→ " + (r.id ? name(r.id) : l.name), el("small", r.id ? "" : "nt-bad", "  " + (r.id ? ":" + l.line : why[r.many ? "many" : r.gone ? "gone" : "none"]))],
        { title: "[[" + l.name + "]] :" + l.line, onclick: () => NoteLinks.follow(cur.id, l.name + (l.head ? "#" + l.head : "")), acts: [L.act("⇄", T("Đổi ghi chú đích"), () => NoteLinks.choose(cur, l.name))] })), links.length));
    } else out.push(L.empty(cur ? T("Ghi chú đang khoá.") : T("Mở một ghi chú để xem liên kết của nó.")));
    const tasks = notes.flatMap(x => x.info.tasks.map(t => ({ id: x.id, ...t })));
    out.push(group("tasks", T("Checklist chưa xong"), tasks.slice(0, MAX).map(t => L.row(["☐ " + (t.text || "—"), el("small", "", "  " + name(t.id) + ":" + t.line)], { title: name(t.id) + ":" + t.line, onclick: () => go(t.id, t.line) })), tasks.length));
    const count = new Map();
    for (const x of notes) for (const t of new Set(x.info.tags.map(([t]) => t))) count.set(t, (count.get(t) || 0) + 1);
    const tags = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    out.push(group("tags", "Tag", tags.slice(0, MAX).map(([t, n]) => L.row(["#" + t, el("small", "", "  " + I18n.num(n))], { title: T("Lọc theo tag này"), onclick: () => { tag = t; render(); } })), tags.length));
    if (bad.length) out.push(group("bad", T("Liên kết gãy / chưa rõ đích"), bad.slice(0, MAX).map(b => L.row(["[[" + b.name + "]]", el("small", "nt-bad", "  " + why[b.why] + " · " + name(b.from) + ":" + b.line)], { title: name(b.from) + ":" + b.line, onclick: () => go(b.from, b.line) })), bad.length));
    const cut = notes.filter(x => x.info.cut).length;
    if (cut) out.push(L.empty(T("{n} ghi chú quá 512 KB — chỉ đọc liên kết, tag, checklist ở phần đầu.", { n: I18n.num(cut) })));
    return out;
  }

  async function render() {
    if (!visible()) { box.replaceChildren(); return; }
    const my = ++turn;
    await NoteIndex.update();
    if (my !== turn || !visible()) return;
    const notes = NoteIndex.list(), q = find.value.trim(), top = box.scrollTop;
    box.replaceChildren(...(!Docs.notes().length ? [L.empty(T("Chưa có ghi chú — bấm + để tạo."))] : q ? searched(notes, q) : tag ? tagged(notes) : overview(notes)));
    box.scrollTop = top;
  }

  const later = L.later("notes", render, 350);
  find.addEventListener("input", later);
  $("ntDaily").onclick = () => DailyNote.open();
  $("ntNew").onclick = () => Actions.newNote();
  $("ntGraph").onclick = () => NoteGraph.start();
  $("ntSite").onclick = () => NoteSite.dialog();
  Docs.on((type, d) => {
    // A note just locked: what was found in it leaves the screen now, not at the next redraw.
    if (d.sealed && visible()) box.replaceChildren();
    later();
  });
  Views.onChange(later);
  NoteLinks.onChange(later);
  I18n.onChange(render);

  function show(quiet) { render(); if (!quiet && !L.coarse()) find.focus(); }
  // Hidden panel keeps no text of the notes.
  const hide = () => box.replaceChildren();
  function showTag(t) { tag = t.toLowerCase(); find.value = ""; SidePanels.show("notes"); }

  return { show, hide, showTag, render, current };
})();
