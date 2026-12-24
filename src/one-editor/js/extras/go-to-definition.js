// Go to definition by name (Alt+F12), back to where the jump started, find usages = Find in files with the whole word.
const GoToDef = (() => {
  const TRAIL = 50, NEAR = 300, STYLE = new Set(["CSS", "SCSS", "LESS", "HTML"]);
  const trail = [];
  let turn = 0;

  // Names to try for the word at a position, most specific first: [quoted SQL name], log-row, row, #tmp without its mark.
  function namesAt(text, at, lang) {
    if (lang === "SQL") {
      const open = text.lastIndexOf("[", at), end = open < 0 ? -1 : text.indexOf("]", open);
      if (end >= at) return [text.slice(open + 1, end)].filter(Boolean);
    }
    for (const m of text.matchAll(/[\p{L}\p{N}_$#@]+(?:-+[\p{L}\p{N}_$]+)*/gu)) {
      if (m.index > at) break;
      if (m.index + m[0].length < at) continue;
      const k = at - m.index, plain = m[0].slice(0, k).split("-").pop() + m[0].slice(k).split("-")[0];
      return [...new Set([m[0], plain, plain.replace(/^[#@$]+/, "")])].filter(x => x && !/^\d+$/.test(x));
    }
    return [];
  }

  function atCursor() {
    const doc = Views.activeDoc();
    if (!doc || PreviewPane.isPane(doc)) return null;
    const { state } = Views.activeView(), sel = state.selection.main, line = state.doc.lineAt(sel.head), lang = Docs.effectiveLang(doc);
    const picked = sel.empty || sel.to > line.to || sel.from < line.from ? "" : state.sliceDoc(sel.from, sel.to).trim();
    const from = Math.max(line.from, sel.head - NEAR);
    return { doc, lang, line: line.number, pos: sel.head, names: picked && picked.length < 200 ? [picked] : namesAt(state.sliceDoc(from, Math.min(line.to, sel.head + NEAR)), sel.head - from, lang) };
  }

  // Headings count only from Markdown; CSS classes only from a stylesheet / HTML or when nothing else has the name.
  function relevant(list, lang) {
    const css = list.filter(e => e.kind === "class" && STYLE.has(e.rec.lang)), code = list.filter(e => !css.includes(e) && (lang === "Markdown" || e.rec.lang !== "Markdown"));
    return STYLE.has(lang) && css.length ? css : code.length ? code : css;
  }

  const dir = p => p.slice(0, p.lastIndexOf("/") + 1);
  function ranked(list, c) {
    const own = list.find(e => e.rec.doc === c.doc)?.rec.path || c.path || "";
    const rank = e => e.rec.doc === c.doc ? 0 : own && e.rec.path && dir(e.rec.path) === dir(own) ? 1 : e.rec.lang === c.lang ? 2 : 3;
    return list.map(e => ({ e, r: rank(e) })).sort((a, b) => a.r - b.r || (a.e.rec.path < b.e.rec.path ? -1 : a.e.rec.path > b.e.rec.path ? 1 : a.e.line - b.e.line)).map(x => x.e);
  }

  function here() {
    const doc = Views.activeDoc();
    if (!doc || PreviewPane.isPane(doc)) return null;
    const { state } = Views.activeView(), line = state.doc.lineAt(state.selection.main.head);
    return { id: doc.id, name: doc.name, handle: doc.handle || null, line: line.number, col: state.selection.main.head - line.from };
  }

  const nodeOf = p => p.handle ? { name: p.name, read: async () => ({ file: await p.handle.getFile(), handle: p.handle }) } : null;
  const spot = (line, col, len) => ({ line, col, from: 0, to: len });

  async function jump(e) {
    const from = here();
    await SideBar.jump({ doc: e.rec.doc, node: e.rec.node, name: e.rec.name }, spot(e.line, e.col, e.name.length));
    const to = here();
    if (!from || !to || (to.id === from.id && to.line === from.line)) return;
    trail.push(from);
    if (trail.length > TRAIL) trail.shift();
  }

  async function back() {
    const p = trail.pop();
    if (!p) { StatusBar.msg(T("Chưa có vị trí nào để quay lại.")); return; }
    await SideBar.jump({ doc: Docs.get(p.id), node: nodeOf(p), name: p.name }, spot(p.line, p.col, 0));
  }

  async function run() {
    const c = atCursor(), my = ++turn;
    if (!c || !c.names.length) { StatusBar.msg(T("Đặt con trỏ vào một tên để đi tới định nghĩa."), "warn"); return; }
    StatusBar.msg(T("Đang tìm định nghĩa của “{name}”…", { name: c.names[0] }));
    await SymbolIndex.update();
    if (my !== turn) return;
    const now = Views.activeDoc() && Views.activeView().state.selection.main.head;
    if (Views.activeDoc() !== c.doc || now !== c.pos) { StatusBar.msg(T("Con trỏ đã đổi chỗ trong lúc quét — bấm lại để tìm.")); return; }
    let name = c.names[0], found = [];
    for (const any of [false, true]) for (const n of c.names) if (!found.length && (found = relevant(SymbolIndex.byName(n, any), c.lang)).length) name = n;
    const miss = SymbolIndex.gaps(), more = miss.length ? " ⚠ " + miss.join(" · ") : "";
    const list = ranked(found, c), others = list.filter(e => !(e.rec.doc === c.doc && e.line === c.line));
    const search = { label: "🔍 " + T("Tìm “{name}” trong các file", { name }), detail: T("nguyên từ"), run: () => findWord(name, c.lang) };
    if (list.length === 1 && others.length === 1) { await jump(list[0]); StatusBar.msg(T("Định nghĩa của “{name}” (khớp theo tên).", { name }) + more, miss.length ? "warn" : "good"); return; }
    if (!others.length) {
      QuickPick.pick([search], list.length ? T("Con trỏ đang ở chính định nghĩa của “{name}”", { name }) : T("Không thấy định nghĩa của “{name}”", { name }));
      StatusBar.msg((list.length ? T("Con trỏ đang ở chính định nghĩa của “{name}”", { name }) : T("Không thấy định nghĩa của “{name}”", { name })) + more, "warn");
      return;
    }
    QuickPick.pick([...others.map(SymbolIndex.toItem), search], T("{n} định nghĩa của “{name}” — chọn 1", { n: others.length, name }));
    StatusBar.msg(T("{n} định nghĩa của “{name}” — chọn 1", { n: others.length, name }) + more, miss.length ? "warn" : "");
  }

  function findWord(name, lang) {
    $("sxQuery").value = name;
    $("sxWord").checked = true;
    $("sxRegex").checked = false;
    $("sxCase").checked = lang !== "SQL";
    $("sxFolder").checked = true;
    SidePanels.show("search");
  }

  function usages() {
    const c = atCursor();
    if (!c || !c.names.length) { StatusBar.msg(T("Đặt con trỏ vào một tên để tìm nơi dùng."), "warn"); return; }
    findWord(c.names[0], c.lang);
  }

  return { run, back, canBack: () => trail.length > 0, usages, jump, namesAt, ranked, relevant };
})();
