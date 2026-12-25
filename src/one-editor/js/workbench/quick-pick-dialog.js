// Smart Command Palette (VS Code style + Recent / Pin ★ / Category filter chips @pdf @git @data @explorer @fmt @dev @txt @view).
const QuickPick = (() => {
  const dlg = $("qp"), input = $("qpInput"), list = $("qpList");
  let items = [], sel = 0, custom = null, activeTag = "", chipBar = null;
  const MAX = 200, MAX_RECENT = 10, PH = "Tìm tab / file… (> lệnh, @ symbol, %symbol cả folder, : dòng, file@symbol, file:dòng, #từ)";
  const TAGS = [
    ["", "Tất cả"],
    ["@pdf", "PDF"],
    ["@git", "Git"],
    ["@data", "Data"],
    ["@explorer", "Explorer"],
    ["@fmt", "Format"],
    ["@dev", "Dev"],
    ["@txt", "Text"],
    ["@view", "View"],
  ];

  const getPins = () => new Set(Array.isArray(Prefs.get("qpPins", [])) ? Prefs.get("qpPins", []) : []);
  const savePins = set => Prefs.set("qpPins", [...set]);
  const getRecent = () => Array.isArray(Prefs.get("qpRecent", [])) ? Prefs.get("qpRecent", []) : [];
  function recordRecent(id) {
    if (!id) return;
    const next = [id, ...getRecent().filter(x => x !== id)].slice(0, MAX_RECENT);
    Prefs.set("qpRecent", next);
  }
  function togglePin(id) {
    const s = getPins();
    if (s.has(id)) s.delete(id); else s.add(id);
    savePins(s);
    compute();
  }

  function tagOf(c) {
    const s = (c.id + " " + (typeof c.label === "string" ? c.label : "")).toLowerCase();
    if (/pdf/.test(s)) return "@pdf";
    if (/git|conflict|patch|blame/.test(s)) return "@git";
    if (/sql|json|csv|xml|yaml|toml|schema|table|env|jsonl|xlsx|erd/.test(s)) return "@data";
    if (/explorer|folder|trash|file|rename|archive|checksum|split|join|dual|flat|group|pinitem/.test(s)) return "@explorer";
    if (/format|minify|indent|prettier|clang|gofmt|ruff|wrap|slug|case|sort|dedupe/.test(s)) return "@fmt";
    if (/jwt|url|curl|har|openapi|x509|proto|eml|regex|cron|recipe|hmac|uuid|cidr|chmod|anon|fix|swift|log/.test(s)) return "@dev";
    if (/text|note|md|slide|markmap|translate|dict|speech|spell|calc|scratch|bookmark|ocr|image|annot/.test(s)) return "@txt";
    if (/layout|focus|view|swap|clone|zen|minimap|wrap|zoom|theme|toolbar|explorer|side|panel/.test(s)) return "@view";
    return "";
  }

  function ensureChips() {
    if (chipBar) return;
    chipBar = document.createElement("div");
    chipBar.className = "qp-chips";
    chipBar.hidden = true;
    input.after(chipBar);
  }

  function renderChips(show) {
    ensureChips();
    chipBar.hidden = !show;
    if (!show) return;
    chipBar.replaceChildren(...TAGS.map(([tag, lbl]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "qp-chip" + (activeTag === tag ? " on" : "");
      b.textContent = tag ? lbl : T(lbl);
      b.onclick = () => { activeTag = tag; renderChips(true); compute(); input.focus(); };
      return b;
    }));
  }

  const view = () => Views.activeView(), doc = () => Views.activeDoc();
  const makeCmdItem = (c, pins) => ({
    id: c.id,
    tag: tagOf(c),
    pinned: pins.has(c.id),
    label: typeof c.label === "function" ? c.label() : T(c.label),
    detail: Commands.keyLabel(c),
    run: () => { recordRecent(c.id); Commands.run(c.id); },
  });

  function cmdItems(rawQuery) {
    const pins = getPins(), recentIds = getRecent();
    let q = rawQuery;
    let tagFilter = activeTag;
    const tm = /^(@(?:pdf|git|data|explorer|fmt|dev|txt|view))\s*/i.exec(q);
    if (tm) { tagFilter = tm[1].toLowerCase(); q = q.slice(tm[0].length); }
    const all = Commands.all().map(c => makeCmdItem(c, pins)).filter(it => !tagFilter || it.tag === tagFilter);
    if (q.trim()) {
      const filtered = Fuzzy.filter(q, all);
      return filtered.sort((a, b) => (b.pinned - a.pinned));
    }
    const out = [];
    const pinnedList = all.filter(it => it.pinned);
    const recentList = recentIds.map(id => all.find(it => it.id === id && !it.pinned)).filter(Boolean);
    const rest = all.filter(it => !it.pinned && !recentIds.includes(it.id));
    if (pinnedList.length) { out.push({ head: true, label: "★ " + T("Đã ghim") }); out.push(...pinnedList); }
    if (recentList.length) { out.push({ head: true, label: "🕘 " + T("Gần đây") }); out.push(...recentList); }
    if (pinnedList.length || recentList.length) out.push({ head: true, label: T("Tất cả lệnh") });
    out.push(...rest);
    return out;
  }

  function symbolItems() {
    if (!doc()) return [];
    return Symbols.list(view().state).map(s => ({ label: s.label, detail: (s.kind ? s.kind + " · " : "") + T("dòng {n}", { n: s.line }), run: () => Views.revealLine(doc(), s.line) }));
  }

  function fileItems() {
    const seen = new Set(), out = [];
    for (const g of Views.groups) for (const id of g.tabs) {
      const d = Docs.get(id);
      if (d && !seen.has(id)) { seen.add(id); out.push({ label: TabStrip.ICON[d.kind] + " " + d.name, detail: T("View {n}", { n: g.i + 1 }), run: () => Views.activate(g.i, id) }); }
    }
    for (const d of Docs.notes()) if (!seen.has(d.id)) out.push({ label: "📝 " + d.name, detail: T("Ghi chú"), run: () => Views.open(d, Views.focused) });
    for (const r of RecentFiles.list()) out.push({ label: "🕘 " + r.name, detail: T("Gần đây"), run: () => RecentFiles.open(r) });
    for (const n of Explorer.loadedFiles()) out.push({ label: "📄 " + n.name, detail: n.path, run: () => Explorer.openNode(n) });
    return out;
  }

  function lineItems(q) {
    const n = parseInt(q, 10), d = doc();
    if (!d) return [];
    if (d.big) return [{ label: n > 0 ? T("Tới dòng {n}", { n: I18n.num(n) }) : T("Gõ số dòng thật của cả file"), detail: d.big.file.name, run: () => n > 0 && BigFile.revealLine(d, n) }];
    const max = view().state.doc.lines;
    return [{ label: Number.isFinite(n) ? T("Tới dòng {n}", { n: Math.min(Math.max(n, 1), max) }) : T("Gõ số dòng (1 – {max})", { max }), detail: "", run: () => Number.isFinite(n) && Views.revealLine(d, n) }];
  }

  function compute() {
    const v = input.value, p = v[0];
    const isCmd = !custom && p === ">";
    renderChips(isCmd);
    if (custom) items = Fuzzy.filter(v, custom);
    else if (p === ":") items = lineItems(v.slice(1));
    else if (isCmd) items = cmdItems(v.slice(1));
    else if (p === "%") items = SymbolSearch.items(v.slice(1));
    else if (p === "@") items = Fuzzy.filter(v.slice(1), symbolItems());
    else items = GotoAnything.items(v) || Fuzzy.filter(v, fileItems());
    const words = (isCmd ? v.slice(1) : v).replace(/^\s*@\w+\s*/, "").trim();
    if (!custom && !items.length && words && !/[:%@#]/.test(isCmd ? "" : v)) items = [{ head: true, label: T("Không có kết quả.") }, { label: T("📖 Tìm “{q}” trong trang “Tôi muốn…”", { q: words }), run: () => GuideTab.open({ q: words }) }];
    sel = items.findIndex(it => !it.head);
    if (sel < 0) sel = 0;
    draw();
  }

  // More "%" results arrived: the list grows, a row the user moved to stays selected.
  function refresh() {
    if (!dlg.open || custom || input.value[0] !== "%") return;
    const key = sel > items.findIndex(it => !it.head) ? items[sel]?.key : "";
    compute();
    const i = key ? items.findIndex(it => it.key === key) : -1;
    if (i >= 0 && i < MAX && i !== sel) { sel = i; draw(); }
  }

  function label(it) {
    const s = document.createElement("span"), hits = new Set(it.hits || []);
    [...it.label].forEach((ch, i) => { if (hits.has(i)) { const b = document.createElement("b"); b.textContent = ch; s.append(b); } else s.append(ch); });
    return s;
  }

  function draw() {
    list.replaceChildren(...items.slice(0, MAX).map((it, i) => {
      const li = document.createElement("li");
      if (it.head) { li.className = "qp-head"; li.textContent = it.label; return li; }
      const d = document.createElement("small");
      li.className = i === sel ? "on" : "";
      li.setAttribute("role", "option");
      d.textContent = it.detail || "";
      li.append(label(it), d);
      if (it.id) {
        const star = document.createElement("button");
        star.type = "button";
        star.className = "qp-pin" + (it.pinned ? " on" : "");
        star.textContent = it.pinned ? "★" : "☆";
        star.title = it.pinned ? T("Bỏ ghim lệnh") : T("Ghim lệnh lên đầu");
        star.onclick = e => { e.stopPropagation(); togglePin(it.id); };
        li.append(star);
      }
      li.onclick = () => choose(i);
      return li;
    }));
    if (!items.some(it => !it.head)) { const li = document.createElement("li"); li.className = "none"; li.textContent = T("Không có kết quả."); list.append(li); }
    list.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }

  function moveSel(dir) {
    if (!items.length) return;
    let next = sel;
    for (let k = 0; k < items.length; k++) {
      next = (next + dir + items.length) % items.length;
      if (!items[next].head) break;
    }
    sel = next;
    draw();
  }

  function choose(i) {
    const it = items[i];
    if (!it || it.head) return;
    close();
    it.run();
  }

  function open(prefix = "") {
    custom = null;
    activeTag = "";
    input.placeholder = T(PH);
    input.value = prefix;
    if (!dlg.open) dlg.showModal();
    input.focus();
    compute();
  }

  function pick(list, placeholder) {
    custom = list;
    input.placeholder = placeholder;
    input.value = "";
    if (!dlg.open) dlg.showModal();
    input.focus();
    compute();
  }

  function close() { if (dlg.open) dlg.close(); }

  input.addEventListener("input", compute);
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); moveSel(e.key === "ArrowDown" ? 1 : -1); }
    else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
  });
  dlg.addEventListener("close", () => { if (!dlg.open && Views.activeDoc() && !document.activeElement?.matches(".tab-rename")) Views.activeView().focus(); });
  dlg.addEventListener("click", e => { if (e.target === dlg) close(); });

  return { open, pick, refresh, close, getRecent, getPins };
})();
