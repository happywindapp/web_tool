// "env-compare" op: the source .env + the other open .env / key=value tabs → key × file matrix (missing / different / same). Values are masked unless 👁 in the pane (RAM only):
// the result text, link.opts and every 🔗 link (this pane's and the app's) carry labels like <value-1>, never a value.
const EnvCmpOp = (() => {
  const OP = "env-compare", J = JsonlTomlEnv;
  const clean = o => ({ skip: Array.isArray(o?.skip) ? [...new Set(o.skip.filter(x => typeof x === "string").map(s => s.slice(0, 300)))].slice(0, 50) : [], only: o?.only === "changed" ? "changed" : "all" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const isEnv = d => !!d && !d.hex && !d.big && d.kind !== "output" && !PreviewPane.isPane(d) && (Docs.effectiveLang(d) === "Properties files" || J.isEnvName(d.name));
  function tabs(src) {
    const out = [src];
    for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) { const d = Docs.get(id); if (isEnv(d) && !out.includes(d)) out.push(d); }
    return out;
  }
  const labels = () => ({ key: T("Key"), status: T("Trạng thái"), absent: T("— thiếu"), empty: T("(rỗng)"), same: T("giống"), diff: T("khác nhau"), missing: T("thiếu") });
  const files = (src, o, text) => tabs(src).filter(d => d === src || !o.skip.includes(d.name)).map(d => ({ name: d.name, text: d === src && text != null ? text : Docs.text(d) }));

  function run(t, c) {
    const src = Docs.get(c.id), o = opts(c.id), list = files(src, o, t), m = J.envMatrix(list), s = m.stats, n = I18n.num;
    const notes = [T(DataMasking.on() ? "{keys} key × {files} file: khác {diff} · thiếu {missing} · giống {same} — giá trị đang che." : "{keys} key × {files} file: khác {diff} · thiếu {missing} · giống {same}.", { keys: n(m.keys.length), files: n(list.length), diff: n(s.diff), missing: n(s.missing), same: n(s.same) })];
    if (list.length < 2) notes.push(T("Mở thêm tab .env khác (vd .env.production) để so."));
    if (m.dup.length) notes.push(T("Key lặp: {list} — lấy giá trị cuối (như dotenv).", { list: m.dup.slice(0, 5).map(d => d.key + " (" + d.file + ":" + d.line + ")").join(", ") }));
    if (m.bad.length) notes.push(T("{n} dòng không đọc được (không phải KEY=giá trị), bỏ qua: {list}", { n: n(m.bad.length), list: m.bad.slice(0, 5).map(b => b.file + ":" + b.line).join(", ") + (m.bad.length > 5 ? "…" : "") }));
    return { text: J.envMarkdown(m, !DataMasking.on(), labels(), o.only), noKeep: !DataMasking.on() && tabs(src).some(d => HotExit.hidden(d) || HotExit.fromSecret(d)) ? "secret" : undefined, view: { kind: "envcmp", srcId: c.id, m, all: tabs(src).map(d => d.name), o }, notes, tone: s.diff || s.missing || m.bad.length ? "warn" : "good" };
  }
  function set(srcId, o) {
    PowerUi.saveOpts(srcId, OP, clean(o));
    const src = Docs.get(srcId);
    if (src) OutputLink.run(src, OP);
  }
  const markdown = (m, reveal, only) => J.envMarkdown(m, reveal, labels(), only);

  // The env tabs of a payload's views get <value-N> labels (same value ⇒ same label across files).
  function maskViews(views) {
    // Same test as the compare (effective language, not the stored one) so every compared tab is masked.
    const used = new Set(Docs.list().filter(d => d.link?.op === OP).flatMap(d => { const s = Docs.get(d.link.src); return s ? tabs(s) : []; }));
    const items = views.flat().filter(x => x.doc ? used.has(x.doc) || isEnv(x.doc) : x.lang === "Properties files" || J.isEnvName(x.name));
    J.maskEnvTexts(items.map(x => ({ name: x.name, text: x.text }))).forEach((f, i) => { items[i].text = f.text; });
    return items.length;
  }
  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    const o = opts(srcId), hide = DataMasking.on(), list = hide ? J.maskEnvTexts(files(src, o)) : files(src, o);
    await PowerUi.shareLink({ v: 1, views: [list.map(f => ({ n: f.name, l: "Properties files", t: f.text })), []], run: OP, opts: o }, n => !hide ? T("🔗 Đã chép link ({n} ký tự).", { n }) + " " + T("⚠ Link chưa che dữ liệu.") : T("🔗 Đã chép link ({n} ký tự) — giá trị đã thay bằng nhãn <value-1>, <value-2>…: link không chứa giá trị thật.", { n }));
  }

  return { run, set, opts, markdown, maskViews, share };
})();

// Pane: tabs in the matrix · 👁 show values (this pane only, never saved) · only changed keys · ⬇ Markdown · 🔗 masked link. Text nodes only.
const PvEnvCmp = {
  create(p) {
    const { mk, button } = PowerUi, bare = () => v.reveal || !DataMasking.on();
    const v = { el: mk("div", "pv-tc pv-env"), tools: [], last: null, reveal: false };
    const tabsBox = mk("div", "tc-cols"), only = mk("input", "", null, { type: "checkbox" }), onlyL = mk("label", "chk");
    const eyeB = button("", () => { v.reveal = !v.reveal; render(); }), mdB = button("", () => save()), linkB = button("", () => v.last && EnvCmpOp.share(v.last.srcId));
    const actions = mk("div", "sql-actions"), grid = mk("div", "sql-grid tc-grid"), info = mk("div", "sql-info");
    actions.append(eyeB, mdB, linkB);
    v.el.append(tabsBox, onlyL, actions, info, grid);
    const read = () => ({ skip: [...tabsBox.querySelectorAll("input:not(:checked)")].map(c => c.value), only: only.checked ? "changed" : "all" });
    const send = () => { if (v.last) EnvCmpOp.set(v.last.srcId, read()); };
    only.onchange = send;

    function save() {
      if (v.reveal && DataMasking.on() && !confirm(T("Đang hiện giá trị — file Markdown sẽ chứa giá trị thật (mật khẩu, khoá API…). Vẫn tải?"))) return;
      Dom.download(EnvCmpOp.markdown(v.last.m, bare(), v.last.o.only), "env-compare.md", "text/markdown");
    }

    function render() {
      const d = v.last, m = d.m, src = Docs.get(d.srcId);
      p.type.textContent = T(".env · {n} file", { n: I18n.num(m.files.length) });
      tabsBox.replaceChildren(mk("span", "tc-lab", T("So các tab:")), ...d.all.map(name => {
        const c = mk("input", "", null, { type: "checkbox", value: name, checked: !d.o.skip.includes(name) || name === src?.name, disabled: name === src?.name });
        c.onchange = send;
        const l = mk("label", "chk");
        l.append(c, name);
        return l;
      }));
      only.checked = d.o.only === "changed";
      eyeB.textContent = v.reveal ? T("🙈 Che giá trị") : T("👁 Hiện giá trị");
      eyeB.setAttribute("aria-pressed", v.reveal);
      eyeB.hidden = !DataMasking.on();
      mdB.title = DataMasking.on() ? T("Tải bảng so sánh (Markdown, giá trị che trừ khi đang hiện)") : T("Tải bảng so sánh (Markdown)");
      linkB.title = DataMasking.on() ? T("Chép link chia sẻ — giá trị thay bằng nhãn, không lộ") : T("Chép link chia sẻ");
      const tb = mk("table", "rx-tab sql-tab tc-tab"), head = mk("tr");
      [T("Key"), ...m.files, T("Trạng thái")].forEach(h => head.append(mk("th", "", h)));
      tb.append(head);
      const ST = { same: "giống", diff: "khác nhau", missing: "thiếu" };
      for (const k of m.keys) {
        if (d.o.only === "changed" && k.status === "same") continue;
        const tr = mk("tr", k.status === "same" ? "tc-same" : k.status === "diff" ? "tc-diff" : "tc-left");
        tr.append(mk("td", "tc-key", k.key));
        k.cells.forEach((c, i) => {
          const td = mk("td", !c ? "rx-none" : k.distinct > 1 ? "tc-chg" : "");
          td.textContent = !c ? T("— thiếu") : c.value === "" ? T("(rỗng)") : bare() ? c.value : "••••" + (k.distinct > 1 ? " " + JsonlTomlEnv.letter(k.group[i]) : "");
          if (c) td.title = m.files[i] + ":" + c.line;
          tr.append(td);
        });
        tr.append(mk("td", "tc-st", T(ST[k.status])));
        tb.append(tr);
      }
      grid.replaceChildren(tb);
      info.textContent = (!DataMasking.on() ? "" : v.reveal ? T("Đang hiện giá trị (chỉ trên pane này, không lưu).") : T("Giá trị đang che — cùng chữ cái = cùng giá trị.")) + (m.bad.length ? " " + T("Dòng không đọc được: {list}", { list: m.bad.slice(0, 5).map(b => b.file + ":" + b.line).join(", ") }) : "");
    }

    v.labels = () => {
      onlyL.replaceChildren(only, T("Chỉ hiện key khác / thiếu"));
      mdB.textContent = T("⬇ Markdown");
      linkB.textContent = T("🔗 Link");
      eyeB.title = T("Hiện / che giá trị trên pane này (không lưu, không vào link)");
      if (v.last) render();
    };
    v.show = d => { if (v.last?.srcId !== d.srcId) v.reveal = false; v.last = d; render(); return true; };
    return v;
  },
};
