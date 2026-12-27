// Stats & Session Health mode: KPI summary, per-session SeqNum health, clickable gap/dup events,
// RTT latency percentiles, and clickable breakdowns by MsgType / Symbol / Error code 373 / CompID.
const FixStatsView = (() => {
  const esc = s => Dom.esc(s);
  let root = null, deps = null;

  function tally(msgs, fn) {
    const map = new Map();
    msgs.forEach((m, i) => {
      const k = fn(m, i);
      if (!k) return;
      const cur = map.get(k) || { key: k, count: 0, errors: 0, warns: 0 };
      cur.count++;
      if (m.level === "error") cur.errors++;
      else if (m.level === "warn") cur.warns++;
      map.set(k, cur);
    });
    return [...map.values()].sort((a, b) => b.count - a.count);
  }

  function buildReport() {
    const dict = deps.dict(), sess = deps.session(), lat = deps.latency();
    const msgs = deps.msgs().filter((_, i) => sess.copyOf[i] < 0);
    const byType = tally(msgs, m => m.type).map(r => ({ ...r, label: `${r.key} · ${FixDict.msgName(dict, r.key) || "?"}`, filter: { type: r.key } }));
    const bySym = tally(msgs, m => m.get("55")).map(r => ({ ...r, label: r.key, filter: { q: `55=${r.key}` } }));
    const byErr = tally(msgs, m => m.get("373")).map(r => ({ ...r, label: `${r.key} ${dict.dialect === "venue" ? FixKnow.venueError(r.key) : ""}`.trim(), filter: { q: `373=${r.key}` } }));
    const byDir = tally(msgs, m => m.get("49") || m.get("56") ? `${m.get("49")} → ${m.get("56")}` : "").map(r => ({ ...r, label: r.key, filter: { col: "dir", v: r.key } }));
    return { msgs, dict, sess, lat, byType, bySym, byErr, byDir };
  }

  function exportCsv(rep) {
    const q = v => /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const lines = [["Section", "Key", "Count", "Errors", "Warnings"].join(",")];
    const add = (sec, list) => list.forEach(r => lines.push([sec, r.label, r.count, r.errors, r.warns].map(q).join(",")));
    add("MsgType", rep.byType); add("Symbol", rep.bySym); add("Error373", rep.byErr); add("Direction", rep.byDir);
    return "﻿" + lines.join("\r\n");
  }

  function clocks(rep) {
    if (!rep.msgs.some(m => m.source)) return "";
    const log = rep.lat.pairs.filter(p => p.log).length;
    return T("RTT theo giờ log: {log} cặp · theo tag 52: {fix} cặp", { log, fix: rep.lat.pairs.length - log });
  }

  function exportMd(rep) {
    const num = I18n.num, e = rep.msgs.filter(m => m.level === "error").length, w = rep.msgs.filter(m => m.level === "warn").length;
    const out = [`### FIX Stats (${num(rep.msgs.length)} messages · ${e} errors · ${w} warnings · ${rep.sess.events.length} session issues)`];
    if (rep.lat.stats.count) {
      const s = rep.lat.stats;
      if (clocks(rep)) out.push("- " + clocks(rep));
      out.push(`- RTT (${s.count} pairs): min ${FixTime.delta(s.min)} · avg ${FixTime.delta(s.avg)} · p95 ${FixTime.delta(s.p95)} · max ${FixTime.delta(s.max)}`);
    }
    if (rep.lat.skewed) out.push("- " + T("Bỏ qua {n} cặp có độ trễ âm", { n: rep.lat.skewed }));
    out.push("", ...FixDoctorCard.markdown(rep.sess.doctor));
    const sec = (title, list) => {
      if (!list.length) return;
      out.push("", `#### ${title}`, "| Item | Count | Errors | Warnings |", "|---|---:|---:|---:|");
      list.slice(0, 30).forEach(r => out.push(`| ${r.label.replace(/\|/g, "\\|")} | ${r.count} | ${r.errors} | ${r.warns} |`));
    };
    sec("MsgType", rep.byType); sec("Symbol (55)", rep.bySym); sec("Error 373", rep.byErr);
    return out.join("\n");
  }

  function lifecycleCard(issues) {
    const rows = Object.entries(FixOrderRules.labels).map(([code, label]) => {
      const matches = issues.filter(x => x.code === code);
      const links = matches.slice(0, 100).map(x =>
        `<button data-jump="${x.i}" title="${esc(T(x.key, x.params))}">#${x.i + 1} · ${x.tag}</button>`).join(" ");
      return `<tr><td><label><input type="checkbox" data-rule="${code}" ${deps.off.has(code) ? "" : "checked"}> ${esc(T(label))}</label></td>` +
        `<td>${I18n.num(matches.length)}</td><td>${links}</td></tr>`;
    });
    return `<div class="pane st-card st-wide"><div class="bar"><b>${esc(T("Kiểm vòng đời lệnh"))}</b></div>` +
      `<div class="scroll"><table class="fields"><thead><tr><th>${esc(T("Luật"))}</th><th>${esc(T("Số lượng"))}</th>` +
      `<th>${esc(T("Message · tag (100 cảnh báo đầu mỗi luật)"))}</th></tr></thead><tbody>${rows.join("")}</tbody></table></div></div>`;
  }

  function render() {
    if (!root) return;
    const rep = buildReport(), num = I18n.num;
    if (!rep.msgs.length) {
      root.innerHTML = `<div class="empty">${esc(T("Chưa có dữ liệu FIX để thống kê — hãy dán hoặc mở file ở chế độ Đọc."))}</div>`;
      return;
    }
    const errs = rep.msgs.filter(m => m.level === "error").length;
    const warns = rep.msgs.filter(m => m.level === "warn").length;
    const lifecycle = deps.lifecycle();
    const ls = rep.lat.stats;
    const rttText = ls.count ? `${FixTime.delta(ls.min)} / ${FixTime.delta(ls.avg)} / ${FixTime.delta(ls.p95)} / ${FixTime.delta(ls.max)}` : "—";

    const tableHtml = (title, list, kind) => `<div class="pane st-card"><div class="bar"><b>${esc(title)}</b><span class="muted">${num(list.length)}</span></div>` +
      `<div class="scroll">${list.length ? `<table class="fields st-tbl"><thead><tr><th>${esc(T("Mục"))}</th><th>${esc(T("Số lượng"))}</th><th>${esc(T("Lỗi"))}</th><th>${esc(T("Cảnh báo"))}</th></tr></thead><tbody>` +
        list.map((r, k) => `<tr class="st-click" data-kind="${kind}" data-k="${k}"><td>${esc(r.label)}</td><td>${num(r.count)}</td><td class="${r.errors ? "lv-error" : "muted"}">${r.errors || ""}</td><td class="${r.warns ? "lv-warn" : "muted"}">${r.warns || ""}</td></tr>`).join("") +
        `</tbody></table>` : `<div class="empty">${esc(T("Không có dữ liệu."))}</div>`}</div></div>`;

    const sessRows = rep.sess.sessions.map(s =>
      `<tr><td>${esc(s.key)}</td><td>${num(s.count)}</td><td>${s.minSeq !== null ? `${s.minSeq}..${s.maxSeq}` : "—"}</td>` +
      `<td class="${s.gaps ? "lv-warn" : "muted"}">${s.gaps}</td><td class="${s.dups ? "lv-warn" : "muted"}">${s.dups}</td><td>${s.possDup}</td>` +
      `<td>${s.logons}/${s.logouts}</td><td>${s.resends}</td><td class="${s.rejects ? "lv-error" : "muted"}">${s.rejects}</td></tr>`).join("");

    const legacy = rep.sess.events.filter(e => !e.code);
    const evRows = legacy.length
      ? `<ul class="issues st-events">${legacy.slice(0, 100).map(ev =>
          `<li class="${ev.level}" data-jump="${ev.i}">#${ev.i + 1} · ${esc(T(ev.key, ev.params))}</li>`).join("")}</ul>`
      : rep.sess.events.length ? "" : `<div class="good" style="padding:8px 10px">✔ ${esc(T("Không phát hiện nhảy cóc/trùng SeqNum (34) hoặc trùng ClOrdID (11)."))}</div>`;

    root.innerHTML =
      `<div class="mode-bar">` +
        (rep.sess.copies ? `<span class="muted">${esc(T("Bỏ qua {n} message lặp lại", { n: num(rep.sess.copies) }))}</span>` : "") +
        `<div class="st-kpis">` +
          `<div class="kpi"><span>${esc(T("Tổng message"))}</span><b>${num(rep.msgs.length)}</b></div>` +
          `<div class="kpi st-click" data-bad="1"><span>${esc(T("Lỗi / Cảnh báo"))}</span><b class="${errs ? "lv-error" : warns ? "lv-warn" : "lv-ok"}">${num(errs)} / ${num(warns)}</b></div>` +
          `<div class="kpi"><span>${esc(T("Cảnh báo phiên"))}</span><b class="${rep.sess.events.length ? "lv-warn" : "lv-ok"}">${num(rep.sess.events.length)}</b></div>` +
          `<div class="kpi"><span>${esc(T("Cảnh báo vòng đời"))}</span><b class="${lifecycle.length ? "lv-warn" : "lv-ok"}">${num(lifecycle.length)}</b></div>` +
          `<div class="kpi"><span>${esc(T("Độ trễ RTT (min / avg / p95 / max)"))}</span><b>${esc(rttText)}</b>${esc(clocks(rep))}${rep.lat.skewed ? esc(T("Bỏ qua {n} cặp có độ trễ âm", { n: rep.lat.skewed })) : ""}</div>` +
        `</div>` +
        `<span class="sep"></span>` +
        `<button id="stCsv">⬇ CSV</button><button id="stMd">📋 ${esc(T("Chép Markdown"))}</button>` +
      `</div>` +
      `<div class="st-body">` +
        `<div class="pane st-card st-wide"><div class="bar"><b>🩺 ${esc(T("Sức khoẻ phiên FIX (SeqNum 34 & sự kiện phiên)"))}</b><span class="muted">${esc(T("Bấm dòng cảnh báo để nhảy tới message ở chế độ Đọc"))}</span></div>` +
          `<div class="scroll">${FixDoctorCard.html(rep.sess.doctor)}<table class="fields"><thead><tr><th>${esc(T("Phiên"))}</th><th>Msg</th><th>Seq (34)</th><th>Gap</th><th>Dup</th><th>43=Y</th><th>Logon/Out</th><th>Resend</th><th>Reject</th></tr></thead><tbody>${sessRows}</tbody></table>${evRows}</div></div>` +
        lifecycleCard(lifecycle) +
        tableHtml(T("Theo loại message (MsgType)"), rep.byType, "type") +
        tableHtml(T("Theo mã CK (Symbol 55)"), rep.bySym, "sym") +
        tableHtml(T("Theo mã lỗi Server Sàn (373)"), rep.byErr, "err") +
        tableHtml(T("Theo chiều Gửi → Nhận"), rep.byDir, "dir") +
      `</div>`;

    const lists = { type: rep.byType, sym: rep.bySym, err: rep.byErr, dir: rep.byDir };
    root.querySelectorAll("tr[data-kind]").forEach(tr => {
      tr.onclick = () => { const item = lists[tr.dataset.kind][+tr.dataset.k]; if (item) deps.jumpFilter(item.filter); };
    });
    root.querySelectorAll("[data-rule]").forEach(box => { box.onchange = () => deps.toggleRule(box.dataset.rule, box.checked); });
    const badKpi = root.querySelector("[data-bad]");
    if (badKpi) badKpi.onclick = () => deps.jumpFilter({ onlyBad: true });
    root.querySelectorAll("[data-jump]").forEach(li => { li.onclick = () => deps.jumpMsg(+li.dataset.jump); });
    root.querySelector("#stCsv").onclick = () => Dom.download(exportCsv(rep), "fix-stats.csv", "text/csv;charset=utf-8");
    root.querySelector("#stMd").onclick = async () => {
      const ok = await Dom.copy(exportMd(rep));
      LinkIO.note(ok ? T("✔ Đã chép.") : T("✖ Trình duyệt chặn sao chép."), ok ? "good" : "bad");
    };
  }

  function init(container, d) { root = container; deps = d; }
  return { init, render };
})();
