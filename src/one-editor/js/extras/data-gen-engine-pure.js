// Data generator engine, pure (node test; also runs in a Blob Worker): every cell depends only on (seed, table, column, row), so the batch size never changes the data and a foreign key is the parent's own key cell.
// spec: { seed, base "yyyy-mm-dd", err %, tables: [{ name, n, keys: [[column]], cols: [{ name, rule, p, nul %, req, uniq, max, num, omit, auto }] }] }.
function dataGenFactory(F) {
  const MAX_ROWS = 100000, MAX_TOTAL = 500000, DAY = 86400000;
  // Made-up data, not UI text: single quotes keep it out of the translation check.
  const HO = 'Nguyễn|Trần|Lê|Phạm|Hoàng|Vũ|Đặng|Bùi|Đỗ|Hồ'.split("|"), DEM = 'Văn|Thị|Minh|Đức|Ngọc|Thanh|Hữu|Quốc'.split("|"), TEN = 'An|Bình|Châu|Dũng|Hạnh|Khánh|Linh|Phúc|Quỳnh|Tuấn'.split("|");
  const DUONG = 'Lê Lợi|Hai Bà Trưng|Trần Phú|Nguyễn Huệ|Điện Biên Phủ'.split("|"), TINH = 'Hà Nội|Đà Nẵng|Huế|Cần Thơ|Hải Phòng|Đà Lạt'.split("|");
  const VI = {
    viname: r => r.pick(HO) + " " + r.pick(DEM) + " " + r.pick(TEN), vicity: r => r.pick(TINH),
    viaddress: r => r.int(1, 299) + " " + r.pick(DUONG) + ", " + r.pick(TINH),
    // 0900 000 xxx: a made-up block.
    viphone: r => "0900000" + String(r.int(0, 999)).padStart(3, "0"),
  };
  // Own rules → their parameters (the rest are FakeData kinds without parameters).
  const PARAMS = { seq: ["from", "step", "pre", "pad"], list: ["items"], num: ["min", "max", "step"], date: ["from", "to", "time"], uuid: [], const: ["v"], pattern: ["re"], fk: ["t", "c", "g"], nested: ["schema"], empty: [] };
  const KINDS = F.KINDS.filter(k => !["id", "uuid", "date", "datetime"].includes(k)), RULES = [...Object.keys(PARAMS), ...Object.keys(VI), ...KINDS];
  const items = p => { const s = String(p?.items ?? ""); return s.split(s.includes("|") ? "|" : ",").map(x => x.trim()).filter(x => x !== ""); };
  const num = (v, d) => v === "" || v == null || !isFinite(+v) ? d : +v;
  const decimals = v => { const m = /(?:\.(\d+))?(?:e-(\d+))?$/i.exec(String(v)); return Math.min(12, (m[1] || "").length + +(m[2] || 0)); };
  const numOf = p => { const min = num(p.min, 0), step = Math.abs(num(p.step, 1)) || 1, max = Math.max(min, num(p.max, min + 1000 * step)), dec = Math.max(decimals(min), decimals(step)); return { min, max, step, dec, count: Math.floor((max - min) / step + 1e-9) + 1 }; };
  const isoBase = s => { const t = /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? Date.parse(s + "T00:00:00Z") : NaN; return isNaN(t) ? Date.UTC(2026, 0, 1) : t; };

  // → { cell(ti, ci, row), row(ti, row) → { v: [value], bad: null | { c, kind } }, order: [table index], issues: [{ level, code, table, col, … }], n(ti) }.
  function plan(spec) {
    const T = spec.tables, base = isoBase(spec.base), issues = [], names = new Map(T.map((t, i) => [t.name, i])), cols = T.map(t => new Map(t.cols.map((c, i) => [c.name, i])));
    const rows = T.map(t => Math.max(1, Math.min(MAX_ROWS, Math.floor(+t.n) || 1)));
    const add = (level, code, ti, col, x) => issues.push({ level, code, table: T[ti].name, col, ...x });
    const prefix = (ti, tag) => F.hash(spec.seed + "\u0001" + T[ti].name + "\u0001" + tag), at = (h, row) => F.rngFrom((h ^ Math.imul(row + 1, 0x9e3779b1)) >>> 0);

    // Foreign keys, resolved; a missing parent becomes a blocking issue.
    const fk = T.map((t, ti) => t.cols.map(c => {
      if (c.rule !== "fk") return null;
      const pt = names.get(c.p?.t), pc = pt === undefined ? undefined : cols[pt].get(c.p?.c);
      if (pc === undefined) { add("error", "noparent", ti, c.name, { to: (c.p?.t || "?") + "." + (c.p?.c || "?") }); return null; }
      return { t: pt, c: pc, g: c.p.g || c.name };
    }));
    // A key column that leads back to itself can never get a value.
    const state = new Map();
    const loops = (ti, ci, path) => {
      const k = ti + "." + ci, f = fk[ti][ci];
      if (!f || state.get(k) === 2) return false;
      if (state.get(k) === 1) { add("error", "keycycle", ti, T[ti].cols[ci].name, { path: [...path.slice(path.indexOf(k)), k].map(x => { const [a, b] = x.split("."); return T[a].name + "." + T[a].cols[b].name; }).join(" → ") }); return true; }
      state.set(k, 1);
      const r = loops(f.t, f.c, [...path, k]);
      state.set(k, 2);
      return r;
    };
    T.forEach((t, ti) => t.cols.forEach((c, ci) => loops(ti, ci, [])));

    // Parents first; tables left over are on (or behind) a cycle of tables.
    const deps = T.map((t, ti) => new Set(fk[ti].filter(f => f && f.t !== ti).map(f => f.t))), order = [], left = new Set(T.keys());
    for (let go = true; go;) { go = false; for (const ti of left) if ([...deps[ti]].every(d => !left.has(d))) { order.push(ti); left.delete(ti); go = true; } }
    if (left.size) {
      const reach = (from, to, seen = new Set()) => [...deps[from]].some(d => d === to || (left.has(d) && !seen.has(d) && (seen.add(d), reach(d, to, seen))));
      const ring = [...left].filter(ti => reach(ti, ti));
      issues.push({ level: "warn", code: "tablecycle", table: ring.map(ti => T[ti].name).join(" ↔ "), col: "" });
      order.push(...left);
    }

    // Keys: which column carries the uniqueness; keys made only of foreign keys count through the parents' rows.
    const uniq = T.map(() => new Set()), single = T.map(() => new Set()), joint = T.map(() => []), radix = T.map(() => new Map()), digit = T.map(() => new Map());
    // How many different values a column can give; text rules get the row number added, so they never run out.
    const room = (ti, i) => {
      const c = T[ti].cols[i], p = c.p || {}, a = Math.round(num(p.from, -365));
      switch (c.rule) {
        case "list": return new Set(items(p)).size;
        case "num": return numOf(p).count;
        case "date": return (Math.max(a, Math.round(num(p.to, 0))) - a + 1) * (+p.time ? 86400 : 1);
        case "bool": return 2;
        case "const": case "empty": case "nested": return 1;
        default: return Infinity;
      }
    };
    T.forEach((t, ti) => {
      const keys = [...(t.keys || []).map(k => k.map(n => cols[ti].get(n)).filter(i => i !== undefined)), ...t.cols.flatMap((c, i) => c.uniq ? [[i]] : [])].filter(k => k.length).sort((a, b) => a.length - b.length);
      const sure = i => ["seq", "uuid"].includes(t.cols[i].rule) || uniq[ti].has(i);
      for (const k of keys) {
        if (k.length === 1) { uniq[ti].add(k[0]); single[ti].add(k[0]); continue; }
        joint[ti].push(k);
        const own = k.find(sure);
        if (own !== undefined) { uniq[ti].add(own); continue; }
        const free = k.find(i => !fk[ti][i] && !digit[ti].has(i) && room(ti, i) >= rows[ti]);
        if (free !== undefined) { uniq[ti].add(free); continue; }
        // No column is enough alone: the row number is split over all of them, like digits.
        const parts = [];
        let div = 1, shared = false;
        for (const i of k) {
          const f = fk[ti][i], m = f ? radix[ti] : digit[ti], id = f ? f.g : i, n = f ? rows[f.t] : room(ti, i);
          if (parts.some(x => x.m === m && x.id === id)) continue;
          if (m.has(id)) shared = true; else m.set(id, div);
          parts.push({ m, id, n });
          div *= n;
        }
        // Columns shared with another key keep their digit, so the distinct rows are counted.
        if (shared && div >= rows[ti]) { const seen = new Set(); for (let r = 0; r < rows[ti]; r++) seen.add(parts.map(x => Math.floor(r / x.m.get(x.id)) % x.n).join()); div = seen.size; }
        if (div < rows[ti]) add("error", "combos", ti, k.map(i => t.cols[i].name).join(" + "), { max: div });
      }
    });

    const pointed = new Set(fk.flat().filter(Boolean).map(f => f.t + "." + f.c));
    const fns = T.map((t, ti) => t.cols.map((c, ci) => make(ti, ci, c)));
    function parentRow(ti, f, row, unique) {
      const n = f.t === ti ? row : rows[f.t];
      if (n < 1) return -1;
      const div = radix[ti].get(f.g);
      if (div !== undefined) return Math.floor(row / div) % n;
      return unique ? row % n : at(prefix(ti, "fk:" + f.g), row).int(0, n - 1);
    }

    function make(ti, ci, c) {
      const p = c.p || {}, n = rows[ti], h = prefix(ti, c.name), u = uniq[ti].has(ci), dg = digit[ti].get(ci), max = c.max > 0 ? c.max : Infinity;
      const cut = s => [...s].length > max ? [...s].slice(0, max).join("") : s;
      const tight = count => { if (u && count < n) add("error", "unique", ti, c.name, { max: count }); };
      // A shared start keeps unique picks apart while they still look shuffled between columns.
      const slot = (r, row, count) => dg !== undefined ? Math.floor(row / dg) % count : u ? (row + h % count) % count : r.int(0, count - 1);
      const fits = len => { if (u && len > max) add("error", "short", ti, c.name, { max }); };
      let f;
      switch (c.rule) {
        case "seq": { const from = num(p.from, 1), step = num(p.step, 1) || 1, dec = Math.max(decimals(from), decimals(step)), text = p.pre || +p.pad > 0; f = (r, row) => { const v = +(from + row * step).toFixed(dec); return text ? (p.pre || "") + String(v).padStart(Math.min(40, +p.pad || 0), "0") : v; }; fits(Math.max(String(f(null, 0)).length, String(f(null, n - 1)).length)); break; }
        case "list": { const L = items(p); if (!L.length) { add("error", "nolist", ti, c.name); f = () => null; break; } tight(L.length); f = (r, row) => { const v = L[slot(r, row, L.length)]; return c.num && isFinite(+v) ? +v : v; }; break; }
        case "num": { const q = numOf(p); tight(q.count); f = (r, row) => +(q.min + slot(r, row, q.count) * q.step).toFixed(q.dec); break; }
        case "date": {
          const a = Math.round(num(p.from, -365)), b = Math.max(a, Math.round(num(p.to, 0))), time = !!+p.time, count = (b - a + 1) * (time ? 86400 : 1);
          tight(count);
          fits(time ? 19 : 10);
          f = (r, row) => { const k = slot(r, row, count), d = new Date(base + (time ? a * DAY + k * 1000 : (a + k) * DAY)); return isNaN(d) ? null : d.toISOString().slice(0, time ? 19 : 10); };
          break;
        }
        case "uuid": fits(36); f = r => F.KIND.uuid(r); break;
        case "const": tight(1); f = () => c.num && p.v !== "" && isFinite(+p.v) ? +p.v : String(p.v ?? ""); break;
        case "empty": f = () => null; break;
        case "pattern": if (F.fromPattern(String(p.re ?? ""), at(h, 0)) == null) add("error", "pattern", ti, c.name); if (u) add("warn", "maybedup", ti, c.name); f = r => F.fromPattern(String(p.re ?? ""), r); break;
        case "nested": f = (r, row) => F.fromSchema(p.schema || {}, 1, h + ":" + row).rows[0]; break;
        case "fk": {
          const x = fk[ti][ci];
          if (!x) { f = () => null; break; }
          if (u && x.t !== ti) tight(rows[x.t]);
          if (x.t === ti && c.req) add("warn", "selfroot", ti, c.name);
          f = (r, row) => { const pr = parentRow(ti, x, row, u); return pr < 0 ? (c.req ? fns[x.t][x.c](0) : null) : fns[x.t][x.c](pr); };
          break;
        }
        default: {
          const kind = VI[c.rule] || F.KIND[c.rule] || F.KIND.word;
          if (c.rule === "bool") tight(2);
          if (c.rule === "bool" && dg !== undefined) { f = (r, row) => slot(r, row, 2) === 1; break; }
          f = (r, row) => {
            const v = kind(r, row);
            if (typeof v !== "string") return u && typeof v === "number" ? row + 1 : v;
            if (!u) return cut(v);
            const tail = "-" + (row + 1), at2 = v.indexOf("@"), m = at2 > 0 && v.length - at2 + tail.length <= max ? at2 : 0, free = max - tail.length;
            return m ? v.slice(0, m).slice(0, Math.max(0, free - (v.length - m))) + tail + v.slice(m) : [...v].slice(0, Math.max(0, free)).join("") + tail;
          };
          if (u && max < String(n).length + 1) add("error", "short", ti, c.name, { max });
        }
      }
      if (c.rule === "list" && items(p).some(x => x.length > max)) add("warn", "long", ti, c.name, { max });
      const nul = c.req || u || dg !== undefined || pointed.has(ti + "." + ci) ? 0 : Math.max(0, Math.min(100, +c.nul || 0)) / 100, key = c.rule === "fk";
      return row => { const r = at(h, row); if (nul && r.next() < nul) return null; const v = f(r, row); return key || typeof v !== "string" || c.rule === "list" || c.rule === "const" ? v : cut(v); };
    }

    // Deliberate mistakes: one per bad row, never on a column other tables point at (their rows would break without being reported).
    const err = Math.max(0, Math.min(50, +spec.err || 0)) / 100;
    const ways = T.map((t, ti) => !err ? [] : [...(rows[ti] > 1 ? joint[ti].filter(k => !k.some(i => pointed.has(ti + "." + i))).map(k => [k[0], "dup", k]) : []), ...t.cols.flatMap((c, ci) => pointed.has(ti + "." + ci) ? [] : [
      ...(c.req ? [[ci, "null"]] : []), ...(single[ti].has(ci) && rows[ti] > 1 ? [[ci, "dup"]] : []), ...(fk[ti][ci] ? [[ci, "orphan"]] : []), ...(c.rule === "num" ? [[ci, "range"]] : []),
      ...(c.rule === "list" ? [[ci, "list"]] : []), ...(c.rule === "date" ? [[ci, "date"]] : []), ...(c.max > 0 && c.max < 4000 && c.rule !== "fk" ? [[ci, "length"]] : []), ...(c.num && c.rule !== "fk" ? [[ci, "type"]] : [])])]);
    T.forEach((t, ti) => { if (err && !ways[ti].length) add("warn", "noways", ti, ""); });
    const eh = T.map((t, ti) => prefix(ti, "\u0002err")), hit = (ti, row) => row > 0 && ways[ti].length > 0 && at(eh[ti], row).next() < err;
    function orphan(ti, f, row) {
      const c = T[f.t].cols[f.c], src = fk[f.t][f.c];
      if (src) return orphan(f.t, src, row);
      if (c.rule === "uuid") return "00000000-0000-4000-8000-" + String(row + 1).padStart(12, "0");
      const v = fns[f.t][f.c](0);
      if (typeof v !== "number") return "MISSING-" + (row + 1);
      if (c.rule === "num") { const q = numOf(c.p || {}); return +(q.max + q.step * (row + 1)).toFixed(q.dec); }
      return c.rule === "seq" ? +(num(c.p?.from, 1) + (num(c.p?.step, 1) || 1) * (rows[f.t] + row)).toFixed(6) : 1e9 + row;
    }
    function wrong(ti, row, v) {
      const r = at(eh[ti], row);
      r.next();
      const list = ways[ti], first = r.int(0, list.length - 1);
      for (let k = 0; k < list.length; k++) {
        const [ci, kind, set] = list[(first + k) % list.length], c = T[ti].cols[ci];
        if (kind === "dup") { let j = row - 1; while (j > 0 && hit(ti, j)) j--; if (set) return { c: ci, kind, of: j + 1, set: set.map(i => [i, fns[ti][i](j)]) }; const x = fns[ti][ci](j); if (x == null) continue; return { c: ci, kind, v: x, of: j + 1 }; }
        const x = kind === "null" ? null : kind === "orphan" ? orphan(ti, fk[ti][ci], row) : kind === "range" ? (q => +(q.max + q.step).toFixed(q.dec))(numOf(c.p || {})) : kind === "list" ? "INVALID-" + (row + 1) : kind === "date" ? "2026-13-45" : kind === "length" ? "X".repeat(c.max + 1) : "abc";
        if (x !== v[ci]) return { c: ci, kind, v: x };
      }
      return null;
    }
    function row(ti, i) {
      const v = fns[ti].map(f => f(i));
      if (!hit(ti, i)) return { v, bad: null };
      const w = wrong(ti, i, v);
      if (w?.set) for (const [i, x] of w.set) v[i] = x; else if (w) v[w.c] = w.v;
      return { v, bad: w && { c: w.c, kind: w.kind, of: w.of, set: w.set } };
    }

    if (rows.reduce((a, b) => a + b, 0) > MAX_TOTAL) issues.unshift({ level: "error", code: "total", table: "", col: "", max: MAX_TOTAL });
    return { row, order, issues, n: ti => rows[ti], cell: (ti, ci, i) => fns[ti][ci](i) };
  }

  return { plan, items, RULES, PARAMS, KINDS, VI: Object.keys(VI), MAX_ROWS, MAX_TOTAL };
}
const DataGen = dataGenFactory(FakeData);
