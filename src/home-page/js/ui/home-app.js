// Cards: search, group filter, pins (first), then most recently opened.
const HomeApp = (() => {
  const main = document.querySelector("main"), q = document.getElementById("q"), theme = document.getElementById("theme"), maskBtn = document.getElementById("mask-btn");
  const state = HomeState.create(Object.keys(TOOL_CARDS));
  const { fold } = FeatureSearch;
  const seen = id => state.update(s => { s.seen[id] = Date.now(); });
  let cat = "all", painted = "";

  // Both languages, so a word shown on a card is found whatever the UI language.
  function searchText(el) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = [];
    while (walk.nextNode()) { const vi = walk.currentNode.data.trim(); if (vi) out.push(vi, HOME_EN[vi] || ""); }
    return fold(out.join(" "));
  }

  function button(cls, text, onclick) {
    const b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = text;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); onclick(); };
    return b;
  }

  const cards = [...main.querySelectorAll("a.card")].map((el, i) => {
    const href = el.getAttribute("href"), id = href.split("/").pop().replace(".html", ""), meta = TOOL_CARDS[id];
    const text = searchText(el) + " " + meta.kw, vi = el.querySelector("h2").textContent, mark = el.querySelector(".mark").textContent;
    const head = el.querySelector(".card-head"), h2 = head.querySelector("h2"), title = document.createElement("div");
    const fresh = meta.since && Date.now() - Date.parse(meta.since) < 30 * 864e5;
    title.className = "head-text";
    h2.replaceWith(title);
    title.append(h2);
    title.insertAdjacentHTML("beforeend", `<div class="tags">${fresh ? '<span class="new">Mới</span>' : ""}<span class="net ${meta.net}">${NET_LABELS[meta.net]}</span></div>`);
    const pin = button("pin", "★", () => { state.update(s => { s.pins = s.pins.includes(id) ? s.pins.filter(x => x !== id) : [...s.pins, id]; }); render(); });
    pin.title = "Ghim / bỏ ghim";
    head.append(pin);
    const demoBtn = button("demo", T("Thử mẫu"), () => { seen(id); location.href = href + "?demo=" + meta.demo; });
    el.querySelector(".card-body").append(demoBtn);
    el.addEventListener("click", () => seen(id));
    return { el, id, cat: meta.cat, pin, demoBtn, i, text, vi, mark };
  });
  main.insertAdjacentHTML("beforeend", '<div class="empty" role="status" hidden data-i18n-skip><p></p><button type="button" class="empty-reset"></button></div>');
  const empty = main.querySelector(".empty"), emptyMsg = empty.querySelector("p"), emptyBtn = empty.querySelector("button");

  // The one list used both for painting and for Enter.
  function visible() {
    const s = state.read(), words = fold(q.value).split(/\s+/).filter(Boolean), rank = c => (s.pins.includes(c.id) ? 0 : 1);
    return cards.filter(c => (cat === "all" || (cat === "pin" ? !rank(c) : c.cat === cat)) && words.every(w => c.text.includes(w)))
      .sort((a, b) => rank(a) - rank(b) || (s.seen[b.id] || 0) - (s.seen[a.id] || 0) || a.i - b.i);
  }

  function selectCat(next) {
    cat = next;
    groups.forEach(x => x.classList.toggle("on", x.dataset.cat === next));
    render();
  }

  emptyBtn.onclick = () => { q.value = ""; selectCat("all"); };

  function render() {
    const { pins } = state.read(), show = visible();
    cards.forEach(c => { c.el.hidden = !show.includes(c); c.pin.setAttribute("aria-pressed", pins.includes(c.id)); });
    const order = show.map(c => c.id).join();
    if (order !== painted) { show.forEach(c => main.insertBefore(c.el, empty)); painted = order; }
    TodayStrip.render();
    BackupDialog.renderReminder();
    const hits = FeatureResults.render(state.read());
    const none = hits + show.length === 0;
    empty.hidden = !none;
    if (none) {
      const noPins = cat === "pin" && !q.value.trim();
      emptyMsg.textContent = T(noPins ? "Chưa ghim công cụ nào — bấm ★ trên thẻ để ghim." : "Không có công cụ phù hợp.");
      emptyBtn.textContent = T(noPins ? "Xem tất cả công cụ" : "Xoá lọc");
    }
  }

  function labels() {
    q.setAttribute("aria-label", T("Tìm công cụ, tính năng"));
    document.getElementById("give-open").setAttribute("aria-label", T("Dán / mở file…"));
    theme.setAttribute("aria-label", T("Đổi giao diện sáng/tối"));
    document.querySelector(".ui-size-pick")?.setAttribute("aria-label", T("Cỡ chữ giao diện (dùng chung mọi công cụ)"));
    paintMask();
    cards.forEach(c => {
      c.pin.setAttribute("aria-label", T("Ghim / bỏ ghim") + ": " + c.el.querySelector("h2").textContent);
      c.demoBtn.textContent = T("Thử mẫu");
    });
  }

  function paintMask() {
    if (!maskBtn) return;
    const on = DataMasking.on();
    maskBtn.setAttribute("aria-pressed", String(on));
    maskBtn.classList.toggle("on", on);
    const tip = T(on ? "Đang che dữ liệu nhạy cảm — bấm để tắt" : "Đang tắt che dữ liệu nhạy cảm — bấm để bật");
    maskBtn.title = tip;
    maskBtn.setAttribute("aria-label", tip);
  }
  if (maskBtn) maskBtn.onclick = () => DataMasking.set(!DataMasking.on());
  DataMasking.onChange(paintMask);

  const paintTheme = () => { theme.textContent = document.documentElement.dataset.theme === "dark" ? "☀" : "☾"; };
  theme.onclick = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("web_tool.theme", next); } catch { /* storage blocked */ }
    paintTheme();
  };

  const root = document.documentElement, view = document.getElementById("view"), intro = document.getElementById("intro");
  const paintView = () => view.setAttribute("aria-pressed", root.dataset.view === "compact");
  view.onclick = () => { root.dataset.view = root.dataset.view === "compact" ? "full" : "compact"; state.update(s => { s.view = root.dataset.view; }); paintView(); };
  addEventListener("home-view", paintView);
  // Click runs before the element toggles, so the new state is the opposite.
  intro.querySelector("summary").addEventListener("click", () => { const open = !intro.open; state.update(s => { s.facts = open; }); });

  const groups = [...document.querySelectorAll(".cats button")];
  groups.forEach(b => { b.onclick = () => selectCat(b.dataset.cat); });
  q.addEventListener("input", render);
  q.addEventListener("keydown", e => {
    if (e.isComposing || FeatureResults.onKey(e)) return;
    if (e.key === "Escape") { q.value = ""; render(); }
    else if (e.key === "Enter" && q.value.trim()) visible()[0]?.el.click();
  });
  addEventListener("keydown", e => {
    const typing = /^(input|textarea|select)$/i.test(document.activeElement?.tagName || "");
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); q.focus(); q.select(); }
  });
  addEventListener("storage", e => {
    if (!e.key || e.key === HomeState.KEY || e.key.startsWith("study.") || e.key.startsWith("web_tool.vietnamese-lunar-calendar.")) render();
  });

  TodayStrip.init({ state, seen });
  FeatureResults.init({ cards, state, seen, getCat: () => cat, resetCat: () => selectCat("all") });
  // Storage changed under the page (import or undo of a backup).
  function refresh() {
    dispatchEvent(new Event("home-reload"));
    DataMasking.sync();
    UiSize.set(UiSize.get());
    let lang = null;
    try { lang = localStorage.getItem("web_tool.lang"); } catch { /* storage blocked */ }
    if ((lang === "vi" || lang === "en") && lang !== I18n.lang) I18n.set(lang);
    paintTheme(); paintMask(); paintView(); render();
  }

  BackupDialog.init({ cards, state, refresh });
  ContentPanel.init({ cards, seen, render });
  I18n.onChange(() => { labels(); render(); });
  I18n.init();
  paintTheme(); paintView(); labels(); render();
  return { state, seen, fold };
})();
