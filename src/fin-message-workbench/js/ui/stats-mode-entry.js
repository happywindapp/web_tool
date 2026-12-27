// Mode "📊 Thống kê" (registerMode("stats"), ?mode=stats): aggregates already-loaded Read messages by MT/type, date, security, NAK 405, and ruleId; exports CSV / Markdown.
const FinStatsMode = (() => {
  const esc = s => Dom.esc(s);
  const L = pair => (Array.isArray(pair) ? pair[I18n.lang === "en" ? 1 : 0] || pair[0] : pair || "");
  let el = null, tools = null, mounted = false;

  const pct = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  const bar = (n, total) => {
    const p = pct(n, total);
    return `<span class="st-bar"><span style="width:${Math.min(100, p)}%"></span></span> <span class="muted">${I18n.num(p)}%</span>`;
  };

  function jumpToRead(query, opts) {
    FinApp.setMode("read");
    if (opts) {
      FinFilter.apply(opts);
      FinApp.note(T("Đã lọc từ Thống kê: {q}", { q: T("Chỉ điện lỗi") }));
    } else {
      FinFilter.apply({ q: query });
      FinApp.note(T("Đã lọc từ Thống kê: {q}", { q: query }));
    }
    PhoneLayout.show(1);
  }

  function kpiCard(label, value, sub, cls, attrs = "") {
    return `<div class="st-kpi ${cls || ""}"${attrs}><div class="st-kv">${esc(value)}</div><div class="st-kl">${esc(label)}</div>${sub ? `<div class="st-ks muted">${esc(sub)}</div>` : ""}</div>`;
  }

  function exportReport(kind) {
    const st = FinApp.state(), msgs = st.result ? st.result.messages : [];
    if (!st.rows.length) return FinApp.note(T("Không có điện nào để xuất."), "bad");
    const isMasked = $("maskShare").checked;
    const data = FinQuery.summarize(st.rows, st.chks, msgs, st.result), s = data.summary;
    const sc = v => FinLink.scrub(String(v ?? ""));
    if (kind === "csv") {
      const head = [T("Nhóm"), T("Khoá"), T("Mô tả"), T("Số điện"), T("Lỗi"), T("Cảnh báo")];
      const body = [
        ...data.byType.map(t => [T("Loại điện"), t.sub ? `${t.mt}.${t.sub}` : t.mt, sc(t.label), t.count, t.errMsgs, t.warnMsgs]),
        ...data.byDate.map(d => [T("Ngày"), d.date || "(none)", "", d.count, d.errMsgs, d.warnMsgs]),
        ...(!isMasked ? data.bySecurity.map(x => [T("Mã CK"), sc(x.sec), "", x.count, x.errMsgs, x.warnMsgs]) : []),
        ...data.byNak.map(n => ["NAK 405", n.code, L(n.meaning), n.count, n.count, 0]),
        ...data.byRule.map(r => [T("Mã luật"), r.ruleId, isMasked ? "" : sc(r.sampleMsg ? T(r.sampleMsg, r.sampleParams) : ""), r.msgCount, r.level === "error" ? r.occurrences : 0, r.level === "warn" ? r.occurrences : 0]),
      ];
      Dom.download(FinRows.csv(head, body), `fin-stats-${st.tab}${isMasked ? "-masked" : ""}.csv`, "text/csv;charset=utf-8");
      FinApp.note(T("Đã xuất báo cáo Thống kê (.csv).") + (isMasked ? " " + T("Dữ liệu đã che.") : ""), "good");
      return;
    }
    const md = [
      `### ${T("Thống kê điện MT")} — ${FinTabs.label(st.tab)}`,
      `- ${T("Tổng số điện")}: **${s.total}** · ${T("Không lỗi / cảnh báo")}: **${s.clean}** · ${T("Điện có lỗi")}: **${s.withErrors}** (${s.totalErrors}) · ${T("Điện có cảnh báo")}: **${s.withWarns}** (${s.totalWarns})`,
      "",
      `| MT | ${T("Loại")} | ${T("Số điện")} | ${T("Lỗi")} | ${T("Cảnh báo")} |`,
      `|---|---|---:|---:|---:|`,
      ...data.byType.map(t => `| \`${t.sub ? `${t.mt}.${t.sub}` : (t.mt || "?")}\` | ${sc(t.label).replace(/\|/g, "\\|")} | ${t.count} | ${t.errMsgs} | ${t.warnMsgs} |`),
    ];
    if (data.byNak.length) {
      md.push("", `| NAK 405 | ${T("Ý nghĩa")} | ${T("Số điện")} |`, "|---|---|---:|",
        ...data.byNak.map(n => `| \`${n.code}\` | ${sc(L(n.meaning)).replace(/\|/g, "\\|")} | ${n.count} |`));
    }
    if (data.byRule.length) {
      md.push("", `| ${T("Mức")} | ${T("Mã luật")} | ${T("Số điện")} | ${T("Số lần")} |`, "|---|---|---:|---:|",
        ...data.byRule.map(r => `| ${r.level} | \`${r.ruleId}\` | ${r.msgCount} | ${r.occurrences} |`));
    }
    Dom.copy(md.join("\n")).then(ok => FinApp.note(ok ? T("✔ Đã chép báo cáo Thống kê (Markdown).") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad"));
  }

  function render() {
    if (!el || !tools) return;
    const st = FinApp.state(), msgs = st.result ? st.result.messages : [], num = I18n.num;
    tools.innerHTML = `<span class="muted">${esc(T("Dữ liệu từ chế độ Đọc ({n} điện)", { n: num(st.rows.length) }))}</span>`
      + ` <button type="button" id="stMd"${st.rows.length ? "" : " disabled"}>📋 ${esc(T("Chép Markdown"))}</button>`
      + ` <button type="button" id="stCsv"${st.rows.length ? "" : " disabled"}>⬇ CSV</button>`
      + ` <button type="button" id="stBack">← ${esc(T("Về chế độ Đọc"))}</button>`;
    if ($("stBack")) $("stBack").onclick = () => FinApp.setMode("read");
    if ($("stMd")) $("stMd").onclick = () => exportReport("md");
    if ($("stCsv")) $("stCsv").onclick = () => exportReport("csv");

    if (!st.rows.length) {
      el.innerHTML = `<div class="empty">${esc(T("Chưa có điện nào ở chế độ Đọc — chuyển về Đọc để dán dữ liệu, mở file hoặc chọn Samples."))}</div>`;
      return;
    }
    const data = FinQuery.summarize(st.rows, st.chks, msgs, st.result), s = data.summary;
    const kpis = [
      kpiCard(T("Tổng số điện"), num(s.total), FinTabs.label(st.tab), ""),
      kpiCard(T("Không lỗi / cảnh báo"), num(s.clean), `${num(pct(s.clean, s.total))}%`, "st-ok"),
      kpiCard(T("Điện có lỗi"), num(s.withErrors), T("{e} lỗi", { e: num(s.totalErrors) }), s.withErrors ? "st-bad st-click" : "",
        s.withErrors ? ` data-only-bad="1" tabindex="0" role="button" title="${esc(T("Bấm để lọc chỉ điện lỗi ở chế độ Đọc"))}"` : ""),
      kpiCard(T("Điện có cảnh báo"), num(s.withWarns), T("{w} cảnh báo", { w: num(s.totalWarns) }), s.withWarns ? "st-warn" : ""),
      kpiCard(T("Không rõ loại"), num(s.unknown), "", s.unknown ? "st-warn" : ""),
    ];
    if (s.ack || s.nak) kpis.push(kpiCard("ACK / NAK", `${num(s.ack)} / ${num(s.nak)}`, "", s.nak ? "st-bad" : ""));

    const typeRows = data.byType.map(t => {
      const mt = t.sub ? `${t.mt}.${t.sub}` : (t.mt || "?");
      const flag = t.sampled ? "" : " ⚑";
      return `<tr class="st-row" data-q="${esc(t.query)}" tabindex="0" title="${esc(T("Bấm để lọc ở chế độ Đọc: {q}", { q: t.query }))}">`
        + `<td><code>${esc(mt)}</code></td><td>${esc(t.label + flag)}</td><td class="num">${num(t.count)}</td>`
        + `<td class="num ${t.errMsgs ? "lv-error" : "muted"}">${num(t.errMsgs)}</td>`
        + `<td class="num ${t.warnMsgs ? "lv-warn" : "muted"}">${num(t.warnMsgs)}</td>`
        + `<td class="st-pct">${bar(t.count, s.total)}</td></tr>`;
    }).join("");

    const ruleRows = data.byRule.length ? data.byRule.map(r => {
      const icon = r.level === "error" ? "✖" : "⚠";
      const desc = r.sampleMsg ? T(r.sampleMsg, r.sampleParams) : "";
      const click = r.query ? ` class="st-row" data-q="${esc(r.query)}" tabindex="0" title="${esc(T("Bấm để lọc ở chế độ Đọc: {q}", { q: r.query }))}"` : "";
      return `<tr${click}><td class="${r.level === "error" ? "lv-error" : "lv-warn"}">${icon}</td>`
        + `<td><code>${esc(r.ruleId)}</code>${r.fileOnly ? ` <span class="muted">(${esc(T("cấp file"))})</span>` : ""}</td>`
        + `<td class="num">${num(r.msgCount)}</td><td class="num">${num(r.occurrences)}</td><td class="st-desc">${esc(desc)}</td></tr>`;
    }).join("") : `<tr><td colspan="5" class="muted">${esc(T("Không có lỗi hay cảnh báo."))}</td></tr>`;

    const dateRows = data.byDate.map(d => {
      const label = d.date || T("(không có ngày)");
      return `<tr class="st-row" data-q="${esc(d.query)}" tabindex="0" title="${esc(T("Bấm để lọc ở chế độ Đọc: {q}", { q: d.query }))}">`
        + `<td><code>${esc(label)}</code></td><td class="num">${num(d.count)}</td>`
        + `<td class="num ${d.errMsgs ? "lv-error" : "muted"}">${num(d.errMsgs)}</td>`
        + `<td class="num ${d.warnMsgs ? "lv-warn" : "muted"}">${num(d.warnMsgs)}</td>`
        + `<td class="st-pct">${bar(d.count, s.total)}</td></tr>`;
    }).join("");

    const secCard = data.bySecurity.length ? `<section class="st-card"><h3>${esc(T("Theo mã chứng khoán (:35B:)"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Mã CK"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Lỗi"))}</th><th class="num">${esc(T("Cảnh báo"))}</th></tr></thead><tbody>`
      + data.bySecurity.map(x => `<tr class="st-row" data-q="${esc(x.query)}" tabindex="0" title="${esc(T("Bấm để lọc ở chế độ Đọc: {q}", { q: x.query }))}"><td><code>${esc(x.sec)}</code></td><td class="num">${num(x.count)}</td><td class="num ${x.errMsgs ? "lv-error" : "muted"}">${num(x.errMsgs)}</td><td class="num ${x.warnMsgs ? "lv-warn" : "muted"}">${num(x.warnMsgs)}</td></tr>`).join("")
      + `</tbody></table></div></section>` : "";

    const nakCard = data.byNak.length ? `<section class="st-card"><h3>${esc(T("Theo mã lỗi NAK (405)"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Mã"))}</th><th>${esc(T("Ý nghĩa"))}</th><th class="num">${esc(T("Số điện"))}</th></tr></thead><tbody>`
      + data.byNak.map(n => `<tr class="st-row" data-q="${esc(n.query)}" tabindex="0" title="${esc(T("Bấm để lọc ở chế độ Đọc: {q}", { q: n.query }))}"><td class="lv-error"><code>${esc(n.code)}</code></td><td>${esc(L(n.meaning))}</td><td class="num">${num(n.count)}</td></tr>`).join("")
      + `</tbody></table></div></section>` : "";

    el.innerHTML = `<div class="st-root">`
      + `<div class="st-kpis">${kpis.join("")}</div>`
      + `<p class="st-hint muted">${esc(T("Bấm 1 dòng bất kỳ để quay về chế độ Đọc với bộ lọc tương ứng."))}</p>`
      + `<div class="st-grid">`
      + `<section class="st-card"><h3>${esc(T("Theo MT / loại điện"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>MT</th><th>${esc(T("Loại"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Lỗi"))}</th><th class="num">${esc(T("Cảnh báo"))}</th><th>${esc(T("Tỷ lệ"))}</th></tr></thead><tbody>${typeRows}</tbody></table></div></section>`
      + `<section class="st-card"><h3>${esc(T("Theo ngày"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Ngày"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Lỗi"))}</th><th class="num">${esc(T("Cảnh báo"))}</th><th>${esc(T("Tỷ lệ"))}</th></tr></thead><tbody>${dateRows}</tbody></table></div></section>`
      + secCard + nakCard
      + `<section class="st-card st-wide"><h3>${esc(T("Theo mã lỗi / cảnh báo"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Mức"))}</th><th>${esc(T("Mã luật"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Số lần"))}</th><th>${esc(T("Mô tả"))}</th></tr></thead><tbody>${ruleRows}</tbody></table></div></section>`
      + `</div></div>`;
  }

  function handleActivate(target) {
    const row = target.closest("tr[data-q]");
    if (row) { jumpToRead(row.dataset.q); return; }
    const bad = target.closest("[data-only-bad]");
    if (bad) jumpToRead("", { onlyBad: true });
  }

  function mount(ctx) {
    if (!el) {
      el = ctx.el; tools = ctx.tools;
      el.setAttribute("data-i18n-skip", "");
      tools.setAttribute("data-i18n-skip", "");
      el.addEventListener("click", e => handleActivate(e.target));
      el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { const hit = e.target.closest("tr[data-q], [data-only-bad]"); if (hit) { e.preventDefault(); handleActivate(hit); } } });
      I18n.onChange(() => { if (mounted) render(); });
    }
    mounted = true;
    render();
  }

  const unmount = () => { mounted = false; };

  FinApp.registerMode("stats", { label: "📊 Thống kê", mount, unmount, refresh: render });
  return { render };
})();
