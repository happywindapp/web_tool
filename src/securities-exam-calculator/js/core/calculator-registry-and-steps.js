// Registry of exercise calculators: spec = { id, tab, title, kw, fields, solve(v, S), expect:[value, tol], src }; run() parses inputs and collects steps.
const Calc = (() => {
  const TABS = [
    ["match", "Khớp lệnh"], ["price", "Giá & quyền"], ["margin", "Ký quỹ & phái sinh"], ["bond", "Trái phiếu"],
    ["equity", "Định giá cổ phiếu"], ["risk", "Lợi suất & rủi ro"], ["tech", "Kỹ thuật & vĩ mô"], ["issue", "Phát hành & quỹ"], ["fsa", "Phân tích BCTC"], ["advise", "Tư vấn TC & BLPH"], ["law", "Luật CK"],
  ];
  // Subject filter: code = study/<code>.html; spec.src is one code or an array of codes.
  const SUBJECTS = [
    ["CBTTCK", "Cơ bản về chứng khoán và TTCK"], ["PL-CK-TTCK", "Pháp luật về chứng khoán và TTCK"],
    ["MG-DT-CK", "Môi giới và Tư vấn đầu tư CK"], ["PT-DT-CK", "Phân tích và đầu tư chứng khoán"],
    ["QLQ", "Quản lý quỹ và tài sản"], ["PS", "Chứng khoán phái sinh và thị trường chứng khoán phái sinh"],
    ["PT-BC-TC-DN", "Phân tích Báo Cáo Tài Chính Doanh Nghiệp"], ["TVTC-BLPHCK", "Tư vấn Tài Chính và Bảo Lãnh Phát Hành Chứng Khoán"],
    ["CCHN-MGCK", "Chứng chỉ hành nghề Môi giới chứng khoán"], ["CCHN-QLQ", "Chứng chỉ hành nghề Quản lý quỹ"],
    ["CCHN-PTTC", "Thi sát hạch chứng chỉ hành nghề Phân tích tài chính"],
  ];
  // Tab without specs (order-book editor) declares its subjects here.
  const TAB_SRC = { match: ["CBTTCK", "MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"] };
  const all = [], byId = new Map();
  const add = (...specs) => specs.forEach(s => { all.push(s); byId.set(s.id, s); });
  const get = id => byId.get(id);
  const srcOf = s => [].concat(s.src);
  const inSubject = (s, subj) => !subj || subj === "all" || srcOf(s).includes(subj);
  const inTab = (tab, subj) => all.filter(s => s.tab === tab && inSubject(s, subj));
  const tabHas = (tab, subj) => tab in TAB_SRC ? inSubject({ src: TAB_SRC[tab] }, subj) : inTab(tab, subj).length > 0;
  const count = subj => all.filter(s => inSubject(s, subj)).length + Object.keys(TAB_SRC).filter(t => tabHas(t, subj)).length;
  const resolveSubject = raw => {
    const code = String(raw || "").trim();
    if (!code) return null;
    if (code.toLowerCase() === "all") return "all";
    const found = SUBJECTS.find(([c]) => c.toLowerCase() === code.toLowerCase());
    return found && count(found[0]) ? found[0] : null;
  };

  class InputError extends Error {}

  // Step builder handed to solve(): S.step("… {x} …", { x }) + number/percent formatters; S.fail() reports bad input.
  function steps() {
    const out = [], formula = [];
    return {
      out, formula,
      step: (vi, params) => { out.push(T(vi, params)); formula.push(false); },
      raw: s => { out.push(s); formula.push(true); },
      f: (n, d = 4) => Num.fmt(n, d),
      p: (x, d = 2) => Num.pct(x, d),
      fail: (vi, params) => { throw new InputError(T(vi, params)); },
    };
  }

  // fieldValue: number (num/pct as fraction) | string (sel) | number[] (list) ; vals = { k: stored value }.
  function parseField(f, raw) {
    if (f.type === "sel") return raw ?? f.def;
    if (f.type === "list") return Array.isArray(raw) ? raw : Num.list(raw);
    if (f.type === "date") return Num.day(raw);
    if (typeof raw === "number") return raw;
    const r = Num.read(raw);
    return f.type === "pct" ? r.value / 100 : r.value;
  }

  function run(spec, vals) {
    const v = {}, S = steps(), errors = [];
    for (const f of spec.fields) {
      const x = f.k in vals ? vals[f.k] : f.type === "pct" ? f.def / 100 : f.def;
      v[f.k] = parseField(f, x);
      const bad = f.type === "list" ? !v[f.k].length || v[f.k].some(Number.isNaN) : f.type === "sel" ? !f.options.some(o => o[0] === v[f.k]) : Number.isNaN(v[f.k]);
      const typed = typeof x === "string" ? x.trim() !== "" : Array.isArray(x) ? x.length > 0 : x != null;
      if (bad && (!f.opt || typed)) errors.push(T("Ô \"{f}\" chưa phải số hợp lệ.", { f: T(f.label) }));
    }
    if (errors.length) return { errors, steps: [] };
    try {
      const results = spec.solve(v, S) || [];
      const nf = results.some(r => r.text == null && !Number.isFinite(r.v));
      return { results, steps: S.out, formula: S.formula, errors: nf ? [T("Có kết quả không xác định (chia cho 0 hoặc dữ liệu không đủ) — kiểm tra lại số liệu.")] : [] };
    } catch (e) {
      if (e instanceof InputError) return { errors: [e.message], steps: S.out, formula: S.formula };
      if (e instanceof RangeError) return { errors: [T("Số năm × số lần trả lãi / năm phải là số nguyên kỳ.")], steps: S.out, formula: S.formula };
      throw e;
    }
  }

  // Default values as stored numbers (pct as fraction) — the form keeps numbers so VI/EN switching never re-reads text.
  const defaults = spec => Object.fromEntries(spec.fields.map(f => [f.k, f.type === "pct" ? f.def / 100 : f.def]));

  return { TABS, SUBJECTS, TAB_SRC, add, get, all, srcOf, inSubject, inTab, tabHas, count, resolveSubject, run, defaults, InputError };
})();

// Result row: R("Giá", 106733.2, 0, "đ") · RP("YTM", 0.1012) for percents · RT("Kết luận", "text") for verdicts.
const R = (label, v, d = 2, unit = "") => ({ label, v, d, unit });
const RP = (label, v, d = 2) => ({ label, v, d, pct: true });
const RT = (label, text) => ({ label, text });
