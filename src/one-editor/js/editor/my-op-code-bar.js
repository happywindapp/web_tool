// Bar above a tab that holds the code of an operation of one's own ("// @name …" at the top): try it on the tab in the other view, stop, save, open a sample. The work is in MyOpsUse (extras).
const MyOpBar = (() => {
  let F = null;
  const read = state => { const text = state.sliceDoc(0, 4000); if (!MyOpsPure.isCode(text)) return null; const h = MyOpsPure.head(text); return h.id + "\n" + h.name; };
  // The value is a string, so typing in the body of the function changes nothing here.
  function field() {
    return F ??= CM.state.StateField.define({ create: read, update: (v, tr) => tr.docChanged ? read(tr.state) : v, provide: f => CM.view.showPanel.from(f, v => v === null ? null : panel) });
  }
  const docOf = view => { const g = Views.groups.find(x => x.view === view); return g && Docs.get(g.active); };

  function panel(view) {
    const el = (tag, cls, props) => Object.assign(document.createElement(tag), { className: cls || "" }, props);
    const dom = el("div", "mo-bar"), top = el("div", "oe-paste-bar"), name = el("span"), log = el("div", "mo-log", { hidden: true });
    log.setAttribute("role", "status");
    const go = fn => () => { const d = docOf(view); if (d) PowerTools.use(() => MyOpsUse[fn](Docs.root(d), ui)); };
    const tryIt = el("button", "main", { type: "button", onclick: go("tryCode") }), halt = el("button", "", { type: "button", hidden: true, onclick: () => PowerTools.use(() => MyOpsRunner.stop()) }), save = el("button", "", { type: "button", onclick: go("save") }), more = el("select");
    more.onchange = () => { const k = more.value; more.value = ""; if (k) PowerTools.use(() => MyOpsUse.sample(k)); };
    top.append(name, tryIt, halt, save, more);
    dom.append(top, log);
    const ui = { log, busy: on => { halt.hidden = !on; tryIt.disabled = on; }, line: n => { const d = docOf(view); if (d) Views.revealLine(d, n); } };
    let lang = "";
    function draw() {
      lang = I18n.lang;
      const [id, title] = (view.state.field(F) || "\n").split("\n"), known = MyOps.get(id)?.name === title;
      name.textContent = "ƒ " + (title || T("(chưa có tên)")) + " · " + (known ? T("đã lưu trong Phép của tôi") : T("chưa lưu"));
      Object.assign(tryIt, { textContent: T("▶ Thử"), title: T("Chạy thử với tab đang hiện ở view kia") });
      Object.assign(halt, { textContent: T("■ Dừng") });
      Object.assign(save, { textContent: known ? T("💾 Lưu lại") : T("💾 Lưu thành phép"), title: T("Lưu vào Phép của tôi: dùng ở ▶ Chạy, Command Palette, phím tắt và Recipe") });
      more.replaceChildren(...[["", T("Mẫu…")], ["blank", T("Khung trống")], ["utc", T("Đổi giờ UTC sang +07:00")], ["json", T("Lấy JSON trong dòng log")], ["order", T("Gom dòng theo mã lệnh")]].map(([v, t]) => new Option(t, v)));
      more.title = T("Mở code mẫu thành tab mới");
    }
    draw();
    const off = MyOps.onChange(draw);
    return { dom, top: true, update: u => { if (u.state.field(F, false) != null && (lang !== I18n.lang || u.startState.field(F, false) !== u.state.field(F))) draw(); }, destroy: off };
  }
  return { field };
})();
