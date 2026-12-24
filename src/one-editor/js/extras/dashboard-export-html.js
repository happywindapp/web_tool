// Dashboard → one offline HTML page: charts as inline SVG + their numbers as tables; only what the charts show, filters are counted but not spelled out.
const DashExport = (() => {
  const label = k => k === DashData.OTHER ? T("Khác (gộp)") : k === "" || k == null ? T("(trống)") : String(k);
  // Up to 15 significant digits: I18n.num stops at 3 decimals, which shows 0.0004 as 0.
  const fmts = new Map(), num = (v, d = 15) => { const k = I18n.lang + d; if (!fmts.has(k)) fmts.set(k, new Intl.NumberFormat(I18n.lang, { maximumSignificantDigits: d })); return fmts.get(k).format(v); };
  const short = v => { const a = Math.abs(v), f = (x, u) => I18n.num(Math.round(x * 10) / 10) + u; return a >= 1e12 ? v.toExponential(1) : a >= 1e9 ? f(v / 1e9, "B") : a >= 1e6 ? f(v / 1e6, "M") : a >= 1e4 ? f(v / 1e3, "K") : a && a < 1e-6 ? v.toExponential(1) : num(v, 4); };
  const agg = c => c.agg === "count" && !c.y ? "COUNT" : c.agg.toUpperCase() + " " + c.y;
  const title = c => c.title || (c.type === "scatter" ? c.y + " × " + c.x : agg(c) + " · " + c.x + (c.g && c.type !== "pie" ? " · " + c.g : ""));
  const NOTE = () => ({ notnum: T("{n} ô không phải số — không tính"), blank: T("{n} ô trống — không coi là 0"), baddate: T("{n} dòng có ngày trống hoặc không đọc được — không vẽ"), badx: T("{n} dòng có trục X không phải số — không vẽ"), gaps: T("thiếu {n} ngày ở giữa chuỗi"), folded: T("gộp {n} giá trị nhỏ vào “Khác”"), sampled: T("vẽ mẫu {shown} trong {n} điểm — tổng vẫn tính đủ"), cut: T("bảng hiện {shown} trong {n} nhóm — tổng vẫn tính đủ") });
  const note = n => NOTE()[n.code].replace("{n}", I18n.num(n.n)).replace("{shown}", I18n.num(n.shown || 0));
  const draw = (r, c, w, colors) => DashSvg.draw(r, { w, colors, label, short, num, title: title(c) });

  function page(list, info) {
    const esc = DashSvg.esc, css = "body{font:14px/1.5 system-ui,sans-serif;margin:0 auto;padding:20px 16px;max-width:1200px;color:#0f172a;background:#f8fafc}h1{font-size:20px}section{background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin:0 0 16px}h2{font-size:15px;margin:0 0 6px}svg{max-width:100%;height:auto}p{color:#64748b;margin:4px 0}.t{overflow:auto;max-height:24em}table{border-collapse:collapse}td,th{border:1px solid #dbe2ea;padding:3px 8px;text-align:left}td.n{text-align:right;font-variant-numeric:tabular-nums}th{background:#f1f5f9}";
    const table = rows => "<div class=\"t\"><table>" + rows.map((r, i) => "<tr>" + r.map(v => i ? "<td" + (typeof v === "number" ? " class=\"n\">" + esc(num(v)) : ">" + esc(v ?? "—")) + "</td>" : "<th>" + esc(v) + "</th>").join("") + "</tr>").join("") + "</table></div>";
    return "<!doctype html>\n<html lang=\"" + I18n.lang + "\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\"><title>Dashboard</title><style>" + css + "</style></head><body>\n<h1>Dashboard</h1>\n<p>" + esc(info) + "</p>\n"
      + list.map(({ c, r }) => "<section><h2>" + esc(title(c)) + "</h2>" + (c.type === "table" ? "" : draw(r, c, 900, DashSvg.LIGHT).svg) + (r.notes.length ? "<p>" + esc(r.notes.map(note).join(" · ")) + "</p>" : "") + "<details" + (c.type === "table" ? " open" : "") + "><summary>" + esc(T("Bảng số liệu")) + "</summary>" + table(DashData.rowsTable(r, c, label)) + "</details></section>").join("\n") + "\n</body></html>\n";
  }

  // SVG text → PNG at twice the size, drawn from a local blob.
  async function png(svg) {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth * 2; c.height = img.naturalHeight * 2;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(T("Không tạo được PNG.")))), "image/png"));
    } finally { URL.revokeObjectURL(url); }
  }
  return { label, num, short, title, note, draw, page, png };
})();
