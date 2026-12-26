// One row under the search box: date, session, settlement, next closure, futures expiry. Computed here, no network.
const TodayStrip = (() => {
  const bar = document.getElementById("today"), on = document.getElementById("today-on");
  const DAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const PHASES = { pre: "Sàn chưa mở cửa", ato: "Đang khớp lệnh ATO", open: "Sàn đang khớp lệnh", break: "Sàn nghỉ trưa", atc: "Đang khớp lệnh ATC", plo: "Khớp lệnh sau giờ (PLO)", closed: "Sàn đóng cửa", holiday: "Sàn nghỉ lễ" };
  const LIVE = new Set(["ato", "open", "atc", "plo"]);
  let deps = null, shown = "";

  const dm = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const sure = (text, x) => text + (x.estimated ? " " + T("(dự kiến)") : "");

  function items(f) {
    const cal = "vietnamese-lunar-calendar", out = [
      [cal, "", `${T(DAYS[f.weekday])} ${dm(f.iso)}/${f.iso.slice(0, 4)} · ${T(f.lunar.leap ? "âm {d}/{m} nhuận" : "âm {d}/{m}", f.lunar)}`],
      ["vn-stock-price-board", "", T(PHASES[f.phase]), LIVE.has(f.phase) ? "live" : ""],
    ];
    if (f.buy) out.push([cal, "?trading=1", sure(T("Mua phiên {on} → hàng về {arrives}", { on: dm(f.buy.on), arrives: dm(f.buy.arrives) }), f.buy)]);
    if (f.closure) {
      const c = f.closure, vars = { name: T(c.label), days: c.from === c.to ? dm(c.from) : `${dm(c.from)}–${dm(c.to)}`, reopen: dm(c.reopen) };
      out.push([cal, "?trading=1", sure(T(c.now ? "Đang nghỉ {name} {days}, mở lại {reopen}" : "Nghỉ {name} {days}, mở lại {reopen}", vars), c)]);
    }
    if (f.expiry) out.push(["vn-securities-calculator", "?calc=dv-futures-basis-expiry",
      sure(f.expiry.days ? T("{contract} đáo hạn {on}, còn {n} ngày", { contract: f.expiry.contract, on: dm(f.expiry.on), n: f.expiry.days }) : T("{contract} đáo hạn hôm nay", { contract: f.expiry.contract }), f.expiry)]);
    return out;
  }

  function render() {
    const hidden = deps.state.read().today === false, facts = hidden ? null : TodayFacts.of(new Date());
    bar.hidden = !facts || !!document.getElementById("q").value.trim();
    on.hidden = !hidden;
    if (!facts) return;
    const list = items(facts), key = JSON.stringify(list);
    if (key === shown) return;
    shown = key;
    const row = document.createElement("div");
    row.className = "today-row";
    row.append(...list.map(([tool, search, text, cls]) => {
      const a = Object.assign(document.createElement("a"), { href: `tools/${tool}.html${search}`, textContent: text, className: cls || "" });
      a.onclick = () => deps.seen(tool);
      return a;
    }));
    const x = Object.assign(document.createElement("button"), { type: "button", className: "today-off", textContent: "✕", title: T("Ẩn dải Hôm nay") });
    x.setAttribute("aria-label", x.title);
    x.onclick = () => { deps.state.update(s => { s.today = false; }); render(); };
    bar.setAttribute("aria-label", T("Hôm nay"));
    bar.replaceChildren(row, x);
  }

  function init(d) {
    deps = d;
    on.onclick = () => { d.state.update(s => { delete s.today; }); render(); };
    setInterval(() => { if (!document.hidden) render(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  }

  return { init, render };
})();
