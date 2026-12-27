// Message timeline: enhanced query filtering (FixQuery), column sort, chunked pagination for large logs, Δt latency column, session issue indicators, CSV export.
const Timeline = (() => {
  const PAGE_SIZE = 500;
  const ADMIN = new Set(["0", "1", "2", "4", "5", "A"]), BROADCAST = new Set(["h", "f"]), REJECT = new Set(["3", "j", "9"]);
  const ICON = { error: "✖", warn: "⚠", info: "ℹ", ok: "✔" };
  const COLS = [
    { id: "n", label: "#" }, { id: "time", label: "Giờ gửi" }, { id: "dt", label: "Δt" }, { id: "dir", label: "Gửi → Nhận" },
    { id: "type", label: "Loại message" }, { id: "55", label: "Symbol" }, { id: "54", label: "Side" }, { id: "11", label: "ClOrdID" },
    { id: "41", label: "OrigClOrdID" }, { id: "37", label: "OrderID" }, { id: "st", label: "Trạng thái" },
    { id: "qty", label: "SL" }, { id: "px", label: "Giá" }, { id: "58", label: "Text" }, { id: "lv", label: "Kiểm tra" },
  ];
  const NUM_COLS = new Set(["n", "qty", "px", "dt", "34", "38", "32", "14", "151", "44", "31", "640", "6464"]);
  const first = (m, tags) => { for (const t of tags) { const v = m.get(t); if (v) return v; } return ""; };
  const mean = (d, m, t) => TagInfo.text(d, m, t);

  function status(d, m) {
    const pair = (a, b) => [mean(d, m, a), mean(d, m, b)].filter(Boolean).join(" / ");
    if (m.get("150")) return pair("150", "39");
    if (m.get("373")) { const t = TagInfo.text(d, m, "373"); return t === m.get("373") ? t : `${m.get("373")} ${t}`; }
    if (m.get("380")) return mean(d, m, "380");
    if (m.get("434")) return pair("434", "102");
    return mean(d, m, "537") || mean(d, m, "340");
  }

  function msgLevel(m, i, ctx) {
    const sess = ctx.sessionByMsg && ctx.sessionByMsg.get(i);
    if (m.level === "error") return "error";
    if (m.level === "warn" || (sess && sess.length)) return "warn";
    return m.level;
  }

  function cell(id, m, i, ctx) {
    const d = ctx.dict;
    switch (id) {
      case "n": return String(i + 1);
      case "source": return m.sourceName || "";
      case "time": return FixTime.short(m.get("52"), ctx.tz);
      case "dt": return ctx.deltas && ctx.deltas[i] !== null && ctx.deltas[i] !== undefined ? FixTime.delta(ctx.deltas[i]) : "";
      case "dir": return m.get("49") || m.get("56") ? `${m.get("49")} → ${m.get("56")}` : "";
      case "type": return `${FixDict.msgName(d, m.type) || "?"} (${m.type})`;
      case "54": return TagInfo.text(d, m, "54", true);
      case "st": return status(d, m);
      case "qty": return first(m, ["38", "32"]);
      case "px": return first(m, ["44", "640", "31"]);
      case "lv": {
        const lv = msgLevel(m, i, ctx);
        const sessN = ctx.sessionByMsg && ctx.sessionByMsg.get(i) ? ctx.sessionByMsg.get(i).length : 0;
        const cnt = m.issues.filter(x => x.level === lv).length + (lv === "warn" ? sessN : 0);
        return lv === "ok" ? ICON.ok : `${ICON[lv]} ${cnt}`;
      }
      default: return m.get(id);
    }
  }

  function sortKey(id, m, i, ctx) {
    if (id === "n") return i;
    if (id === "time") return FixTime.ms(m.get("52")) ?? -1;
    if (id === "dt") return ctx.deltas && ctx.deltas[i] !== null && ctx.deltas[i] !== undefined ? ctx.deltas[i] : -1e15;
    const raw = cell(id, m, i, ctx);
    if (NUM_COLS.has(id) || /^-?\d+(\.\d+)?$/.test(raw)) return raw === "" ? -1e15 : Number(raw);
    return raw.toLowerCase();
  }

  const purpose = (d, m) => [d.dialect === "venue" ? (FixKnow.venuePurpose(m) || {}).purpose : "", FixKnow.msgDoc(m.type)].filter(Boolean).join("\n\n");

  function columns(ctx) {
    const list = [...COLS.slice(0, -1), ...ctx.cols.map(t => ({ id: t, label: `${FixDict.name(ctx.dict, t) || t} (${t})`, extra: true })), COLS[COLS.length - 1]];
    if (ctx.multiSource) list.splice(1, 0, { id: "source", label: "Nguồn" });
    if (!ctx.layout) return list;
    const at = id => { const k = ctx.layout.indexOf(id); return k < 0 ? 1e6 + list.findIndex(c => c.id === id) : k; };
    return list.sort((a, b) => at(a.id) - at(b.id));
  }

  function visible(msgs, f, ctx) {
    const terms = FixQuery.parse(f.q);
    const cols = ColView.active();
    const out = [];
    msgs.forEach((m, i) => {
      if (f.only && !f.only.has(i)) return;
      if (f.type && m.type !== f.type) return;
      if (f.hideAdmin && ADMIN.has(m.type) && f.type !== m.type) return;
      if (f.hideBc && BROADCAST.has(m.type) && f.type !== m.type) return;
      const lv = msgLevel(m, i, ctx);
      if (f.onlyBad && lv !== "error" && lv !== "warn") return;
      if (f.onlyNotes && !Notes.get(i)) return;
      if (cols && !ColView.match(id => cell(id, m, i, ctx), () => FixTime.stamp(m.get("52"), ctx.tz))) return;
      if (FixQuery.match(m, terms)) out.push(i);
    });
    if (ctx.sort && ctx.sort.col && ctx.sort.dir) {
      const mul = ctx.sort.dir === "asc" ? 1 : -1, col = ctx.sort.col;
      out.sort((a, b) => {
        const va = sortKey(col, msgs[a], a, ctx), vb = sortKey(col, msgs[b], b, ctx);
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul || (a - b);
        return String(va).localeCompare(String(vb)) * mul || (a - b);
      });
    }
    return out;
  }

  const numCell = i => { const n = Notes.get(i); return Dom.esc(String(i + 1)) + (n ? ` <span class="anno-mark" title="${Dom.esc(n)}">📝</span>` : ""); };
  const head = c => c.extra ? c.label : T(c.label);

  function render(table, msgs, vis, sel, ctx) {
    const cols = columns(ctx), esc = Dom.esc, sort = ctx.sort || {};
    const limit = Math.max(PAGE_SIZE, ctx.limit || PAGE_SIZE);
    const thead = `<thead><tr>${cols.map(c => {
      const sIcon = sort.col === c.id ? (sort.dir === "asc" ? "▲" : "▼") : "⇅";
      const sCls = sort.col === c.id ? "th-sort on" : "th-sort";
      return `<th draggable="true" data-col="${esc(c.id)}" title="${esc(T("{col} — bấm để lọc, kéo để đổi chỗ", { col: head(c) }))}">${esc(head(c))}<button type="button" class="${sCls}" data-sort="${esc(c.id)}" title="${esc(T("Sắp xếp cột {col}", { col: head(c) }))}">${sIcon}</button></th>`;
    }).join("")}</tr></thead>`;
    const slice = vis.slice(0, limit);
    const rows = slice.map(i => {
      const m = msgs[i], lv = msgLevel(m, i, ctx);
      const copy = ctx.multiSource && ctx.copyOf?.[i] >= 0;
      const cls = [copy ? "log-copy" : "", i === sel ? "sel" : "", ADMIN.has(m.type) || BROADCAST.has(m.type) ? "admin" : "", ctx.inbound(m) ? "in" : "", Notes.get(i) ? "noted" : ""].join(" ").trim();
      const tcls = REJECT.has(m.type) ? "t-rej" : m.type === "8" ? "t-er" : "t-app";
      return `<tr data-i="${i}" class="${cls}">${cols.map(c => {
        const v = cell(c.id, m, i, ctx);
        const k = c.id === "lv" ? `lv-${lv}` : c.id === "type" ? tcls : c.id === "dir" ? "dir" : c.id === "dt" ? "dt-col" : "";
        const tip = c.id === "time" ? FixTime.full(m.get("52"), ctx.tz) || v : c.id === "type" ? purpose(ctx.dict, m) || v : v;
        return `<td class="${k}" data-col="${esc(c.id)}" title="${esc(copy ? T("Lặp lại message #{n}", { n: ctx.copyOf[i] + 1 }) : tip)}">${c.id === "n" ? numCell(i) : esc(v)}</td>`;
      }).join("")}</tr>`;
    }).join("");
    const rem = vis.length - slice.length;
    const more = rem > 0
      ? `<tr><td class="more" colspan="${cols.length}">${esc(T("Đang hiện {shown}/{total} message.", { shown: I18n.num(slice.length), total: I18n.num(vis.length) }))} ` +
        `<button type="button" data-more="1000">${esc(T("Hiện thêm +1.000"))}</button> <button type="button" data-more="all">${esc(T("Hiện tất cả"))}</button></td></tr>`
      : "";
    table.innerHTML = thead + `<tbody>${rows}${more}</tbody>`;
  }

  function csv(msgs, vis, ctx) {
    const cols = [...columns(ctx).filter(c => c.id !== "lv"), { id: "note", label: "Ghi chú" }, { id: "issues", label: "Lỗi/cảnh báo" }, { id: "raw", label: "Raw" }];
    const q = v => {
      if (TextUtil.excelExact(v)) return `"=""${v}"""`;
      const s = /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v) ? "'" + v : v;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const val = (c, m, i) => c.id === "raw" ? m.raw : c.id === "note" ? Notes.get(i)
      : c.id === "issues" ? [...m.issues.filter(x => x.level !== "info"), ...((ctx.sessionByMsg && ctx.sessionByMsg.get(i)) || [])].map(x => T(x.key, x.params)).join("; ")
      : cell(c.id, m, i, ctx);
    return "﻿" + [cols.map(c => q(head(c))).join(","), ...vis.map(i => cols.map(c => q(val(c, msgs[i], i))).join(","))].join("\r\n");
  }

  return { visible, render, csv, columns, numCell, msgLevel, ADMIN, PAGE_SIZE };
})();
