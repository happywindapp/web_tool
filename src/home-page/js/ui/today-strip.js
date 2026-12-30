// One row under the search box: date, session, settlement, next closure, futures expiry, plus local personal reminders when present. No network.
const TodayStrip = (() => {
  const bar = document.getElementById("today"), on = document.getElementById("today-on");
  const DAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const PHASES = { pre: "Sàn chưa mở cửa", ato: "Đang khớp lệnh ATO", open: "Sàn đang khớp lệnh", break: "Sàn nghỉ trưa", atc: "Đang khớp lệnh ATC", plo: "Khớp lệnh sau giờ (PLO)", closed: "Sàn đóng cửa", holiday: "Sàn nghỉ lễ" };
  const LIVE = new Set(["ato", "open", "atc", "plo"]);
  let deps = null, shown = "";

  const dm = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const sure = (text, x) => text + (x.estimated ? " " + T("(dự kiến)") : "");
  const safeStore = () => { try { return localStorage; } catch { return null; } };

  function items(f, me) {
    const cal = "vietnamese-lunar-calendar", out = [
      [`tools/${cal}.html`, cal, `${T(DAYS[f.weekday])} ${dm(f.iso)}/${f.iso.slice(0, 4)} · ${T(f.lunar.leap ? "âm {d}/{m} nhuận" : "âm {d}/{m}", f.lunar)}`],
      ["tools/vn-stock-price-board.html", "vn-stock-price-board", T(PHASES[f.phase]), LIVE.has(f.phase) ? "live" : ""],
    ];
    if (f.buy) out.push([`tools/${cal}.html?trading=1`, cal, sure(T("Mua phiên {on} → hàng về {arrives}", { on: dm(f.buy.on), arrives: dm(f.buy.arrives) }), f.buy)]);
    if (f.closure) {
      const c = f.closure, vars = { name: T(c.label), days: c.from === c.to ? dm(c.from) : `${dm(c.from)}–${dm(c.to)}`, reopen: dm(c.reopen) };
      out.push([`tools/${cal}.html?trading=1`, cal, sure(T(c.now ? "Đang nghỉ {name} {days}, mở lại {reopen}" : "Nghỉ {name} {days}, mở lại {reopen}", vars), c)]);
    }
    if (f.expiry) out.push(["tools/vn-securities-calculator.html?calc=dv-futures-basis-expiry", "vn-securities-calculator",
      sure(f.expiry.days ? T("{contract} đáo hạn {on}, còn {n} ngày", { contract: f.expiry.contract, on: dm(f.expiry.on), n: f.expiry.days }) : T("{contract} đáo hạn hôm nay", { contract: f.expiry.contract }), f.expiry)]);

    if (me) {
      if (me.studyResume) out.push([`study/${me.studyResume}.html#resume`, "", T("📝 Làm tiếp {code}", { code: me.studyResume }), "me"]);
      if (me.studyDue > 0) out.push(["study/review.html?mode=wrong", "", T("🎓 Ôn {n} câu đến hạn", { n: I18n.num(me.studyDue) }), "me"]);
      if (me.calcDue > 0) out.push(["tools/securities-exam-calculator.html?review=1&subject=all", "securities-exam-calculator", T("🧮 {n} dạng bài tập đến hạn", { n: I18n.num(me.calcDue) }), "me"]);
      if (me.events.length > 0) {
        const masked = typeof DataMasking !== "undefined" && DataMasking.on();
        let text;
        if (masked) {
          text = T("📅 {n} sự kiện cá nhân trong 7 ngày tới", { n: I18n.num(me.events.length) });
        } else {
          const e = me.events[0], more = me.events.length > 1 ? ` (+${me.events.length - 1})` : "";
          text = (e.days === 0 ? T("{icon} {title}: hôm nay", { icon: e.icon, title: e.title }) : T("{icon} {title} (còn {n} ngày)", { icon: e.icon, title: e.title, n: e.days })) + more;
        }
        out.push([`tools/${cal}.html?panel=annual`, cal, text, "me"]);
      }
      if (me.dayNotes > 0) out.push([`tools/${cal}.html?tab=cal`, cal, T("📝 {n} ghi chú hôm nay", { n: I18n.num(me.dayNotes) }), "me"]);
    }
    return out;
  }

  function render() {
    const hidden = deps.state.read().today === false, searching = !!document.getElementById("q").value.trim();
    bar.hidden = hidden || searching;
    on.hidden = !hidden;
    if (hidden || searching) return;
    const now = new Date(), facts = TodayFacts.of(now);
    if (!facts) { bar.hidden = true; return; }
    const me = typeof TodayPersonal !== "undefined" ? TodayPersonal.collect(safeStore(), now) : null;
    const list = items(facts, me), key = JSON.stringify(list);
    if (key === shown) return;
    shown = key;
    const row = document.createElement("div");
    row.className = "today-row";
    let firstMe = true;
    row.append(...list.map(([href, tool, text, cls]) => {
      const extra = cls === "me" && firstMe ? (firstMe = false, "me me-first") : cls || "";
      const a = Object.assign(document.createElement("a"), { href, textContent: text, className: extra });
      if (tool) a.onclick = () => deps.seen(tool);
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
    if (typeof DataMasking !== "undefined") DataMasking.onChange(render);
    setInterval(() => { if (!document.hidden) render(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  }

  return { init, render };
})();
