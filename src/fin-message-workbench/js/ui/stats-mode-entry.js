// Mode "📊 Thống kê" (registerMode("stats"), ?mode=stats): aggregates already-loaded Read messages by MT/type, ruleId, and date; clicking a row jumps to Read with the matching search filter.
const FinStatsMode = (() => {
  const esc = s => Dom.esc(s);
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

  function render() {
    if (!el || !tools) return;
    const st = FinApp.state(), msgs = st.result ? st.result.messages : [], num = I18n.num;
    tools.innerHTML = `<span class="muted">${esc(T("Dữ liệu từ chế độ Đọc ({n} điện)", { n: num(st.rows.length) }))}</span>`
      + ` <button type="button" id="stBack">← ${esc(T("Về chế độ Đọc"))}</button>`;
    const back = $("stBack");
    if (back) back.onclick = () => FinApp.setMode("read");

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

    el.innerHTML = `<div class="st-root">`
      + `<div class="st-kpis">${kpis.join("")}</div>`
      + `<p class="st-hint muted">${esc(T("Bấm 1 dòng bất kỳ để quay về chế độ Đọc với bộ lọc tương ứng."))}</p>`
      + `<div class="st-grid">`
      + `<section class="st-card"><h3>${esc(T("Theo MT / loại điện"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>MT</th><th>${esc(T("Loại"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Lỗi"))}</th><th class="num">${esc(T("Cảnh báo"))}</th><th>${esc(T("Tỷ lệ"))}</th></tr></thead><tbody>${typeRows}</tbody></table></div></section>`
      + `<section class="st-card"><h3>${esc(T("Theo ngày"))}</h3><div class="scroll"><table class="st-tbl"><thead><tr><th>${esc(T("Ngày"))}</th><th class="num">${esc(T("Số điện"))}</th><th class="num">${esc(T("Lỗi"))}</th><th class="num">${esc(T("Cảnh báo"))}</th><th>${esc(T("Tỷ lệ"))}</th></tr></thead><tbody>${dateRows}</tbody></table></div></section>`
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

  FinApp.registerMode("stats", { label: "📊 Thống kê", mount, unmount });
  return { render };
})();
