// Execution plan → words: flag messages and the Markdown report, which leaves out parameter values, strings and numbers of the SQL and the database name.
const SqlPlanText = (() => {
  const n = v => I18n.num(Math.round(v)), ms = v => v === null || v === undefined ? "—" : v >= 10 ? n(v) + " ms" : I18n.num(Math.round(v * 100) / 100) + " ms", pct = v => I18n.num(Math.round(v * 10) / 10) + "%";
  const ENGINE = { mssql: "SQL Server", pg: "PostgreSQL" };
  const title = x => (x.name ? x.name + " · " : "") + x.op + (x.join && !x.op.includes(x.join) ? " (" + x.join + ")" : "") + (x.object ? " · " + x.object : "");

  // safe = without data taken from the plan's conditions.
  function flag(f, safe = false) {
    const text = safe ? SqlPlan.mask(f.text || "", { keep: 3 }) : f.text;
    switch (f.id) {
      case "estimate": return T("Ước lượng lệch {x} lần: đoán {est} dòng, thật {act} dòng", { x: n(f.times), est: n(f.est), act: n(f.act) });
      case "waste": return T("Đọc {read} dòng, chỉ giữ {kept} dòng", { read: n(f.read), kept: n(f.kept) });
      case "loops": return f.guess ? T("Dự kiến tra lại {n} lần", { n: n(f.loops) }) : T("Tra lại {n} lần", { n: n(f.loops) });
      case "spill": return T("Thiếu bộ nhớ, ghi tạm ra đĩa: {text}", { text: f.text });
      case "convert": return T("Ép kiểu trên cột nên có thể không dùng được index: {text}", { text });
      default: return T("SQL Server gợi ý {n} index", { n: n(f.n) });
    }
  }
  const rows = x => x.loops === 0 ? T("không chạy") : x.actRows === null ? T("ước lượng {n} dòng", { n: n(x.estRows) }) : T("{n} dòng (ước lượng {est})", { n: n(x.actRows), est: n(x.perLoop === undefined ? x.estRows : x.estRows * x.loops) });
  const kind = st => st.actual ? T("đã chạy thật") : T("chỉ là ước lượng");
  const stName = st => T("Câu {n}", { n: st.index }) + (st.type ? " · " + st.type : "") + " · " + (st.actual ? ms(st.elapsed) : T("chi phí {n}", { n: I18n.num(Math.round((st.root.cost || 0) * 100) / 100) }));

  function facts(st) {
    const out = [kind(st)];
    if (st.actual) out.push(T("tổng {t}", { t: ms(st.elapsed) }));
    if (st.cpuMs !== null) out.push("CPU " + ms(st.cpuMs));
    if (st.planMs !== null) out.push(T("lập plan {t}", { t: ms(st.planMs) }));
    out.push(T("{n} node", { n: n(st.nodes.length) }));
    if (st.dop > 1) out.push(T("chạy song song {n} luồng", { n: st.dop }));
    if (st.grantKb) out.push(T("xin {n} KB bộ nhớ", { n: n(st.grantKb) }));
    out.push(st.by === "time" ? T("% tính theo thời gian riêng của node") : T("% tính theo chi phí ước lượng"));
    return out;
  }
  const noEndNote = () => T("Plan ước lượng không có dòng kết thúc: nếu phần chép vào thiếu nhánh cuối thì không nhận ra được.");
  const leftNote = p => p.left ? T("{n} mục không có cây plan nên không hiện.", { n: n(p.left) }) : "";
  const cutNote = () => T("Không thấy dòng Execution Time: plan có thể bị cắt phần cuối.");

  const cell = s => String(s).replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
  // A fence longer than any run of backticks inside.
  const fence = (lang, body) => { const f = "`".repeat(Math.max(3, ...(body.match(/`+/g) || []).map(x => x.length + 1))); return f + lang + "\n" + body.replace(/\s+$/, "") + "\n" + f; };
  function markdown(plan) {
    const safe = typeof DataMasking === "undefined" || DataMasking.on();
    const out = ["# Execution plan · " + ENGINE[plan.engine], ...(safe ? ["", T("Đã bỏ giá trị tham số, chuỗi và số trong câu SQL. Tên bảng, cột, index vẫn còn: xem lại trước khi gửi.")] : []), ...(plan.left ? ["", leftNote(plan)] : [])];
    for (const st of plan.statements) {
      out.push("", "## " + stName(st), "", facts(st).join(" · "));
      if (st.cut) out.push("", "⚠ " + cutNote());
      if (st.noEnd) out.push("", noEndNote());
      if (st.sql.trim()) out.push("", fence("sql", safe ? SqlPlan.mask(st.sql, { dq: plan.engine === "mssql" }) : st.sql.trim()));
      out.push("", "### " + T("Điểm đáng chú ý"), "");
      out.push(...(st.flags.length ? st.flags.map(f => "- " + (f.level === "bad" ? "✖ " : "⚠ ") + (f.node === null ? "" : cell(title(st.nodes[f.node])) + ": ") + cell(flag(f, safe))) : [T("Không có cờ nào.")]));
      if (st.top.length) out.push("", "### " + T("Node tốn nhất"), "", `| % | ${T("Node")} | ${T("Số dòng dữ liệu")} | ${T("Riêng node")} |`, "|--:|---|---|--:|", ...st.top.map(x => `| ${pct(x.pct)} | ${cell(title(x))} | ${cell(rows(x))} | ${st.by === "time" ? ms(x.self) : "—"} |`));
      out.push("", "### " + T("Cây plan"), "", fence("text", st.nodes.map(x => pct(x.pct).padStart(6) + "  " + "  ".repeat(x.depth) + title(x) + " — " + rows(x)).join("\n")));
      if (st.missing.length) out.push("", "### " + T("Index SQL Server gợi ý"), "", fence("sql", indexes(st)));
    }
    return out.join("\n") + "\n";
  }
  const indexes = st => "-- " + T("Xem lại trước khi tạo: index mới làm chậm lệnh ghi và có thể trùng index đang có.") + "\n" + st.missing.map(m => "-- " + T("dự kiến giảm {n}% chi phí", { n: I18n.num(Math.round(m.impact)) }) + "\n" + SqlPlan.indexSql(m)).join("\n\n") + "\n";

  return { ENGINE, flag, title, rows, kind, stName, facts, markdown, indexes, cutNote, noEndNote, leftNote, ms, pct };
})();
