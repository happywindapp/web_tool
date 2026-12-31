// Lịch sử thế giới / Việt Nam trong tháng đang xem: sự kiện xếp theo ngày, trùng ngày đang chọn thì tô đậm, bấm ngày để chọn ngày đó.
const HistoryView = (() => {
  const esc = s => Dom.esc(s);
  const yearText = y => (y < 0 ? T("{y} TCN", { y: -y }) : String(y));

  function block(title, list, o) {
    const items = list.filter(e => e.m === o.m).sort((a, b) => a.d - b.d || a.y - b.y);
    if (!items.length) return "";
    const li = e => {
      const jd = LunarCal.jdFromDate(e.d, e.m, o.y), date = e.d + "/" + e.m + "/" + yearText(e.y);
      const head = LunarCal.jdToDate(jd).m === e.m ? `<button type="button" class="lnk" data-jd="${jd}" data-pane-go="1">${esc(date)}</button>` : `<b>${esc(date)}</b>`;
      return `<li${e.d === o.day ? ' class="on"' : ""}>${head} ${esc(T(e.text))}</li>`;
    };
    return `<section class="hist"><h3>${esc(T(title, { m: o.m }))}</h3><ul>${items.map(li).join("")}</ul></section>`;
  }

  // Compact "this day in history" block for DayDetail; empty string when no event matches (d, m).
  function onDay(d, m) {
    const rows = [
      ...HistoryVietnam.filter(e => e.d === d && e.m === m).map(e => ({ ...e, vn: true })),
      ...HistoryWorld.filter(e => e.d === d && e.m === m).map(e => ({ ...e, vn: false })),
    ].sort((a, b) => a.y - b.y);
    if (!rows.length) return "";
    const li = e => {
      const lbl = T(e.vn ? "Việt Nam" : "Thế giới");
      return `<li><b>${esc(yearText(e.y))}</b> <span class="tag">${esc(lbl)}</span> ${esc(T(e.text))}</li>`;
    };
    return `<section class="hist-day"><h3>${esc(T("📜 Ngày này năm xưa"))}</h3><ul>${rows.map(li).join("")}</ul></section>`;
  }

  // o: { y, m, day } — day = selected solar day when it is in the displayed month.
  const render = o => block("Lịch sử thế giới · tháng {m}", HistoryWorld, o) + block("Lịch sử Việt Nam · tháng {m}", HistoryVietnam, o);

  return { render, onDay };
})();
