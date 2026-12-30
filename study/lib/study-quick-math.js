// Bộ tính biểu thức toán thuần JS (không eval/Function) cho máy tính bỏ túi trong phòng thi.
const StudyQuickMath = (() => {
  const MAX_LEN = 200, MAX_DEPTH = 20;
  const FUNCS = { sqrt: Math.sqrt, ln: Math.log, log: Math.log10, abs: Math.abs };

  function normalize(raw) {
    let s = String(raw || "").trim();
    if (s.length > MAX_LEN) return { s, warnings: [], tooLong: true };
    s = s.replace(/[×x]/gi, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");
    // Chuyển số có nhiều nhóm nghìn (1.234,5 | 1,234.5 | 1.000.000 | 1,000,000).
    s = s.replace(/\b\d{1,3}(?:\.\d{3})+,\d+\b/g, m => m.replace(/\./g, "").replace(",", "."));
    s = s.replace(/\b\d{1,3}(?:,\d{3})+\.\d+\b/g, m => m.replace(/,/g, ""));
    s = s.replace(/(?<![\d.,])\d{1,3}(?:\.\d{3}){2,}(?![\d.,])/g, m => m.replace(/\./g, ""));
    s = s.replace(/(?<![\d.,])\d{1,3}(?:,\d{3}){2,}(?![\d.,])/g, m => m.replace(/,/g, ""));
    // Một nhóm 3 chữ số (vd 100.000, 1,000) là mơ hồ: giữ cách hiểu thập phân nhưng cảnh báo.
    const warnings = [], seen = new Set();
    s.replace(/(?<![\d.,])([1-9]\d{0,2})([.,])(\d{3})(?![\d.,])/g, (m, intP, _sep, frac) => {
      if (!seen.has(m)) {
        seen.add(m);
        warnings.push(`Đang hiểu ${m} là ${Number(`${intP}.${frac}`)}. Gõ ${intP}${frac} nếu là hàng nghìn.`);
      }
      return m;
    });
    s = s.replace(/(\d),(\d)/g, "$1.$2");
    return { s, warnings, tooLong: false };
  }

  function tokenize(src) {
    const out = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < src.length && /[0-9.]/.test(src[j])) j++;
        if (src[j] === "e" || src[j] === "E") {
          let k = j + 1;
          if (src[k] === "+" || src[k] === "-") k++;
          if (/[0-9]/.test(src[k] || "")) { while (k < src.length && /[0-9]/.test(src[k])) k++; j = k; }
        }
        const n = Number(src.slice(i, j));
        if (!Number.isFinite(n)) throw new Error("Số không hợp lệ");
        out.push({ t: "num", v: n }); i = j; continue;
      }
      if (/[a-zA-Z]/.test(ch)) {
        let j = i;
        while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
        out.push({ t: "id", v: src.slice(i, j).toLowerCase() }); i = j; continue;
      }
      if ("+-*/^()%".includes(ch)) { out.push({ t: "op", v: ch }); i++; continue; }
      throw new Error("Ký tự không hỗ trợ: " + ch);
    }
    return out;
  }

  function evaluate(raw, ans = 0) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return { ok: false, error: "Nhập biểu thức cần tính" };
    if (trimmed.length > MAX_LEN) return { ok: false, error: "Biểu thức quá dài (tối đa 200 ký tự)" };
    const { s: src, warnings } = normalize(trimmed);
    let tokens;
    try { tokens = tokenize(src); } catch (e) { return { ok: false, error: e.message }; }
    if (!tokens.length) return { ok: false, error: "Biểu thức rỗng" };

    let pos = 0, depth = 0;
    const peek = () => tokens[pos] || null;
    const eat = v => { const tk = peek(); if (tk && tk.t === "op" && tk.v === v) { pos++; return true; } return false; };

    function parseExpr() {
      let left = parseTerm();
      while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
        const op = tokens[pos++].v, right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parseUnary();
      while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
        const op = tokens[pos++].v, right = parseUnary();
        if (op === "/" && right === 0) throw new Error("Không thể chia cho 0");
        left = op === "*" ? left * right : left / right;
      }
      return left;
    }

    function parseUnary() {
      if (eat("+")) return parseUnary();
      if (eat("-")) return -parseUnary();
      return parsePower();
    }

    function parsePower() {
      let base = parsePostfix();
      if (eat("^")) {
        const exp = parseUnary();
        base = Math.pow(base, exp);
      }
      return base;
    }

    function parsePostfix() {
      let val = parsePrimary();
      while (eat("%")) val /= 100;
      return val;
    }

    function parsePrimary() {
      const tk = peek();
      if (!tk) throw new Error("Thiếu toán hạng");
      if (tk.t === "num") { pos++; return tk.v; }
      if (tk.t === "id") {
        pos++;
        if (tk.v === "ans") return Number.isFinite(ans) ? ans : 0;
        if (tk.v === "e") return Math.E;
        if (tk.v === "pi") return Math.PI;
        if (FUNCS[tk.v]) {
          if (!eat("(")) throw new Error(`Cần dấu ngoặc sau ${tk.v}`);
          if (++depth > MAX_DEPTH) throw new Error("Ngoặc lồng quá sâu");
          const arg = parseExpr();
          if (!eat(")")) throw new Error("Thiếu dấu ngoặc đóng )");
          depth--;
          const out = FUNCS[tk.v](arg);
          if (!Number.isFinite(out)) throw new Error(`Giá trị ngoài miền xác định của ${tk.v}`);
          return out;
        }
        throw new Error("Không hiểu hàm/hằng: " + tk.v);
      }
      if (eat("(")) {
        if (++depth > MAX_DEPTH) throw new Error("Ngoặc lồng quá sâu");
        const val = parseExpr();
        if (!eat(")")) throw new Error("Thiếu dấu ngoặc đóng )");
        depth--;
        return val;
      }
      throw new Error("Cú pháp không hợp lệ");
    }

    try {
      const val = parseExpr();
      if (pos < tokens.length) return { ok: false, error: "Thừa ký tự cuối biểu thức" };
      if (!Number.isFinite(val)) return { ok: false, error: "Kết quả không xác định" };
      const out = { ok: true, value: Math.abs(val) < 1e-12 ? 0 : val };
      if (warnings.length) out.warning = warnings.join(" ");
      return out;
    } catch (e) {
      return { ok: false, error: e.message || "Biểu thức không hợp lệ" };
    }
  }

  function format(val) {
    if (!Number.isFinite(val)) return "—";
    const rounded = Math.round(val * 1e6) / 1e6;
    return rounded.toLocaleString("vi", { maximumFractionDigits: 6 });
  }

  return { evaluate, format };
})();
