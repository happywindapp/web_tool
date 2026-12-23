// QA helpers for Compose mode (pure, no DOM): System ↔ Spec dialect converter for types with dev[] rules, and intentional negative fault injection for UAT testing.
const FinComposeQa = (() => {
  const SPEC_RULES = {
    "bond.dev.b2-receiver-length": text => text.replace(/(\{2:I\d{3}VSDSVN01)XXXN\}/g, "$1AXXXN}"),
    "carbon.dev.b2-receiver-length": text => text.replace(/(\{2:I\d{3}VSDSVN03)XXXN\}/g, "$1AXXXN}"),
    "bond.dev.22h-single-colon": text => text.replace(/^:22H:ACCT\/\//gm, ":22H::ACCT//"),
    "bond.dev.70d-single-colon": text => text.replace(/^:70D:REGI\/\//gm, ":70D::REGI//"),
    "carbon.dev.007-spro-single-colon": text => text.replace(/^:70E:SPRO\/\//gm, ":70E::SPRO//"),
    "ccp.dev.98a-single-colon": text => text.replace(/^:98A:PREP\/\//gm, ":98A::PREP//"),
    "bond.dev.trade-confirm-subcode": text => text.replace(/^:12:(?:222|305)$/gm, ":12:208"),
    "bond.dev.stat-qualifier": text => text.replace(/^:20C::RELA\/\//gm, ":20C::STAT//"),
    "bond.dev.518-tpro": text => text.replace(/^:70E::TPRO\/\//gm, ":70E::SPRO//"),
    "bond.dev.98c-fraction": text => text.replace(/^(:98C::TRAD\/\/\d{14})\.\d+/gm, "$1"),
    "carbon.dev.98c-fraction": text => text.replace(/^(:98C::TRAD\/\/\d{14})\.\d+/gm, "$1"),
    "bond.dev.005-77e": text => text.replace(/^:77E:TRADE$/gm, ":77E:CAINFO"),
    "bond.dev.540-95s-single-slash": text => text.replace(/^:95S::ALTE\/VISD\//gm, ":95S::ALTE//VISD/"),
    "bond.dev.542-prev-on-newm": text => text.replace(/^:20C::PREV\/\/[^\r\n]*\r?\n/gm, ""),
    "carbon.dev.542-prev-on-newm": text => text.replace(/^:20C::PREV\/\/[^\r\n]*\r?\n/gm, ""),
    "carbon.dev.custody-receiver": text => text.replace(/(\{2:I54[02])VSDSVN0[12](XXXXN\})/g, "$1VSDSVN03$2"),
    "carbon.dev.allocation-subcode": text => text.replace(/^:12:308$/gm, ":12:010").replace(/^:12:309$/gm, ":12:011"),
    "carbon.dev.report-subcode": text => text.replace(/^:12:320$/gm, ":12:003"),
    "carbon.dev.transfer-close-subcode": text => text.replace(/^:12:115$/gm, ":12:001"),
    "carbon.dev.303-issu": text => text.replace(/^:98A::ISSU\/\//gm, ":98A::PREP//"),
    "bond.dev.affm-bic": text => text.replace(/^:95R::AFFM\/\/VSDSVN01$/gm, ":95R::AFFM//VSDSVN18"),
  };

  function ruleIdsOf(t) {
    if (!t) return [];
    const p = FinCatalog.profile(t.profile);
    const ids = new Set();
    for (const d of (p && p.dev) || []) if (SPEC_RULES[d.id]) ids.add(d.id);
    for (const d of t.dev || []) if (SPEC_RULES[d.id]) ids.add(d.id);
    return [...ids];
  }

  function hasSpecMode(t) {
    if (!t || t.ack) return false;
    return ruleIdsOf(t).some(id => !id.endsWith("b2-receiver-length") || t.dir === "out");
  }

  function toSpec(text, t) {
    if (!t || t.ack || !text) return text;
    let out = text;
    for (const id of ruleIdsOf(t)) out = SPEC_RULES[id](out);
    return out;
  }

  // Available intentional faults for UAT negative testing of message type t.
  function faults(t, list) {
    if (!t) return [];
    const out = [];
    if (!t.ack) {
      if (list.some(f => f.required && !f.mayBeEmpty && f.tag !== "12" && f.tag !== "23G")) {
        out.push({ id: "drop-mandatory", label: "Để trống 1 field bắt buộc (M)" });
      }
      if (list.some(f => f.tag === "35B")) {
        out.push({ id: "bad-isin", label: "ISIN sai chữ số kiểm tra (:35B:)" });
      }
      if (list.some(f => f.key === "98A::SETT") && list.some(f => f.key === "98A::TRAD" || f.key === "98C::TRAD")) {
        out.push({ id: "sett-before-trad", label: "Ngày SETT nhỏ hơn ngày TRAD" });
      }
      if (list.some(f => f.lines >= 1 && !f.select)) {
        out.push({ id: "bad-charset", label: "Chèn ký tự ngoài SWIFT X ({ / @)" });
      }
      if (FinCatalog.type(`${t.profile}.ack`)) {
        out.push({ id: "make-nak", label: "Tạo cặp NAK [T98] kèm điện này" });
      }
    }
    return out;
  }

  function prevDayYmd(ymd) {
    if (!/^\d{8}$/.test(ymd)) return "20260101";
    const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) - 1));
    return d.toISOString().slice(0, 10).replace(/-/g, "");
  }

  // Returns { state, msg, params, switchType? } or null.
  function applyFault(faultId, t, list, state, currentText) {
    if (!t || !list) return null;
    const next = { ...state, values: { ...(state.values || {}) }, off: (state.off || []).slice() };

    if (faultId === "drop-mandatory") {
      const f = list.find(x => x.required && !x.mayBeEmpty && x.tag !== "12" && x.tag !== "23G" && x.tag !== "20" && x.key !== "20C::SEME")
        || list.find(x => x.required && !x.mayBeEmpty && x.tag !== "12" && x.tag !== "23G");
      if (!f) return null;
      next.values[f.i] = "";
      return { state: next, msg: "Đã chèn lỗi test: để trống field bắt buộc :{key}:.", params: { key: f.key } };
    }

    if (faultId === "bad-isin") {
      const f = list.find(x => x.tag === "35B");
      if (!f) return null;
      next.values[f.i] = "ISIN VN0000000019";
      return { state: next, msg: "Đã chèn lỗi test: ISIN sai chữ số kiểm tra trong :35B:.", params: {} };
    }

    if (faultId === "sett-before-trad") {
      const sett = list.find(x => x.key === "98A::SETT"), trad = list.find(x => x.key === "98A::TRAD" || x.key === "98C::TRAD");
      if (!sett || !trad) return null;
      const tradVal = (next.values[trad.i] ?? trad.def).trim().slice(0, 8);
      next.values[sett.i] = prevDayYmd(tradVal);
      return { state: next, msg: "Đã chèn lỗi test: :98A::SETT: ({sett}) < ngày giao dịch ({trad}).", params: { sett: next.values[sett.i], trad: tradVal } };
    }

    if (faultId === "bad-charset") {
      const f = list.find(x => x.free && !x.select) || list.find(x => x.lines >= 1 && !x.select && x.tag !== "20" && x.key !== "20C::SEME");
      if (!f) return null;
      const cur = next.values[f.i] ?? f.def;
      next.values[f.i] = cur + " {BAD@CHAR}";
      return { state: next, msg: "Đã chèn lỗi test: ký tự ngoài SWIFT X vào :{key}:.", params: { key: f.key } };
    }

    if (faultId === "make-nak") {
      const ackId = `${t.profile}.ack`;
      if (!FinCatalog.type(ackId)) return null;
      return {
        switchType: ackId,
        state: { values: { 2: "[T98] Duplicate message reference (UAT test)" }, off: [], head: {}, nak: true, echoFrom: "paste", echo: currentText || "" },
        msg: "Đã tạo cặp NAK [T98] kèm bản sao điện vừa soạn.",
        params: {},
      };
    }

    return null;
  }

  return { hasSpecMode, toSpec, faults, applyFault };
})();
