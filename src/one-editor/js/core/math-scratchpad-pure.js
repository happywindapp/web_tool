// Safe live math scratchpad evaluator (Soulver / Numi style) — zero eval / new Function.
// Supports arithmetic, %, k/m/b suffixes, variables, prev/ans, sum/avg/min/max, unit conversions, and date math.
const MathScratchpadPure = (() => {
  const DATA = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4, pb: 1024 ** 5 };
  const LEN = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
  const WT = { mg: 0.001, g: 1, kg: 1000, t: 1e6, oz: 28.349523125, lb: 453.59237 };
  const TIME = { ms: 0.001, s: 1, sec: 1, min: 60, h: 3600, hr: 3600, d: 86400, day: 86400, days: 86400, wk: 604800, week: 604800 };

  function findGroup(u) {
    const k = u.toLowerCase();
    if (Object.hasOwn(DATA, k)) return { map: DATA, key: k, label: u.toUpperCase() };
    if (Object.hasOwn(LEN, k)) return { map: LEN, key: k, label: k };
    if (Object.hasOwn(WT, k)) return { map: WT, key: k, label: k };
    if (Object.hasOwn(TIME, k)) return { map: TIME, key: k, label: k };
    if (["c", "f", "k"].includes(k)) return { temp: true, key: k, label: k.toUpperCase() };
    return null;
  }

  function convertTemp(val, from, to) {
    const c = from === "c" ? val : from === "f" ? (val - 32) * 5 / 9 : val - 273.15;
    return to === "c" ? c : to === "f" ? c * 9 / 5 + 32 : c + 273.15;
  }

  function convertUnit(val, from, to) {
    const a = findGroup(from), b = findGroup(to);
    if (!a || !b) return null;
    if (a.temp && b.temp) return { value: convertTemp(val, a.key, b.key), unit: to.toUpperCase() };
    if (a.map && a.map === b.map) return { value: val * a.map[a.key] / b.map[b.key], unit: to };
    return null;
  }

  function parseDate(s) {
    if (/^today$/i.test(s)) { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }

  const fmtDate = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

  function fmtNum(n) {
    if (!Number.isFinite(n)) return "";
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return n.toExponential(4);
    const rounded = Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n) : +n.toFixed(6);
    return rounded.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }

  // Recursive descent parser: expr = addSub, supports +, -, *, /, ^, (), unary +/-, postfix %, k/m/b, identifiers.
  function evalExpr(src, vars, blockNums) {
    const s = src.trim();
    if (!s) return null;
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if ("+-*/^()".includes(ch)) { tokens.push({ t: "op", v: ch }); i++; continue; }
      if (ch === "%") { tokens.push({ t: "pct" }); i++; continue; }
      if (ch === ",") { i++; continue; }
      if (/\d/.test(ch) || (ch === "." && /\d/.test(s[i + 1] || ""))) {
        let j = i;
        while (j < s.length && /[\d._,]/.test(s[j])) j++;
        let v = parseFloat(s.slice(i, j).replace(/[,_]/g, ""));
        if (Number.isNaN(v)) return null;
        const suf = s[j] && /[kmbKMB]/.test(s[j]) && !/[A-Za-z]/.test(s[j + 1] || "") ? s[j].toLowerCase() : "";
        if (suf === "k") { v *= 1e3; j++; }
        else if (suf === "m") { v *= 1e6; j++; }
        else if (suf === "b") { v *= 1e9; j++; }
        tokens.push({ t: "num", v });
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i;
        while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
        tokens.push({ t: "id", v: s.slice(i, j) });
        i = j;
        continue;
      }
      return null;
    }
    if (!tokens.length) return null;

    let pos = 0;
    const peek = () => tokens[pos];
    const eat = () => tokens[pos++];

    function parseAdd() {
      let left = parseMul();
      if (left == null) return null;
      while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
        const op = eat().v;
        const start = pos;
        let right = parseMul();
        if (right == null) return null;
        // "100 + 15%" means 100 * 1.15; "100 - 15%" means 100 * 0.85
        const isDirectPct = tokens[pos - 1]?.t === "pct" && pos - start === 2;
        if (isDirectPct) right = left * right;
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }
    function parseMul() {
      let left = parsePow();
      if (left == null) return null;
      while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
        const op = eat().v;
        const right = parsePow();
        if (right == null) return null;
        if (op === "/" && right === 0) return NaN;
        left = op === "*" ? left * right : left / right;
      }
      return left;
    }
    function parsePow() {
      let left = parseUnary();
      if (left == null) return null;
      if (peek()?.t === "op" && peek().v === "^") {
        eat();
        const right = parsePow();
        if (right == null) return null;
        left = Math.pow(left, right);
      }
      return left;
    }
    function parseUnary() {
      if (peek()?.t === "op" && peek().v === "+") { eat(); return parseUnary(); }
      if (peek()?.t === "op" && peek().v === "-") { eat(); const v = parseUnary(); return v == null ? null : -v; }
      return parsePrimary();
    }
    function parsePrimary() {
      const tk = eat();
      if (!tk) return null;
      let val = null;
      if (tk.t === "num") val = tk.v;
      else if (tk.t === "id") {
        const low = tk.v.toLowerCase();
        if (low === "pi") val = Math.PI;
        else if (low === "e") val = Math.E;
        else if (["sum", "total"].includes(low)) val = blockNums.reduce((a, b) => a + b, 0);
        else if (low === "avg" || low === "mean") val = blockNums.length ? blockNums.reduce((a, b) => a + b, 0) / blockNums.length : 0;
        else if (low === "min") val = blockNums.length ? Math.min(...blockNums) : 0;
        else if (low === "max") val = blockNums.length ? Math.max(...blockNums) : 0;
        else if (Object.hasOwn(vars, tk.v)) val = vars[tk.v];
        else if (Object.hasOwn(vars, low)) val = vars[low];
        else return null;
      } else if (tk.t === "op" && tk.v === "(") {
        val = parseAdd();
        if (peek()?.t !== "op" || peek().v !== ")") return null;
        eat();
      } else return null;
      while (peek()?.t === "pct") { eat(); val /= 100; }
      return val;
    }
    const res = parseAdd();
    return pos === tokens.length && typeof res === "number" ? res : null;
  }

  function evaluate(text) {
    const lines = String(text || "").split(/\r?\n/);
    const vars = Object.create(null);
    let block = [], prev = null;
    const out = [];

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const stripped = raw.replace(/\s*(?:#|\/\/).*$/, "").trim();
      if (!stripped) { block = []; out.push(null); continue; }

      // Variable assignment: name = expr
      let assignName = null, expr = stripped;
      const am = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(stripped);
      if (am) { assignName = am[1]; expr = am[2].trim(); }

      // Date diff / add: "2026-12-31 - 2026-12-24", "today + 7 days"
      const dd = /^(today|\d{4}-\d{1,2}-\d{1,2})\s*-\s*(today|\d{4}-\d{1,2}-\d{1,2})$/i.exec(expr);
      if (dd) {
        const a = parseDate(dd[1]), b = parseDate(dd[2]);
        if (a && b) {
          const days = Math.round((a - b) / 86400000);
          out.push({ line: i + 1, value: days, display: days + " d" });
          prev = days; vars.prev = vars.ans = days; block.push(days);
          if (assignName) vars[assignName] = days;
          continue;
        }
      }
      const da = /^(today|\d{4}-\d{1,2}-\d{1,2})\s*([+-])\s*(\d+)\s*(d|day|days|w|wk|week|weeks)?$/i.exec(expr);
      if (da) {
        const a = parseDate(da[1]);
        if (a) {
          const mult = /^w/i.test(da[4] || "") ? 7 : 1;
          const n = +da[3] * mult * (da[2] === "-" ? -1 : 1);
          const next = new Date(a.getFullYear(), a.getMonth(), a.getDate() + n);
          out.push({ line: i + 1, value: null, display: fmtDate(next) });
          continue;
        }
      }

      // Percentage of: "20% of 500"
      const pm = /^(.+?)\s*%\s+of\s+(.+)$/i.exec(expr);
      if (pm) {
        const a = evalExpr(pm[1], vars, block), b = evalExpr(pm[2], vars, block);
        if (a != null && b != null && Number.isFinite(a) && Number.isFinite(b)) {
          const val = (a / 100) * b;
          out.push({ line: i + 1, value: val, display: fmtNum(val) });
          prev = val; vars.prev = vars.ans = val; block.push(val);
          if (assignName) vars[assignName] = val;
          continue;
        }
      }

      // Unit conversion: "512 MB in GB" or "100 C to F"
      const um = /^(-?\d[\d.,_]*(?:\s*[kmb](?![A-Za-z]))?)\s*([A-Za-z]+)\s+(?:in|to|->)\s+([A-Za-z]+)$/i.exec(expr);
      if (um) {
        const v0 = evalExpr(um[1], vars, block);
        const conv = v0 != null ? convertUnit(v0, um[2], um[3]) : null;
        if (conv && Number.isFinite(conv.value)) {
          out.push({ line: i + 1, value: conv.value, display: fmtNum(conv.value) + " " + conv.unit });
          prev = conv.value; vars.prev = vars.ans = conv.value; block.push(conv.value);
          if (assignName) vars[assignName] = conv.value;
          continue;
        }
      }

      const isAgg = /^(sum|total|avg|mean|min|max)$/i.test(expr);
      const val = evalExpr(expr, vars, block);
      if (val != null && Number.isFinite(val)) {
        out.push({ line: i + 1, value: val, display: fmtNum(val) });
        prev = val; vars.prev = vars.ans = val;
        if (!isAgg) block.push(val);
        if (assignName) vars[assignName] = val;
      } else {
        out.push(null);
      }
    }
    return out;
  }

  return { evaluate, fmtNum, convertUnit };
})();
