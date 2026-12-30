// Smart Anonymizer op & pane: consistent masking for logs / JSON / XML / FIX with a RAM-only reverse map so AI replies can be restored locally.
const AnonOp = (() => {
  const sessions = new Map();
  const getOpts = srcId => {
    const s = PowerTools.state(srcId, "anonymize");
    s.opts ??= { ...SmartAnonPure.DEFAULTS };
    return s.opts;
  };
  const sessionOf = srcId => {
    if (!sessions.has(srcId)) sessions.set(srcId, SmartAnonPure.createSession());
    return sessions.get(srcId);
  };
  function run(text, c) {
    if (!DataMasking.on()) throw Object.assign(new Error(T("Tính năng che dữ liệu đang tắt — bật “Che dữ liệu nhạy cảm” ở ⚙ Cài đặt để dùng.")), { warn: true });
    const opts = getOpts(c.id), sess = sessionOf(c.id);
    sess.clear();
    const r = SmartAnonPure.anonymize(text, opts, sess);
    return { text: r.text, view: { kind: "anonymize", srcId: c.id, opts, ...r }, notes: [T("Đã ẩn danh {n} vị trí ({k} giá trị duy nhất). Bảng ánh xạ chỉ lưu trong RAM.", { n: r.total, k: r.entries.length })] };
  }
  const restoreWith = (srcId, text) => SmartAnonPure.restore(text, sessions.get(srcId));
  Docs.on((type, doc) => { if (type === "remove") sessions.delete(doc.id); });
  return { run, getOpts, sessionOf, restoreWith };
})();

const PvAnonymize = {
  create(p) {
    const { mk, button } = PowerUi;
    const KIND_LABELS = [["email", "Email"], ["phone", "SĐT"], ["ip", "IP"], ["jwt", "JWT"], ["secret", "Secret/Token"], ["account", "Số TK/FIX 1="], ["cccd", "CCCD/CMND"]];
    const bar = mk("div", "an-bar"), tgls = mk("div", "an-tgls"), out = mk("textarea", "sql-box an-out", null, { readOnly: true, rows: 10, spellcheck: false });
    const revWrap = mk("div", "an-rev", null), revIn = mk("textarea", "sql-box", null, { rows: 4, spellcheck: false });
    const revBtn = button("", () => doRestore()), mapBtn = button("", () => { showOrig = !showOrig; drawMap(); });
    const copyB = button("", () => Dom.copy(out.value).then(ok => StatusBar.msg(ok ? T("✔ Đã chép bản đã ẩn danh.") : T("Không chép được."), ok ? "good" : "bad")));
    const tabB = button("", () => { const d = Docs.create({ kind: "temp", name: "anonymized.txt", text: out.value }); Views.open(d, Views.focused, true); });
    const info = mk("div", "sql-info"), mapBox = mk("div", "an-map");
    let last = null, showOrig = false;

    const checks = {};
    for (const [k, label] of KIND_LABELS) {
      const lb = mk("label", "chk"), ck = mk("input", "", null, { type: "checkbox" });
      ck.onchange = () => { if (!last) return; last.opts[k] = ck.checked; const src = Docs.get(last.srcId); if (src) OutputLink.run(src, "anonymize", true); };
      checks[k] = ck;
      lb.append(ck, " " + T(label));
      tgls.append(lb);
    }
    bar.append(copyB, tabB, mapBtn);
    revWrap.append(mk("div", "rp-none", T("↺ Đổi ngược alias từ câu trả lời AI về giá trị gốc (chỉ trên máy):")), revIn, revBtn);
    const v = { el: mk("div", "pv-anon"), tools: [] };
    v.el.append(tgls, bar, info, out, mapBox, revWrap);

    function drawMap() {
      mapBtn.textContent = showOrig ? T("🙈 Ẩn giá trị gốc") : T("👁 Xem bảng ánh xạ");
      if (!last || !last.entries.length) { mapBox.replaceChildren(); return; }
      const tb = mk("table", "rx-tab"), hr = mk("tr");
      hr.append(mk("th", "", T("Alias")), mk("th", "", T("Loại")), mk("th", "", T("Giá trị gốc")));
      tb.append(hr);
      for (const e of last.entries.slice(0, 200)) {
        const tr = mk("tr");
        tr.append(mk("td", "", e.token), mk("td", "", e.kind), mk("td", "", showOrig ? e.orig : "••••••"));
        tb.append(tr);
      }
      mapBox.replaceChildren(tb);
    }

    function doRestore() {
      if (!last) return;
      const r = AnonOp.restoreWith(last.srcId, revIn.value);
      const d = Docs.create({ kind: "temp", name: "restored.txt", text: r.text });
      Views.open(d, Views.other(Views.where(p.doc)), true);
      StatusBar.msg(T("✔ Đã khôi phục {n} alias về giá trị gốc.", { n: r.restored }), "good");
    }

    v.labels = () => {
      p.type.textContent = T("Ẩn danh dữ liệu");
      copyB.textContent = T("⧉ Chép bản ẩn danh");
      tabB.textContent = T("⇢ Mở thành tab");
      revBtn.textContent = T("↺ Khôi phục → tab mới");
      revIn.placeholder = T("Dán nội dung chứa USER_01, IP_01, ACCT_01… vào đây");
      drawMap();
    };
    v.show = d => {
      last = d;
      for (const [k, ck] of Object.entries(checks)) ck.checked = !!d.opts[k];
      out.value = d.text;
      info.textContent = T("{n} vị trí đã che · {k} alias duy nhất (chỉ lưu trong RAM, đóng tab là mất).", { n: I18n.num(d.total), k: I18n.num(d.entries.length) });
      drawMap();
      return true;
    };
    return v;
  },
};
