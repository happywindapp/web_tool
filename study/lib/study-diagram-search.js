// Lõi thuần tìm kiếm "Con số cần nhớ" & "Ma trận so sánh" xuyên 11 đề (không DOM, không storage).
const StudyDiagramSearch = (() => {
  const norm = s => String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();
  const normKey = s => norm(s).replace(/\s+/g, " ");

  function buildNumbersIndex(diagramsByCode) {
    const byKey = new Map();
    for (const [code, val] of Object.entries(diagramsByCode || {})) {
      const nums = val?.diagram?.numbers || val?.numbers;
      if (!Array.isArray(nums)) continue;
      for (const n of nums) {
        if (!n || !n.value || !n.meaning) continue;
        const key = normKey(n.value) + "|" + normKey(n.meaning);
        const cur = byKey.get(key);
        if (cur) {
          if (!cur.codes.includes(code)) cur.codes.push(code);
          if (!cur.q && n.q) cur.q = n.q;
          if (!cur.kw && n.kw) cur.kw = n.kw;
          continue;
        }
        byKey.set(key, {
          key,
          value: String(n.value).trim(),
          meaning: String(n.meaning).trim(),
          kind: n.kind || "count",
          topic: String(n.topic || "").trim(),
          q: String(n.q || ""),
          kw: String(n.kw || ""),
          codes: [code],
          hay: norm([n.value, n.meaning, n.topic || "", n.kw || ""].join(" "))
        });
      }
    }
    return Array.from(byKey.values());
  }

  function filterNumbers(list, query, opts = {}) {
    const { code = "", codes = null, kind = "all" } = opts;
    const words = norm(query).split(/\s+/).filter(Boolean);
    const allow = Array.isArray(codes) && codes.length ? new Set(codes) : null;
    return (list || []).filter(it => {
      if (kind && kind !== "all" && it.kind !== kind) return false;
      if (code && !it.codes.includes(code)) return false;
      if (allow && !it.codes.some(c => allow.has(c))) return false;
      return !words.length || words.every(w => it.hay.includes(w));
    });
  }

  function buildMatricesIndex(diagramsByCode) {
    const out = [];
    for (const [code, val] of Object.entries(diagramsByCode || {})) {
      const mats = val?.diagram?.matrices || val?.matrices;
      if (!Array.isArray(mats)) continue;
      for (const m of mats) {
        if (!m || !m.label || !Array.isArray(m.rows)) continue;
        const parts = [m.label, m.topic || "", m.rowHead || "", ...(m.cols || [])];
        for (const r of m.rows) {
          parts.push(r.h || "", r.note || "");
          for (const c of (r.cells || [])) parts.push(c?.t || "", c?.doc || "");
        }
        out.push({
          id: code + ":" + (m.id || m.label),
          code,
          label: m.label,
          topic: m.topic || "",
          rowHead: m.rowHead || "Tiêu chí",
          cols: m.cols || [],
          rows: m.rows || [],
          hay: norm(parts.join(" "))
        });
      }
    }
    return out;
  }

  function filterMatrices(list, query, opts = {}) {
    const { code = "", codes = null } = opts;
    const words = norm(query).split(/\s+/).filter(Boolean);
    const allow = Array.isArray(codes) && codes.length ? new Set(codes) : null;
    return (list || []).filter(it => {
      if (code && it.code !== code) return false;
      if (allow && !allow.has(it.code)) return false;
      return !words.length || words.every(w => it.hay.includes(w));
    });
  }

  return { norm, buildNumbersIndex, filterNumbers, buildMatricesIndex, filterMatrices };
})();
