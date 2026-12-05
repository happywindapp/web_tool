// Tree pane: JSON / XML nodes as nested <details> built on first open (big files stay fast); click a node ⇒ its source line, double-click (or ✎ Edit mode) edits leaf values synced back to View 1, ⧉ copies its JSONPath / XPath.
const PvTree = {
  create(p) {
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const btn = (fn, cls = "") => Object.assign(mk("button", cls), { type: "button", onclick: fn });
    const editBtn = btn(() => { v.editing = !v.editing; v.labels(); }, "pv-edit-btn");
    const open = btn(() => all(true)), shut = btn(() => all(false)), copy = btn(copyPath), PAGE = 2000;
    const v = { el: mk("div", "pv-tree"), tools: [editBtn, open, shut, copy], last: null, sel: null, editing: true };

    const short = s => s.length > 120 ? s.slice(0, 120) + "…" : s;
    // <textarea> is RCDATA: entities decode, markup never parses or runs.
    const decodeEntities = s => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };

    function editLeaf(valEl, target, initial) {
      const out = Docs.get(p.doc), src = TwoWaySync.sourceOf(out);
      if (!out || !TwoWaySync.editableSource(src)) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); return; }
      if (valEl.querySelector("input")) return;
      const oldDisp = valEl.textContent, input = mk("input", "pv-tree-in"), srcAt = Docs.text(src);
      input.type = "text";
      input.value = initial;
      valEl.textContent = "";
      valEl.append(input);
      input.focus();
      input.select();
      let done = false;
      const finish = commit => {
        if (done) return;
        done = true;
        const val = input.value;
        valEl.textContent = oldDisp;
        if (!commit || val === initial) return;
        if (!Docs.get(src.id) || Docs.text(src) !== srcAt) { StatusBar.msg(T("Nguồn ở View 1 vừa đổi trong lúc sửa — thay đổi chưa được áp, hãy sửa lại."), "warn"); return; }
        try {
          const next = TwoWayEdit.editTreeSource(Docs.text(src), v.last.fmt, target, val);
          if (next == null) { StatusBar.msg(T("Không tìm thấy vị trí giá trị trong nguồn để cập nhật."), "warn"); return; }
          if (TwoWaySync.pushFromOutput(out, next, { skipSelf: true })) OutputLink.run(src, out.link.op, true);
        } catch (e) {
          StatusBar.msg(T("Không cập nhật được giá trị: {msg}", { msg: e.message }), "bad");
        }
      };
      input.addEventListener("click", e => e.stopPropagation());
      input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); finish(true); }
        else if (e.key === "Escape") { e.preventDefault(); finish(false); }
      });
      input.addEventListener("blur", () => finish(true));
    }

    function wireVal(valEl, target, initial) {
      valEl.classList.add("tv-edit");
      valEl.addEventListener("dblclick", e => { e.stopPropagation(); e.preventDefault(); editLeaf(valEl, target, initial); });
      valEl.addEventListener("click", e => { if (v.editing) { e.stopPropagation(); e.preventDefault(); editLeaf(valEl, target, initial); } });
      return valEl;
    }

    function jsonNode(n, key, path) {
      const label = key === undefined ? "$" : typeof key === "number" ? "[" + key + "]" : key;
      if (n.t !== "obj" && n.t !== "arr") {
        const raw = n.t === "str" ? n.v : n.t === "num" ? n.raw : String(n.v);
        const valEl = wireVal(mk("span", "tv-" + n.t, short(n.t === "str" ? JSON.stringify(n.v) : raw)), { path, type: n.t }, raw);
        return leaf([mk("span", "tk", label), ": ", valEl], n.at, () => JsonPath.pathText(path));
      }
      const sum = n.t === "obj" ? T("{n} khóa", { n: n.items.length }) : T("{n} phần tử", { n: n.items.length });
      return branch([mk("span", "tk", label), " ", mk("span", "tm", (n.t === "obj" ? "{ " : "[ ") + sum + (n.t === "obj" ? " }" : " ]"))], n.at, () => JsonPath.pathText(path),
        () => JsonPath.kids(n).map(([k, c]) => () => jsonNode(c, k, [...path, k])));
    }
    function markupNode(n, parent, path) {
      if (!n.name) {
        const txt = (n.text ?? n.comment ?? n.cdata).trim();
        const el = mk("span", n.text !== undefined ? "tv-str" : "tm", short(txt));
        if (n.text !== undefined && txt) wireVal(el, { at: n.at, oldText: txt }, decodeEntities(txt));
        return leaf([el], n.at, () => path + "/text()");
      }
      const p = path + "/" + DataTree.xstep(parent, n), head = [mk("span", "tk", "<" + n.name)];
      for (const a of n.attrs.slice(0, 6)) head.push(" ", mk("span", "ta", a.n), a.v === null ? "" : "=" + JSON.stringify(short(a.v)));
      head.push(mk("span", "tk", ">"));
      const kids = DataTree.mkids(n);
      if (n.raw !== undefined) {
        const rawTrim = n.raw.trim();
        return rawTrim ? branch(head, n.at, () => p, () => [() => leaf([wireVal(mk("span", "tv-str", short(rawTrim)), { at: n.at, oldText: rawTrim, inTag: true, raw: true }, rawTrim)], n.at, () => p + "/text()")]) : leaf(head, n.at, () => p);
      }
      return kids.length ? branch(head, n.at, () => p, () => kids.map(c => () => markupNode(c, n, p))) : leaf(head, n.at, () => p);
    }

    function row(parts, at, path) {
      const s = mk("span", "tn");
      s.append(...parts);
      s.onclick = () => pick(s, at, path);
      return s;
    }
    const leaf = (parts, at, path) => { const d = mk("div", "tleaf"); d.append(row(parts, at, path)); return d; };
    // Children are built the first time the node opens, PAGE at a time (children() returns makers, not nodes).
    function branch(parts, at, path, children) {
      const d = mk("details"), sum = mk("summary");
      sum.append(row(parts, at, path));
      d.append(sum);
      d.key = path();
      d.fill = () => {
        if (d.filled) return;
        d.filled = true;
        const list = children(), more = from => { d.append(...list.slice(from, from + PAGE).map(make => make())); if (list.length > from + PAGE) { const b = btn(() => { b.remove(); more(from + PAGE); }); b.className = "tmore"; b.textContent = T("… thêm {n} nút", { n: Math.min(PAGE, list.length - from - PAGE) }); d.append(b); } };
        more(0);
      };
      d.addEventListener("toggle", () => { if (d.open) d.fill(); });
      return d;
    }

    function pick(s, at, path) {
      v.sel?.classList.remove("on");
      v.sel = s; s.classList.add("on"); v.selPath = path;
      const src = Docs.get(v.last.srcId);
      if (src && at !== undefined) { Views.revealLine(src, v.last.line(at)); PhoneLayout.show(Views.where(src.id) + 1); }
    }
    async function copyPath() {
      if (!v.selPath) { StatusBar.msg(T("Chọn một nút trong cây trước."), "warn"); return; }
      const path = v.selPath(), ok = await Dom.copy(path);
      StatusBar.msg(ok ? T("✔ Đã chép đường dẫn {path}", { path }) : T("Không chép được — trình duyệt chặn clipboard."), ok ? "good" : "bad");
    }
    // Opens (or closes) every node already built, one level deeper per click when opening.
    function all(on) { v.el.querySelectorAll("details").forEach(d => { d.open = on; }); }

    v.labels = () => {
      editBtn.textContent = v.editing ? T("✎ Đang sửa") : T("✎ Sửa giá trị");
      editBtn.classList.toggle("on", v.editing); editBtn.setAttribute("aria-pressed", String(v.editing));
      editBtn.title = T("Bật để bấm 1 lần sửa giá trị lá (hoặc nhấp đúp bất kỳ giá trị nào để sửa và đồng bộ về View 1)");
      open.textContent = T("⊞ Mở"); open.title = T("Mở các nút đã dựng (bấm tiếp để mở sâu hơn)");
      shut.textContent = T("⊟ Gập"); shut.title = T("Gập mọi nút");
      copy.textContent = T("⧉ Đường dẫn"); copy.title = T("Chép JSONPath / XPath của nút đang chọn");
      if (v.last) p.type.textContent = v.last.fmt === "json" ? T("Cây JSON — bấm nút tới dòng nguồn · nhấp đúp để sửa") : T("Cây {fmt} — bấm nút tới dòng nguồn · nhấp đúp để sửa", { fmt: v.last.fmt.toUpperCase() });
    };
    v.show = d => {
      if (d.empty) { v.last = null; v.el.replaceChildren(); return false; }
      // A live re-run keeps the nodes that were open.
      const was = v.last ? new Set([...v.el.querySelectorAll("details[open]")].map(x => x.key)) : null;
      v.last = d; v.sel = null; v.selPath = null;
      const top = d.fmt === "json" ? [jsonNode(d.root, undefined, [])] : DataTree.mkids(d.root).map(c => markupNode(c, d.root, ""));
      v.el.replaceChildren(...top);
      const reopen = list => list.forEach(t => { if (t.tagName === "DETAILS" && (!was || was.has(t.key))) { t.fill(); t.open = true; if (was) reopen([...t.children]); } });
      reopen(top);
      v.labels();
      return true;
    };
    return v;
  },
};
