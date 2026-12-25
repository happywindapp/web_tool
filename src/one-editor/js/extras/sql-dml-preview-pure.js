// UPDATE / DELETE → SELECT COUNT(*) and "first 100 rows" with the same WITH, tables and WHERE copied from the script; whatever cannot be rebuilt for sure says why instead.
const SqlDmlPreview = (() => {
  const ROWS = 100, no = why => ({ why }), isName = t => !!t && (t.t === "w" || t.t === "q");
  const NOT_ALIAS = new Set("ON WHERE WITH SET FROM USING INNER LEFT RIGHT FULL CROSS OUTER JOIN NATURAL TABLESAMPLE OUTPUT RETURNING OPTION ORDER LIMIT APPLY HASH LOOP MERGE".split(" "));

  // Signs of one dialect in the script; "" = none.
  function dialectOf(k) {
    const merge = k.some(t => t.u === "MERGE");
    let ms = 0, pg = 0;
    k.forEach((t, i) => {
      if (t.t === "go" || (t.t === "w" && (t.v[0] === "@" || t.v[0] === "#" || /^(?:TOP|TRAN|NOLOCK|ROWLOCK|GETDATE|ISNULL|DBO|NVARCHAR|OUTPUT|RECOMPILE)$/.test(t.u)))) ms++;
      else if (t.v === "::" || t.from !== undefined || /^(?:RETURNING|ILIKE|PLPGSQL|NOW|JSONB|ONLY|RECURSIVE)$/.test(t.u) || (t.u === "LIMIT" && SqlTokens.clause(k, i)) || (t.u === "USING" && !merge) || (t.v === "$" && k[i + 1]?.t === "n")) pg++;
      else if (t.t === "q") ms += 0.5;
    });
    return ms > pg ? "tsql" : pg > ms ? "pg" : "";
  }

  // dbo.T → { parts, end }; end = index after the last part.
  function nameAt(k, i) { const parts = []; while (isName(k[i])) { parts.push(k[i++]); if (k[i]?.v !== ".") break; while (k[i]?.v === ".") i++; } return { parts, end: i }; }
  function aliasAt(k, i, end) { if (k[i]?.u === "AS") i++; return i < end && isName(k[i]) && !(k[i].t === "w" && NOT_ALIAS.has(k[i].u)) ? { alias: k[i], end: i + 1 } : { alias: null, end: i }; }

  // Tables of a FROM / USING list: [{ parts, alias }] (parts empty for a subquery or function).
  function sources(k, a, b, d) {
    const out = [];
    let next = true;
    for (let i = a; i < b; i++) {
      const t = k[i];
      if (t.d !== d) continue;
      if (!next) { next = t.v === "," || t.u === "JOIN" || t.u === "APPLY"; continue; }
      if (t.u === "ONLY" || t.u === "LATERAL") continue;
      let n = nameAt(k, i), end = n.end;
      if (k[end]?.v === "(" && k[end].t === "p" && k[end].d === d) { end = SqlTokens.close(k, end); n = { parts: [] }; }
      const x = aliasAt(k, end, b);
      out.push({ parts: n.parts, alias: x.alias });
      next = false;
      i = Math.max(i, x.end - 1);
    }
    return out;
  }
  // 2 = the same table (dbo.T is T), 1 = same name but only one side says the schema, 0 = another table.
  function sameTable(p, q) {
    const [x, y] = [p, q].map(l => l.length === 2 && l[0].v.toLowerCase() === "dbo" ? l.slice(1) : l), n = Math.min(x.length, y.length);
    return n && Array.from({ length: n }).every((_, i) => SqlTokens.same(x.at(-1 - i), y.at(-1 - i))) ? (x.length === y.length ? 2 : 1) : 0;
  }

  // SET list → [{ col, expr }] as source text, or null when one part is not "column = expression".
  function assigns(k, src, a, b, d, ref) {
    const out = [];
    for (let i = a; i < b;) {
      let e = i;
      while (e < b && !(k[e].v === "," && k[e].t === "p" && k[e].d === d)) e++;
      const n = nameAt(k, i), op = k[n.end], from = n.end + 1;
      if (!n.parts.length || n.parts[0].v[0] === "@" || op?.t !== "p" || !/^(?:[-+*/%^&|]?=)$/.test(op.v) || from >= e || (e - from === 1 && k[from].u === "DEFAULT")) return null;
      for (let j = from; j < e; j++) if (/^(?:NEXTVAL|SETVAL)$/.test(k[j].u) || (k[j].u === "NEXT" && k[j + 1]?.u === "VALUE") || (k[j].d === d && k[j].v === "=" && k[j].t === "p")) return null;
      const name = n.parts.at(-1), col = (ref && n.parts.length === 1 ? ref + "." : "") + src.slice(k[i].a, k[n.end - 1].b), rhs = src.slice(k[from].a, k[e - 1].b);
      out.push({ name: name.v, col, expr: op.v === "=" ? rhs : col + " " + op.v[0] + " (" + rhs + NL(rhs) + ")" });
      i = e + 1;
    }
    return out;
  }
  // A copied part may end with a -- comment only when a token follows on a later line, so a new line is enough.
  const NL = s => /--[^\n]*$/.test(s) ? "\n" : "";

  // st: one of SqlTokens.statements(k); src: the script → { count, rows, notes: [text], name } or { why }.
  function build(k, src, st, dialect) {
    const pg = dialect === "pg", d = st.d, text = (a, b) => a < b ? src.slice(k[a].a, k[b - 1].b) : "", F = (w, a, b) => SqlTokens.find(k, st, w, a, b), notes = [];
    if (st.inner) return no(T("câu này nằm trong WITH của một câu khác"));
    if (k.open >= 0 && k[st.b - 1].b >= k.open) return no(T("chuỗi hoặc comment chưa đóng"));
    const head = st.with ? k.slice(st.a, st.main) : [];
    if (head.some(t => /^(?:INSERT|UPDATE|DELETE|MERGE|NEXTVAL|SETVAL)$/.test(t.u))) return no(T("phần WITH cũng ghi dữ liệu"));
    const tail = i => { const e = F(["WHERE", "RETURNING", "OPTION", "ORDER", "LIMIT"], i); return e < 0 ? st.b : e; };
    const w = F("WHERE"), wEnd = w < 0 ? -1 : SqlSafety.whereEnd(k, st, w);
    if (w >= 0 && k[w + 1]?.u === "CURRENT") return no(T("điều kiện là vị trí của cursor (WHERE CURRENT OF)"));
    if (w >= 0 && wEnd <= w + 1) return no(T("WHERE không có điều kiện"));
    const stop = w >= 0 && k[wEnd - 1];
    if (stop && ((stop.t === "p" && !/^[)\]]$/.test(stop.v)) || /^(?:AND|OR|NOT|IS|IN|LIKE|BETWEEN|FROM)$/.test(stop.u))) return no(T("không đọc được hết điều kiện WHERE"));

    const at = SqlSafety.target(k, st), n = nameAt(k, at);
    if (!n.parts.length) return no(T("không đọc được tên bảng"));
    let i = n.end;
    if (k[i]?.v === "*") i++;
    const own = aliasAt(k, i, st.b);
    i = own.end;
    if (k[i]?.u === "WITH" && k[i + 1]?.v === "(") i = SqlTokens.close(k, i + 1);
    let set = null, list = null;
    if (st.verb === "UPDATE") {
      if (k[i]?.u !== "SET") return no(k[i]?.v === "," || k[i]?.u === "JOIN" ? T("câu này đổi nhiều bảng một lúc") : T("không đọc được phần sau tên bảng"));
      const e = F(["FROM", "WHERE", "OUTPUT", "RETURNING", "OPTION", "ORDER", "LIMIT"], i + 1);
      set = [i + 1, e < 0 ? st.b : e];
      const f = F("FROM", set[1]);
      if (f >= 0) list = [f + 1, tail(f + 1)];
    } else {
      if (k[i] && i < st.b && !/^(?:FROM|USING|WHERE|OUTPUT|RETURNING|OPTION|ORDER|LIMIT)$/.test(k[i].u)) return no(k[i].v === "," ? T("câu này đổi nhiều bảng một lúc") : T("không đọc được phần sau tên bảng"));
      const f = F(["FROM", "USING"], i);
      if (f >= 0) list = [f + 1, tail(f + 1)];
    }

    // Where the target stands among the tables of FROM / USING, and the name its columns go by.
    const self = text(at - (k[at - 1]?.u === "ONLY" ? 1 : 0), n.end) + (own.alias ? " AS " + src.slice(own.alias.a, own.alias.b) : "");
    let from = self, ref = "";
    if (list) {
      const all = sources(k, list[0], list[1], d), body = text(...list);
      const byAlias = n.parts.length === 1 ? all.filter(s => s.alias && SqlTokens.same(s.alias, n.parts[0])) : [], byName = all.filter(s => sameTable(s.parts, n.parts) === 2);
      const using = st.verb === "DELETE" && k[list[0] - 1].u === "USING";
      // PostgreSQL never takes the target from FROM: every table there is one more table.
      if (pg && byAlias.length) return no(T("bảng đích xuất hiện nhiều lần trong FROM"));
      const hit = pg || using || own.alias ? [] : byAlias.length ? byAlias : byName.some(s => !s.alias) ? byName.filter(s => !s.alias) : byName;
      if (!hit.length && !pg && !using && !own.alias && all.some(s => sameTable(s.parts, n.parts) === 1)) return no(T("FROM có bảng cùng tên nhưng ghi schema khác, không chắc có phải bảng đích"));
      if (hit.length > 1) return no(T("bảng đích xuất hiện nhiều lần trong FROM"));
      const q = hit[0] ? hit[0].alias || null : own.alias;
      ref = q ? src.slice(q.a, q.b) : hit[0] ? text(k.indexOf(hit[0].parts[0]), k.indexOf(hit[0].parts.at(-1)) + 1) : text(at, n.end);
      from = hit[0] ? body : self + ", " + body;
      if (!hit[0] && !pg && !using && k.slice(...list).some(t => t.u === "JOIN")) return no(T("không thấy bảng đích trong FROM"));
      notes.push(T("có JOIN: 1 dòng của bảng đích có thể được đếm nhiều lần"));
    }
    const top = k[st.main + 1]?.u === "TOP", lim = F("LIMIT");
    if (top || lim >= 0) notes.push(T("câu gốc chỉ đổi một phần số dòng này (TOP / LIMIT)"));
    const vars = [...new Set(k.slice(st.a, st.b).filter(t => t.t === "w" && /^@[^@]/.test(t.v)).map(t => t.v))];
    if (vars.length) notes.push(T("cần DECLARE và giá trị của {list}", { list: vars.slice(0, 6).join(", ") + (vars.length > 6 ? "…" : "") }));

    const opt = F("OPTION"), withs = st.with ? text(st.a, st.main) + "\n" : "", rest = "\nFROM " + from + (w >= 0 ? "\nWHERE " + text(w + 1, wEnd) : ""), last = (opt >= 0 ? "\n" + text(opt, st.b) : "") + ";";
    const cols = set && assigns(k, src, set[0], set[1], d, ref);
    if (set && !cols) notes.push(T("không dựng được cột giá trị mới, chỉ hiện dòng hiện tại"));
    const as = s => pg ? '"' + s.replace(/"/g, '""') + '"' : "[" + s.replace(/]/g, "]]") + "]", shown = [...(cols || []).flatMap(c => [c.col + " AS " + as(c.name + " (old)"), c.expr + NL(c.expr) + " AS " + as(c.name + " (new)")]), ref ? ref + ".*" : "*"];
    return {
      name: n.parts.map(t => t.v).join("."), notes,
      count: withs + "SELECT COUNT(*) AS row_count" + rest + last,
      rows: withs + "SELECT " + (pg ? "" : "TOP (" + ROWS + ") ") + shown.join(",\n  ") + rest + (pg ? "\nLIMIT " + ROWS : "") + last,
    };
  }

  // After each GO: a batch that failed may have rolled everything back, so the next ones must not run on their own.
  function guarded(k, src) {
    const gos = k.filter((t, i) => t.t === "go" && i < k.length - 1);
    let out = "", at = 0;
    for (const t of gos) { const e = src.indexOf("\n", t.b); out += src.slice(at, e + 1) + "IF @@TRANCOUNT = 0 SET NOEXEC ON;\nGO\n"; at = e + 1; }
    return out + src.slice(at);
  }

  // The script between BEGIN and an active ROLLBACK; COMMIT waits in a comment. null = it has a transaction or an unclosed string already.
  function wrap(r, src, dialect) {
    if (r.tran || r.open >= 0 || !r.tokens.length) return null;
    const pg = dialect === "pg", go = !pg && r.tokens.some(t => t.t === "go"), body = (go ? guarded(r.tokens, src) : src).replace(/\s+$/, ""), end = r.tokens.at(-1).v === ";" || r.tokens.at(-1).t === "go" ? "" : "\n;";
    const tail = "-- " + T("Xem kết quả ở trên. Đúng thì đổi ROLLBACK thành COMMIT rồi chạy lại.") + "\n" + (r.calls ? "-- " + T("Script có gọi thủ tục hoặc SQL động: nếu trong đó tự COMMIT thì ROLLBACK dưới đây không hoàn tác được.") + "\n" : "");
    if (pg) return "BEGIN;\n\n" + body + end + "\n\n" + tail + "ROLLBACK;\n-- COMMIT;\n";
    if (!go) return "BEGIN TRANSACTION;\n\n" + body + end + "\n\n" + tail + "ROLLBACK TRANSACTION;\n-- COMMIT TRANSACTION;\n";
    return "BEGIN TRANSACTION;\nGO\n\n" + body + end + "\n\nGO\n" + tail + "IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;\n-- IF @@TRANCOUNT > 0 COMMIT TRANSACTION;\nGO\nSET NOEXEC OFF;\nGO\n";
  }

  return { build, wrap, dialectOf, ROWS };
})();
if (typeof module !== "undefined") module.exports = { SqlDmlPreview };
