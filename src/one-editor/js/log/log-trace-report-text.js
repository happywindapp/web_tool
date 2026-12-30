// Trace report as Markdown or one static HTML page (no script): masked ids, no raw log text unless picked, guesses marked. Data: LogTrace.report.
const TraceReport = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const cell = s => String(s).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/[\r\n]+/g, " ");
  const STATUS = () => ({ ok: T("có trả lời"), noresp: T("thiếu response"), timeout: T("timeout (có ghi trong log)"), negative: T("thời gian âm — lệch đồng hồ"), dup: T("trùng"), orphan: T("chỉ có kết thúc"), unclear: T("không rõ cặp"), notime: T("không có giờ") });
  const GUESS = new Set(["noresp", "negative", "dup", "orphan", "unclear"]);
  const ms = x => x == null ? "—" : I18n.num(x) + " ms";
  // A log with times only sits on 1970-01-01: no made-up date.
  const stamp = t => t == null ? "—" : new Date(t).toISOString().slice(t >= 0 && t < 31536e6 ? 11 : 0, 23).replace("T", " ");

  // Service names and log lines pass the anonymizer (one session, so the same value keeps its alias).
  function masked(rep) {
    if (typeof DataMasking !== "undefined" && !DataMasking.on()) return rep;
    const s = SmartAnonPure.createSession(), hide = t => SmartAnonPure.anonymize(t, {}, s).text;
    return { sum: { ...rep.sum, stats: { ...rep.sum.stats, rows: rep.sum.stats.rows.map(r => ({ ...r, service: hide(r.service) })) } }, list: rep.list.map(x => ({ ...x, calls: x.calls.map(c => ({ ...c, svc: hide(c.svc) })), lines: x.lines.map(l => ({ svc: hide(l.svc), text: hide(l.text) })) })) };
  }

  function blocks(rep) {
    const s = rep.sum, n = I18n.num, st = STATUS(), all = s.stats.all, mark = k => st[k] + (GUESS.has(k) ? " (" + T("suy đoán") + ")" : "");
    const lat = [[T("Service"), "n", "P50", "P95", "P99", "max", T("Bị loại"), "Retry"], ...[{ ...all, service: T("Tất cả") }, ...s.stats.rows].map(r => [r.service, n(r.n), ...(r.n ? [ms(r.p50), ms(r.p95), ms(r.p99), ms(r.max)] : [T("thiếu dữ liệu"), "—", "—", "—"]), n(r.excluded), n(r.retry)])];
    const out = Object.entries(all.out).filter(([, x]) => x).map(([k, x]) => [mark(k), n(x)]);
    return { mark, lat, out: [[T("Vì sao bị loại khỏi độ trễ"), T("Số lần gọi")], ...out],
      facts: [T("{e} sự kiện từ {k} nguồn · {t} trace · {x} sự kiện ERROR.", { e: n(s.events), k: s.sources.length, t: n(s.flags.all), x: n(s.errors) }), T("{n} sự kiện không có ID nên không thuộc trace nào.", { n: n(s.events - s.keyed) }),
        T("Độ trễ chỉ tính từ cặp bắt đầu / kết thúc rõ ràng; P = phần tử thứ ceil(p × n) sau khi sắp xếp."), ...(s.stats.skew < 0 ? [T("⚠ Có cặp thời gian âm (tới {ms}) — đồng hồ các nguồn lệch nhau, đặt lại offset.", { ms: ms(s.stats.skew) })] : [])] };
  }
  const callRow = (x, c, mark) => [c.svc, c.req || "—", c.att > 1 ? "#" + c.att : "1", mark(c.st), c.t0 == null || x.t0 == null ? "—" : "+" + I18n.num(Math.round(c.t0 - x.t0)) + " ms", ms(c.d)];
  const callHead = () => [T("Service"), T("ID lần gọi"), T("Lần thử"), T("Kết quả"), T("Bắt đầu"), T("Độ trễ")];

  function markdown(raw) {
    const rep = masked(raw), b = blocks(rep), table = rows => rows.map((r, i) => "| " + r.map(cell).join(" | ") + " |" + (i ? "" : "\n|" + r.map(() => "---").join("|") + "|")).join("\n");
    return ["# " + T("Báo cáo trace"), ...b.facts.map(f => "- " + f), "", "## " + T("Độ trễ"), "", table(b.lat), "", ...(b.out.length > 1 ? [table(b.out), ""] : []), "## " + T("Trace cần xem"), "",
      ...rep.list.flatMap(x => ["### " + x.id, "", T("{n} sự kiện · {e} ERROR · bắt đầu {t} · dài {d}", { n: I18n.num(x.events), e: x.err, t: stamp(x.t0), d: ms(x.d) }), "", ...(x.calls.length ? [table([callHead(), ...x.calls.map(c => callRow(x, c, b.mark))]), ""] : []), ...x.lines.map(l => "- `" + (l.svc + ": " + l.text).replace(/`/g, "'") + "`"), ...(x.lines.length ? [""] : [])])].join("\n");
  }

  function bars(x) {
    const span = Math.max(1, x.t1 - x.t0), H = 18, W = 600;
    return "<svg viewBox=\"0 0 " + W + " " + x.calls.length * H + "\" role=\"img\" aria-label=\"waterfall " + esc(x.id) + "\">" + x.calls.map((c, i) => {
      if (c.t0 == null) return "";
      const a = (Math.min(c.t0, c.t1 ?? c.t0) - x.t0) / span * W, w = c.t1 == null ? W - a : Math.abs(c.t1 - c.t0) / span * W;
      return "<rect class=\"" + c.st + "\" x=\"" + a.toFixed(1) + "\" y=\"" + (i * H + 3) + "\" width=\"" + Math.max(2, w).toFixed(1) + "\" height=\"12\"/><text x=\"" + Math.min(a + 4, W - 120).toFixed(1) + "\" y=\"" + (i * H + 13) + "\">" + esc(c.svc.slice(0, 40)) + (c.d == null ? "" : " " + esc(ms(c.d))) + "</text>";
    }).join("") + "</svg>";
  }
  function html(raw) {
    const rep = masked(raw), b = blocks(rep), table = rows => "<div class=\"t\"><table>" + rows.map((r, i) => "<tr>" + r.map(c => (i ? "<td>" : "<th>") + esc(c) + (i ? "</td>" : "</th>")).join("") + "</tr>").join("") + "</table></div>", title = esc(T("Báo cáo trace"));
    const css = "body{font:14px/1.5 system-ui,sans-serif;max-width:960px;margin:24px auto;padding:0 16px;color:#1f2937}table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #d1d5db;padding:3px 8px;text-align:left}th{background:#f1f5f9}.t{overflow-x:auto}svg{width:100%;background:#f8fafc;border:1px solid #d1d5db}rect{fill:#5eaab5}.timeout,.noresp{fill:#dc8a7a}.negative,.unclear,.dup,.orphan,.notime{fill:#d9b86a}text{font-size:10px;fill:#111827}code{white-space:pre-wrap;overflow-wrap:anywhere}";
    return "<!doctype html>\n<html lang=\"" + I18n.lang + "\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\"><title>" + title + "</title><style>" + css + "</style></head><body>\n<h1>" + title + "</h1>\n<ul>" + b.facts.map(f => "<li>" + esc(f) + "</li>").join("") + "</ul>\n<h2>" + esc(T("Độ trễ")) + "</h2>\n" + table(b.lat) + (b.out.length > 1 ? table(b.out) : "") + "\n<h2>" + esc(T("Trace cần xem")) + "</h2>\n"
      + rep.list.map(x => "<h3>" + esc(x.id) + "</h3><p>" + esc(T("{n} sự kiện · {e} ERROR · bắt đầu {t} · dài {d}", { n: I18n.num(x.events), e: x.err, t: stamp(x.t0), d: ms(x.d) })) + "</p>" + (x.calls.length && x.t0 != null ? bars(x) : "") + (x.calls.length ? table([callHead(), ...x.calls.map(c => callRow(x, c, b.mark))]) : "") + x.lines.map(l => "<p><code>" + esc(l.svc + ": " + l.text) + "</code></p>").join("")).join("\n") + "\n</body></html>\n";
  }
  return { markdown, html, STATUS, GUESS, ms, stamp };
})();
