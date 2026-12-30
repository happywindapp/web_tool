// Cards: search, group filter, pins (first), then most recently opened.
const HomeApp = (() => {
  const main = document.querySelector("main"), q = document.getElementById("q"), theme = document.getElementById("theme");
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
    el.querySelector(".card-body").append(button("demo", "Try sample", () => { seen(id); location.href = href + "?demo=" + meta.demo; }));
    el.addEventListener("click", () => seen(id));
    return { el, id, cat: meta.cat, pin, i, text, vi, mark };
  });
  main.insertAdjacentHTML("beforeend", '<p class="empty" role="status" hidden>Không có công cụ phù hợp.</p>');
  const empty = main.querySelector(".empty");

  // The one list used both for painting and for Enter.
  function visible() {
    const s = state.read(), words = fold(q.value).split(/\s+/).filter(Boolean), rank = c => (s.pins.includes(c.id) ? 0 : 1);
    return cards.filter(c => (cat === "all" || (cat === "pin" ? !rank(c) : c.cat === cat)) && words.every(w => c.text.includes(w)))
      .sort((a, b) => rank(a) - rank(b) || (s.seen[b.id] || 0) - (s.seen[a.id] || 0) || a.i - b.i);
  }

  function render() {
    const { pins } = state.read(), show = visible();
    cards.forEach(c => { c.el.hidden = !show.includes(c); c.pin.setAttribute("aria-pressed", pins.includes(c.id)); });
    const order = show.map(c => c.id).join();
    if (order !== painted) { show.forEach(c => main.insertBefore(c.el, empty)); painted = order; }
    TodayStrip.render();
    empty.hidden = FeatureResults.render(state.read()) + show.length > 0;
  }

  function labels() {
    q.setAttribute("aria-label", T("Tìm công cụ, tính năng"));
    document.getElementById("give-open").setAttribute("aria-label", T("Dán / mở file…"));
    theme.setAttribute("aria-label", T("Đổi giao diện sáng/tối"));
    cards.forEach(c => c.pin.setAttribute("aria-label", T("Ghim / bỏ ghim") + ": " + c.el.querySelector("h2").textContent));
  }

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
  groups.forEach(b => { b.onclick = () => { cat = b.dataset.cat; groups.forEach(x => x.classList.toggle("on", x === b)); render(); }; });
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
  addEventListener("storage", e => { if (e.key === HomeState.KEY || e.key === null) render(); });

  TodayStrip.init({ state, seen });
  FeatureResults.init({ cards, seen });
  // Storage changed under the page (import or undo of a backup).
  function refresh() {
    dispatchEvent(new Event("home-reload"));
    DataMasking.sync();
    let lang = null;
    try { lang = localStorage.getItem("web_tool.lang"); } catch { /* storage blocked */ }
    if ((lang === "vi" || lang === "en") && lang !== I18n.lang) I18n.set(lang);
    paintTheme(); paintView(); render();
  }

  BackupDialog.init({ cards, refresh });
  ContentPanel.init({ cards, seen, render });
  I18n.onChange(() => { labels(); render(); });
  I18n.init();
  paintTheme(); paintView(); labels(); render();
  return { state, seen, fold };
})();
