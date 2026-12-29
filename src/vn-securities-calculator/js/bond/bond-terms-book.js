// Bond terms book stored in localStorage under vn-securities-calculator.bonds (max 500 symbols, terms only, never trade-level fields).
const BondBook = (() => {
  const KEY = "vn-securities-calculator.bonds";
  const MAX_ITEMS = 500;
  const TERM_KEYS = [
    "bondType", "par", "redemption", "rate", "frequency", "issue", "firstCoupon",
    "maturity", "basis", "adjustRule", "adjusted", "recordDaysBefore",
    "amortPcts", "callDate", "callPrice", "spread",
  ];
  const LABELS = {
    bondType: "Loại trái phiếu",
    par: "Mệnh giá",
    redemption: "Giá trị hoàn trả",
    rate: "Coupon",
    frequency: "Tần suất trả lãi",
    issue: "Ngày phát hành",
    firstCoupon: "Ngày trả lãi đầu",
    maturity: "Ngày đáo hạn",
    basis: "Basis",
    adjustRule: "Quy tắc ngày nghỉ",
    adjusted: "Điều chỉnh lãi",
    recordDaysBefore: "Số phiên ĐKCC",
    amortPcts: "Lịch hoàn gốc %",
    callDate: "Ngày mua lại",
    callPrice: "Giá mua lại",
    spread: "Biên độ",
  };
  const PCT_KEYS = new Set(["rate", "spread"]);
  const NUM_KEYS = new Set(["par", "redemption", "callPrice", "rate", "spread", "recordDaysBefore"]);
  const DATE_KEYS = new Set(["issue", "firstCoupon", "maturity", "callDate"]);
  const SYM_RE = /^[\p{L}\p{N}._\-/]{1,40}$/u;
  const BOND_TYPE_ALIAS = new Map([["tpcp", "tpcp"], ["tpdn", "tpdn"], ["tprl", "tprl"], ["tprl-otc", "tprl-otc"], ["otc", "tprl-otc"]]);
  const ADJ_RULE_ALIAS = new Map([
    ["following", "following"], ["modified-following", "modified-following"], ["modified", "modified-following"],
    ["preceding", "preceding"], ["unadjusted", "unadjusted"],
  ]);
  const ADJUSTED_ALIAS = new Map([["no", "no"], ["yes", "yes"], ["true", "yes"], ["false", "no"], ["co", "yes"], ["khong", "no"]]);
  const PASTE_COLS = {
    sym: /^(ma( tp| trai phieu)?|(bond )?sym(bol)?|bond code|code|ticker)$/,
    bondType: /^(loai( tp| trai phieu)?|type|bond type)$/,
    par: /^(menh gia|par( value)?|face( value)?)$/,
    redemption: /^(hoan tra|gia tri hoan tra|redemption( value)?)$/,
    rate: /^(coupon( rate| %)?|lai suat( coupon)?)\s*%?$/,
    frequency: /^(f|tan suat( tra lai)?|freq(uency)?)$/,
    issue: /^(ngay )?phat hanh$|^issue( date)?$/,
    firstCoupon: /^(ngay tra lai dau|ky tra dau|first coupon( date)?)$/,
    maturity: /^(ngay )?dao han$|^maturity( date)?$/,
    basis: /^basis$|^quy uoc( dem ngay)?$/,
    adjustRule: /^(quy tac (ngay )?nghi|adjust(ment)? rule)$/,
    adjusted: /^(dieu chinh lai|adjusted)$/,
    recordDaysBefore: /^(so phien( truoc)? dkcc|record days( before)?)$/,
    amortPcts: /^(hoan goc|amort(izing)?)( ?%)?$/,
    callDate: /^(ngay )?(call|mua lai)( date)?$/,
    callPrice: /^(gia )?(call|mua lai)( price)?$/,
    spread: /^(bien do|spread)\s*%?$/,
  };
  const PASTE_ORDER = ["sym", "bondType", "par", "rate", "frequency", "issue", "maturity", "basis", "firstCoupon", "redemption", "adjustRule", "adjusted", "recordDaysBefore", "amortPcts", "callDate", "callPrice", "spread"];
  const PASTE_LABELS = { sym: "Mã TP", bondType: "Loại TP", par: "Mệnh giá", rate: "Coupon%", frequency: "f", issue: "Phát hành", maturity: "Đáo hạn", basis: "Basis" };

  let lastDeleted = null;

  const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
  const isBlank = v => v === "" || v == null;

  function termsSpec() {
    const adjustOpts = typeof BondCalcsRiskFlow !== "undefined" ? BondCalcsRiskFlow.ADJUST_OPTS : [["following", "following"], ["modified-following", "modified-following"], ["preceding", "preceding"], ["unadjusted", "unadjusted"]];
    const adjIntOpts = typeof BondCalcsRiskFlow !== "undefined" ? BondCalcsRiskFlow.ADJ_INT_OPTS : [["no", "no"], ["yes", "yes"]];
    return {
      defaults: () => ({}),
      fields: [
        { k: "bondType", type: "sel", options: BondPricingFields.BOND_TYPE_OPTS },
        { k: "par", type: "num" },
        { k: "redemption", type: "num", opt: true },
        { k: "rate", type: "pct" },
        { k: "frequency", type: "sel", options: BondPricingFields.FREQ_OPTS },
        { k: "issue", type: "date", opt: true },
        { k: "firstCoupon", type: "date", opt: true },
        { k: "maturity", type: "date" },
        { k: "basis", type: "sel", options: BondPricingFields.BASIS_OPTS },
        { k: "adjustRule", type: "sel", options: adjustOpts },
        { k: "adjusted", type: "sel", options: adjIntOpts },
        { k: "recordDaysBefore", type: "num", opt: true },
        { k: "amortPcts", type: "text", opt: true },
        { k: "callDate", type: "date", opt: true },
        { k: "callPrice", type: "num", opt: true },
        { k: "spread", type: "pct", opt: true },
      ],
    };
  }

  function normalizeSym(raw) {
    if (typeof raw !== "string") return "";
    const s = raw.trim().toUpperCase();
    return SYM_RE.test(s) ? s : "";
  }

  function sanitizeTerms(raw, { strict = false } = {}) {
    const spec = termsSpec();
    const cleaned = BondForm.sanitize(spec, raw && typeof raw === "object" ? raw : {});
    const terms = {}, errors = [];
    for (const f of spec.fields) {
      const k = f.k;
      if (!raw || typeof raw !== "object" || !(k in raw) || raw[k] === undefined) continue;
      const orig = raw[k], val = cleaned[k];
      if (f.type === "sel") {
        if (isBlank(orig)) continue;
        if (val === undefined) { if (strict) errors.push(T("{f} không hợp lệ.", { f: T(LABELS[k]) })); continue; }
        terms[k] = val;
      } else if (DATE_KEYS.has(k)) {
        if (isBlank(orig)) { if (k !== "maturity") terms[k] = ""; else if (strict) errors.push(T("{f} chưa đúng định dạng dd/mm/yyyy.", { f: T(LABELS[k]) })); continue; }
        if (typeof val !== "string") { if (strict) errors.push(T("{f} chưa đúng định dạng dd/mm/yyyy.", { f: T(LABELS[k]) })); continue; }
        const p = BondForm.parseDate(val);
        if (!Number.isInteger(p.jd)) { if (strict) errors.push(T("{f} chưa đúng định dạng dd/mm/yyyy.", { f: T(LABELS[k]) })); continue; }
        terms[k] = DayCount.toVn(p.jd);
      } else if (NUM_KEYS.has(k)) {
        if (isBlank(orig)) { if (k === "redemption" || k === "callPrice" || k === "recordDaysBefore") terms[k] = ""; continue; }
        if (typeof val !== "number" || !Number.isFinite(val)) { if (strict) errors.push(T("{f} phải là số hợp lệ.", { f: T(LABELS[k]) })); continue; }
        if ((k === "par" || k === "redemption" || k === "callPrice") && val <= 0) { if (strict) errors.push(T("{f} phải lớn hơn 0.", { f: T(LABELS[k]) })); continue; }
        if (k === "rate" && val < 0) { if (strict) errors.push(T("{f} phải lớn hơn hoặc bằng 0.", { f: T(LABELS[k]) })); continue; }
        if (k === "recordDaysBefore" && (!Number.isInteger(val) || val < 0 || val > 30)) { if (strict) errors.push(T("{f} phải là số nguyên từ 0 đến 30.", { f: T(LABELS[k]) })); continue; }
        terms[k] = val;
      } else if (k === "amortPcts") {
        if (typeof orig !== "string") { if (strict) errors.push(T("{f} không hợp lệ.", { f: T(LABELS[k]) })); continue; }
        terms[k] = String(val ?? "").trim().slice(0, 120);
      }
    }
    return { terms, errors };
  }

  function hasCoreTerms(terms) {
    return Boolean(terms && typeof terms === "object" && (
      (typeof terms.par === "number" && terms.par > 0) ||
      Boolean(terms.maturity) || Boolean(terms.bondType) || typeof terms.rate === "number"
    ));
  }

  function readAll() {
    let raw;
    try { raw = localStorage.getItem(KEY); }
    catch { return { items: [], error: T("Không đọc được hồ sơ trái phiếu từ bộ nhớ trình duyệt.") }; }
    if (!raw) return { items: [], error: null };
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { return { items: [], error: T("Dữ liệu hồ sơ trái phiếu trong bộ nhớ bị hỏng.") }; }
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.items)) {
      return { items: [], error: T("Dữ liệu hồ sơ trái phiếu trong bộ nhớ sai định dạng.") };
    }
    const items = [], seen = new Set();
    let skipped = 0;
    for (const entry of parsed.items) {
      if (items.length >= MAX_ITEMS) { skipped++; continue; }
      const sym = entry && normalizeSym(entry.sym);
      const clean = entry && entry.terms && typeof entry.terms === "object" ? sanitizeTerms(entry.terms).terms : null;
      if (!sym || seen.has(sym) || !hasCoreTerms(clean)) { skipped++; continue; }
      seen.add(sym);
      items.push({ sym, terms: clean, updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt.slice(0, 32) : "" });
    }
    return {
      items,
      error: skipped ? T("Đã bỏ qua {n} bản ghi hồ sơ không hợp lệ trong bộ nhớ.", { n: skipped }) : null,
    };
  }

  function list() { return readAll().items; }
  function get(sym) {
    const clean = normalizeSym(sym);
    return clean ? list().find(x => x.sym === clean) || null : null;
  }

  function write(items) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, items: items.slice(0, MAX_ITEMS) }));
      return { ok: true, error: null };
    } catch {
      return { ok: false, error: T("Không lưu được hồ sơ trái phiếu. Bộ nhớ trình duyệt đầy hoặc bị chặn.") };
    }
  }

  const nowStamp = () => new Date().toISOString().slice(0, 16).replace("T", " ");

  function upsert(sym, rawTerms, { replace = false } = {}) {
    const cleanSym = normalizeSym(sym);
    if (!cleanSym) return { ok: false, item: null, error: T("Mã trái phiếu không hợp lệ (1–40 ký tự chữ, số, ., _, -, /).") };
    const { terms, errors } = sanitizeTerms(rawTerms, { strict: true });
    if (errors.length) return { ok: false, item: null, error: errors.join(" ") };
    const existing = list();
    const idx = existing.findIndex(x => x.sym === cleanSym);
    const merged = idx >= 0 && !replace ? { ...existing[idx].terms, ...terms } : terms;
    if (!hasCoreTerms(merged)) return { ok: false, item: null, error: T("Chưa có điều khoản trái phiếu hợp lệ để lưu.") };
    if (idx < 0 && existing.length >= MAX_ITEMS) return { ok: false, item: null, error: T("Hồ sơ tối đa {n} mã. Hãy xoá bớt trước khi thêm mới.", { n: MAX_ITEMS }) };
    const item = { sym: cleanSym, terms: merged, updatedAt: nowStamp() };
    const next = idx >= 0 ? existing.map((x, i) => (i === idx ? item : x)) : [item, ...existing];
    const w = write(next);
    return w.ok ? { ok: true, item, error: null } : { ok: false, item: null, error: w.error };
  }

  function remove(sym) {
    const cleanSym = normalizeSym(sym);
    const existing = list();
    const idx = existing.findIndex(x => x.sym === cleanSym);
    if (idx < 0) return { ok: false, error: T("Không tìm thấy mã “{s}”.", { s: String(sym || "") }) };
    const next = existing.filter((_, i) => i !== idx);
    const w = write(next);
    if (!w.ok) return w;
    lastDeleted = { item: existing[idx], index: idx };
    return { ok: true, item: existing[idx], error: null };
  }

  function canUndoDelete() { return Boolean(lastDeleted); }

  function undoDelete() {
    if (!lastDeleted) return { ok: false, item: null, error: T("Không có mã vừa xoá để hoàn tác.") };
    const existing = list();
    const idx = existing.findIndex(x => x.sym === lastDeleted.item.sym);
    if (idx < 0 && existing.length >= MAX_ITEMS) return { ok: false, item: null, error: T("Hồ sơ tối đa {n} mã. Hãy xoá bớt trước khi thêm mới.", { n: MAX_ITEMS }) };
    const next = existing.slice();
    if (idx >= 0) next[idx] = lastDeleted.item;
    else next.splice(Math.min(lastDeleted.index, next.length), 0, lastDeleted.item);
    const w = write(next);
    if (!w.ok) return { ok: false, item: null, error: w.error };
    const restored = lastDeleted.item;
    lastDeleted = null;
    return { ok: true, item: restored, error: null };
  }

  const specTermKeys = spec => (spec && spec.fields ? spec.fields.map(f => f.k).filter(k => TERM_KEYS.includes(k)) : []);
  const hasTermsForSpec = spec => specTermKeys(spec).some(k => k !== "basis");

  function extractFromForm(spec, vals) {
    const out = {};
    for (const k of specTermKeys(spec)) if (vals && k in vals) out[k] = vals[k];
    return out;
  }

  function sameVal(k, a, b) {
    if (isBlank(a) && isBlank(b)) return true;
    if (isBlank(a) || isBlank(b)) return false;
    if (NUM_KEYS.has(k) && typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-10;
    if (DATE_KEYS.has(k) && Number.isInteger(DayCount.toJd(a))) return DayCount.toJd(a) === DayCount.toJd(b);
    return String(a).trim() === String(b).trim();
  }

  const OPTIONAL_TERMS = new Set(["redemption", "issue", "firstCoupon", "callDate", "callPrice", "amortPcts"]);
  const RULE_TERMS = new Set(["adjustRule", "adjusted", "recordDaysBefore"]);

  // An optional term absent from the profile means "none", so another bond's value must not survive in the form.
  function bookTerms(spec, terms) {
    const out = {};
    for (const k of specTermKeys(spec)) {
      if (k in terms) out[k] = terms[k];
      else if (OPTIONAL_TERMS.has(k)) out[k] = "";
      else if (RULE_TERMS.has(k)) out[k] = spec.fields.find(f => f.k === k).def;
    }
    return out;
  }

  function missingTerms(spec, terms) {
    if (!terms) return [];
    const known = bookTerms(spec, terms);
    return specTermKeys(spec).filter(k => !(k in known)).map(k => ({ k, label: LABELS[k] || k }));
  }

  function diffTerms(spec, vals, terms) {
    if (!terms) return [];
    const diffs = [];
    for (const [k, bookVal] of Object.entries(bookTerms(spec, terms))) {
      const formVal = vals ? vals[k] : undefined;
      if (!sameVal(k, formVal, bookVal)) diffs.push({ k, label: LABELS[k] || k, formVal, bookVal });
    }
    return diffs;
  }

  function applyTerms(spec, vals, terms) {
    const next = { ...(vals || {}) }, changed = [];
    if (!terms) return { vals: next, changed };
    for (const [k, v] of Object.entries(bookTerms(spec, terms))) {
      if (!sameVal(k, next[k], v)) { next[k] = v; changed.push(k); }
    }
    return { vals: next, changed };
  }

  function formatTerm(k, v) {
    if (isBlank(v)) return "—";
    if (PCT_KEYS.has(k) && typeof v === "number") return Num.pct(v, 4);
    if (k === "par" || k === "redemption" || k === "callPrice") return typeof v === "number" ? Num.fmt(v, 0) + " " + T("đ") : String(v);
    if (k === "bondType") return String(v).toUpperCase();
    return String(v);
  }

  function buildPreviewRow(sym, terms, existingMap, line) {
    const cur = existingMap.get(sym);
    if (!cur) return { status: "add", sym, terms, changes: [], error: "", line };
    const changes = [];
    for (const k of TERM_KEYS) {
      if (!(k in terms)) continue;
      if (!sameVal(k, cur.terms[k], terms[k])) {
        changes.push({ k, label: LABELS[k] || k, from: formatTerm(k, cur.terms[k]), to: formatTerm(k, terms[k]) });
      }
    }
    return { status: changes.length ? "update" : "same", sym, terms: { ...cur.terms, ...terms }, changes, error: "", line };
  }

  function exportJson() {
    return JSON.stringify({ v: 1, kind: "vn-securities-calculator-bonds", exportedAt: new Date().toISOString(), items: list() }, null, 2);
  }

  function previewJsonImport(text) {
    let parsed;
    try { parsed = JSON.parse(String(text || "")); }
    catch { return { rows: [], notes: [], fatal: T("✖ File JSON không hợp lệ.") }; }
    const rawItems = Array.isArray(parsed) ? parsed : (parsed && parsed.v === 1 && Array.isArray(parsed.items) ? parsed.items : null);
    if (!rawItems) return { rows: [], notes: [], fatal: T("✖ Không tìm thấy danh sách hồ sơ trái phiếu hợp lệ trong JSON.") };
    const existingMap = new Map(list().map(x => [x.sym, x]));
    const rows = [], seen = new Set();
    rawItems.forEach((entry, idx) => {
      const line = idx + 1;
      if (!entry || typeof entry !== "object") {
        rows.push({ status: "error", sym: "", terms: null, changes: [], error: T("Dòng {n}: bản ghi không phải đối tượng hợp lệ.", { n: line }), line });
        return;
      }
      const sym = normalizeSym(entry.sym);
      if (!sym) {
        rows.push({ status: "error", sym: String(entry.sym ?? "").slice(0, 20), terms: null, changes: [], error: T("Dòng {n}: mã trái phiếu không hợp lệ hoặc chứa ký tự cấm.", { n: line }), line });
        return;
      }
      if (!entry.terms || typeof entry.terms !== "object" || Array.isArray(entry.terms)) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: thiếu đối tượng điều khoản (terms).", { n: line }), line });
        return;
      }
      const { terms, errors } = sanitizeTerms(entry.terms, { strict: true });
      if (errors.length) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: {m}", { n: line, m: errors.join(" ") }), line });
        return;
      }
      if (typeof terms.par !== "number" || !terms.maturity) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: cần có mệnh giá và ngày đáo hạn.", { n: line }), line });
        return;
      }
      if (seen.has(sym)) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: trùng mã “{s}” trong file.", { n: line, s: sym }), line });
        return;
      }
      seen.add(sym);
      rows.push(buildPreviewRow(sym, terms, existingMap, line));
    });
    return { rows, notes: [], fatal: "" };
  }

  function previewPasteImport(text) {
    if (!String(text ?? "").trim()) return { rows: [], notes: [], fatal: T("Chưa có dữ liệu để đọc.") };
    const tbl = PasteTable.table(text, { cols: PASTE_COLS, order: PASTE_ORDER, need: ["sym", "par", "maturity"], labels: PASTE_LABELS, min: 7, optionalFrom: 8 });
    const existingMap = new Map(list().map(x => [x.sym, x]));
    const rows = [], seen = new Set();
    for (const row of tbl.rows) {
      if (row.problem) { rows.push({ status: "error", sym: "", terms: null, changes: [], error: row.problem, line: row.n }); continue; }
      const rawSym = tbl.text(row, "sym"), sym = normalizeSym(rawSym);
      if (!sym) { rows.push({ status: "error", sym: rawSym.slice(0, 20), terms: null, changes: [], error: T("Dòng {n}: mã trái phiếu không hợp lệ hoặc chứa ký tự cấm.", { n: row.n }), line: row.n }); continue; }
      if (seen.has(sym)) { rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: trùng mã “{s}” trong bảng.", { n: row.n, s: sym }), line: row.n }); continue; }
      const raw = {}, errs = [];
      const typeTxt = tbl.text(row, "bondType");
      if (typeTxt) {
        const mapped = BOND_TYPE_ALIAS.get(fold(typeTxt));
        if (!mapped) errs.push(T("loại TP “{s}” không hợp lệ", { s: typeTxt }));
        else raw.bondType = mapped;
      }
      const par = tbl.num(row, "par").value;
      if (!Number.isFinite(par) || par <= 0) errs.push(T("mệnh giá phải lớn hơn 0"));
      else raw.par = par;
      const rateTxt = tbl.text(row, "rate");
      if (rateTxt) {
        const ratePct = tbl.rate(row, "rate").value;
        if (!Number.isFinite(ratePct) || ratePct < 0) errs.push(T("coupon% phải là số ≥ 0"));
        else raw.rate = ratePct / 100;
      }
      const freqTxt = tbl.text(row, "frequency");
      if (freqTxt) {
        const freq = String(Number(freqTxt));
        if (!["1", "2", "4", "12"].includes(freq)) errs.push(T("tần suất phải là 1, 2, 4 hoặc 12"));
        else raw.frequency = freq;
      }
      const matJd = tbl.date(row, "maturity");
      if (!Number.isInteger(matJd)) errs.push(T("ngày đáo hạn không hợp lệ"));
      else raw.maturity = DayCount.toVn(matJd);
      for (const dk of ["issue", "firstCoupon", "callDate"]) {
        const txt = tbl.text(row, dk);
        if (!txt) continue;
        const jd = tbl.date(row, dk);
        if (!Number.isInteger(jd)) errs.push(T("{f} không hợp lệ", { f: T(LABELS[dk]) }));
        else raw[dk] = DayCount.toVn(jd);
      }
      const basisTxt = tbl.text(row, "basis");
      if (basisTxt) {
        if (!/^[0-4]$/.test(basisTxt.trim())) errs.push(T("basis phải từ 0 đến 4"));
        else raw.basis = basisTxt.trim();
      }
      for (const nk of ["redemption", "callPrice"]) {
        const txt = tbl.text(row, nk);
        if (!txt) continue;
        const v = tbl.num(row, nk).value;
        if (!Number.isFinite(v) || v <= 0) errs.push(T("{f} phải lớn hơn 0", { f: T(LABELS[nk]) }));
        else raw[nk] = v;
      }
      const spreadTxt = tbl.text(row, "spread");
      if (spreadTxt) {
        const v = tbl.rate(row, "spread").value;
        if (!Number.isFinite(v)) errs.push(T("biên độ không hợp lệ"));
        else raw.spread = v / 100;
      }
      const recTxt = tbl.text(row, "recordDaysBefore");
      if (recTxt) {
        const v = tbl.num(row, "recordDaysBefore").value;
        if (!Number.isInteger(v) || v < 0 || v > 30) errs.push(T("số phiên ĐKCC phải từ 0 đến 30"));
        else raw.recordDaysBefore = v;
      }
      const adjTxt = tbl.text(row, "adjustRule");
      if (adjTxt) {
        const m = ADJ_RULE_ALIAS.get(fold(adjTxt));
        if (!m) errs.push(T("quy tắc ngày nghỉ không hợp lệ"));
        else raw.adjustRule = m;
      }
      const adjIntTxt = tbl.text(row, "adjusted");
      if (adjIntTxt) {
        const m = ADJUSTED_ALIAS.get(fold(adjIntTxt));
        if (!m) errs.push(T("điều chỉnh lãi không hợp lệ"));
        else raw.adjusted = m;
      }
      const amortTxt = tbl.text(row, "amortPcts");
      if (amortTxt) raw.amortPcts = amortTxt;
      if (errs.length) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: {m}", { n: row.n, m: errs.join("; ") }), line: row.n });
        continue;
      }
      const clean = sanitizeTerms(raw, { strict: true });
      if (clean.errors.length) {
        rows.push({ status: "error", sym, terms: null, changes: [], error: T("Dòng {n}: {m}", { n: row.n, m: clean.errors.join(" ") }), line: row.n });
        continue;
      }
      seen.add(sym);
      rows.push(buildPreviewRow(sym, clean.terms, existingMap, row.n));
    }
    return { rows, notes: tbl.notes(), fatal: "" };
  }

  function applyPreview(previewRows) {
    const existing = list();
    const bySym = new Map(existing.map(x => [x.sym, x]));
    const stamp = nowStamp();
    let added = 0, updated = 0;
    for (const r of previewRows || []) {
      if (r.status !== "add" && r.status !== "update") continue;
      if (!bySym.has(r.sym)) {
        if (bySym.size >= MAX_ITEMS) return { ok: false, added: 0, updated: 0, error: T("Hồ sơ tối đa {n} mã. Hãy xoá bớt trước khi nhập thêm.", { n: MAX_ITEMS }) };
        bySym.set(r.sym, { sym: r.sym, terms: r.terms, updatedAt: stamp });
        added++;
      } else {
        bySym.set(r.sym, { sym: r.sym, terms: r.terms, updatedAt: stamp });
        updated++;
      }
    }
    if (!added && !updated) return { ok: true, added: 0, updated: 0, error: null };
    const w = write([...bySym.values()]);
    return w.ok ? { ok: true, added, updated, error: null } : { ok: false, added: 0, updated: 0, error: w.error };
  }

  return {
    KEY, MAX_ITEMS, TERM_KEYS, LABELS,
    normalizeSym, sanitizeTerms, readAll, list, get, write,
    upsert, remove, canUndoDelete, undoDelete,
    specTermKeys, hasTermsForSpec, extractFromForm, diffTerms, missingTerms, applyTerms, formatTerm,
    exportJson, previewJsonImport, previewPasteImport, applyPreview,
  };
})();
