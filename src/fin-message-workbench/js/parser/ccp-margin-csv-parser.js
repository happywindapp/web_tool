// Read-only parser for CCP margin CSV attachments (903 NVKQ, 913 EOD balance); detects type by header only, uses BigInt decimals.
const FinCcpCsv = (() => {
  const MAX_BYTES = 5 * 1024 * 1024;
  const SCHEMA = {
    "903": {
      headers: ["MA_TVBT", "MA_NHLKTT", "SO_TK", "NVKQ_T1", "NVKQ_T", "TONG_NVKQ"],
      numCols: ["NVKQ_T1", "NVKQ_T", "TONG_NVKQ"],
      unverified: false,
    },
    "913": {
      headers: ["MA_TVBT", "LOAI_TK", "SO_DU_DAU_NGAY", "PS_TANG", "PS_GIAM", "SO_DU_CUOI_NGAY"],
      numCols: ["SO_DU_DAU_NGAY", "PS_TANG", "PS_GIAM", "SO_DU_CUOI_NGAY"],
      unverified: true,
    },
  };

  const baseName = n => String(n || "").split(/[\\/]/).pop() || "";
  const refFromName = name => {
    const m = /-([A-Za-z0-9]{6,16})-/.exec(baseName(name));
    return m ? m[1] : "";
  };

  function byteLen(s) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).length;
    let n = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      n += c < 0x80 ? 1 : c < 0x800 ? 2 : (c >= 0xD800 && c <= 0xDBFF ? (i++, 4) : 3);
    }
    return n;
  }

  // RFC 4180 single-line splitter (comma separator only; preserves quote escapes).
  function splitLine(line) {
    const out = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  // Exact scaled decimal backed by BigInt (avoids IEEE-754 drift on large VND amounts).
  function decParse(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return { empty: true, ok: false };
    const m = /^(-)?(\d+)(?:[.,](\d+))?$/.exec(s);
    if (!m) return { empty: false, ok: false };
    const sign = m[1] ? -1n : 1n;
    const frac = m[3] || "";
    const v = sign * BigInt(m[2] + frac);
    return { empty: false, ok: true, v, scale: frac.length, raw: s };
  }

  function pow10(n) {
    let r = 1n;
    for (let i = 0; i < n; i++) r *= 10n;
    return r;
  }

  function decAlign(a, b) {
    const scale = Math.max(a.scale, b.scale);
    return [a.v * pow10(scale - a.scale), b.v * pow10(scale - b.scale), scale];
  }

  function decAdd(a, b) {
    const [va, vb, scale] = decAlign(a, b);
    return { v: va + vb, scale, ok: true };
  }

  function decSub(a, b) {
    const [va, vb, scale] = decAlign(a, b);
    return { v: va - vb, scale, ok: true };
  }

  function decEq(a, b) {
    if (!a || !b || !a.ok || !b.ok) return false;
    const [va, vb] = decAlign(a, b);
    return va === vb;
  }

  function decToString(d) {
    if (!d || !d.ok) return "";
    const neg = d.v < 0n;
    const abs = (neg ? -d.v : d.v).toString();
    if (!d.scale) return (neg ? "-" : "") + abs;
    const pad = abs.padStart(d.scale + 1, "0");
    const i = pad.length - d.scale;
    const frac = pad.slice(i).replace(/0+$/, "");
    return (neg ? "-" : "") + pad.slice(0, i) + (frac ? "." + frac : "");
  }

  function decToNumber(d) {
    const s = decToString(d);
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function detectKind(cols) {
    const norm = cols.map(c => c.trim().toUpperCase());
    for (const [kind, spec] of Object.entries(SCHEMA)) {
      if (norm.length === spec.headers.length && spec.headers.every((h, i) => norm[i] === h)) return kind;
    }
    return null;
  }

  function parse(name, text) {
    const ref = refFromName(name);
    const rawText = typeof text === "string" ? text : "";
    if (byteLen(rawText) > MAX_BYTES) {
      return {
        kind: null, ref, headers: [], rows: [], tooLarge: true,
        issues: [{ level: "error", line: 1, col: 1, ruleId: "ccp.csv-too-large", msg: "File CSV vượt trần 5 MB", params: {} }],
      };
    }
    const clean = rawText.charCodeAt(0) === 0xFEFF ? rawText.slice(1) : rawText;
    const lines = clean.split(/\r\n|\n|\r/);
    let headIdx = 0;
    while (headIdx < lines.length && !lines[headIdx].trim()) headIdx++;
    if (headIdx >= lines.length) return { kind: null, ref, headers: [], rows: [], issues: [] };

    const headCols = splitLine(lines[headIdx]).map(c => c.trim());
    const kind = detectKind(headCols);
    if (!kind) return { kind: null, ref, headers: headCols, rows: [], issues: [] };

    const spec = SCHEMA[kind];
    const rows = [], issues = [];

    for (let i = headIdx + 1; i < lines.length; i++) {
      const rawLine = lines[i];
      if (!rawLine.trim()) continue;
      const lineNo = i + 1;
      const cols = splitLine(rawLine).map(c => c.trim());
      const rowIssues = [];
      const addIssue = (level, ruleId, msg, params = {}) => {
        const it = { level, line: lineNo, col: 1, ruleId, msg, params };
        rowIssues.push(it);
        issues.push(it);
      };

      if (cols.length !== spec.headers.length) {
        addIssue("error", "ccp.csv-cols", "Dòng {line}: số cột không khớp (có {got}, cần {want})", { line: lineNo, got: cols.length, want: spec.headers.length });
      }

      const values = {}, nums = {};
      spec.headers.forEach((h, k) => { values[h] = k < cols.length ? cols[k] : ""; });
      let allNumsOk = cols.length === spec.headers.length;
      if (cols.length === spec.headers.length) {
        for (const col of spec.numCols) {
          const d = decParse(values[col]);
          if (d.empty) {
            allNumsOk = false;
            addIssue("error", "ccp.csv-empty-num", "Dòng {line}: ô {col} bị trống", { line: lineNo, col });
          } else if (!d.ok) {
            allNumsOk = false;
            addIssue("error", "ccp.csv-bad-num", "Dòng {line}: ô {col} không phải số", { line: lineNo, col });
          } else nums[col] = d;
        }
      }

      if (kind === "903" && allNumsOk) {
        if (!decEq(decAdd(nums.NVKQ_T1, nums.NVKQ_T), nums.TONG_NVKQ)) {
          addIssue("warn", "ccp.csv-903-sum", "Dòng {line}: NVKQ_T1 + NVKQ_T khác TONG_NVKQ", { line: lineNo });
        }
      } else if (kind === "913" && allNumsOk) {
        const calc = decSub(decAdd(nums.SO_DU_DAU_NGAY, nums.PS_TANG), nums.PS_GIAM);
        if (!decEq(calc, nums.SO_DU_CUOI_NGAY)) {
          addIssue("warn", "ccp.csv-913-balance", "Dòng {line}: SO_DU_DAU_NGAY + PS_TANG − PS_GIAM khác SO_DU_CUOI_NGAY", { line: lineNo });
        }
      }

      rows.push({ line: lineNo, values, nums, allNumsOk, issues: rowIssues });
    }

    return { kind, ref, headers: spec.headers, rows, issues, unverified: spec.unverified };
  }

  const isCsvName = name => /\.csv$/i.test(String(name || ""));

  return { MAX_BYTES, SCHEMA, isCsvName, refFromName, parse, decParse, decAdd, decSub, decEq, decToString, decToNumber };
})();
