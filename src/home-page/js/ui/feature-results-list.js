// Result list under the search box (combobox + listbox): ↑ ↓ choose, Enter opens, Ctrl+Enter opens a new tab; also shows pinned & recent shortcuts when the box is focused empty.
const FeatureResults = (() => {
  const box = document.getElementById("results"), q = document.getElementById("q");
  const PLAIN_HINT = "Trong One Editor: bấm 📖 “Tôi muốn…” rồi tìm việc này", TRANSLATE_HINT = "Trong One Editor: bôi đen chữ rồi bấm 🌐";
  const STUDY_CARD = { id: "study", vi: "Ôn thi chứng chỉ", mark: "🎓" };
  let entries = null, byKey = null, shown = [], at = -1, emptyMode = false, openEmpty = false, deps = null, qWasFocused = false;
  const keepQ = btn => {
    btn.addEventListener("pointerdown", () => { qWasFocused = document.activeElement === q; });
    btn.addEventListener("mousedown", ev => { if (document.activeElement === q) ev.preventDefault(); });
  };
  const restoreQ = () => {
    if (document.activeElement !== q && (!matchMedia("(pointer: coarse)").matches || qWasFocused)) q.focus({ preventScroll: true });
    qWasFocused = false;
  };

  // One Editor operations start from its share link format, on an empty temporary tab.
  const runHash = op => "#base64:" + btoa(JSON.stringify({ v: 1, views: [[{ n: "", t: "" }], []], run: op }));
  const url = (e, go = e.go) => e.tool === "study" ? go : `tools/${e.tool}.html` + (go.startsWith("run:") ? runHash(go.slice(4)) : go);

  function ensureIndex() {
    if (entries) return entries;
    const tools = Object.fromEntries(deps.cards.map(c => [c.id, { vi: c.vi, en: HOME_EN[c.vi] || c.vi, words: TOOL_CARDS[c.id].kw, net: TOOL_CARDS[c.id].net }]));
    tools.study = { vi: STUDY_CARD.vi, en: HOME_EN[STUDY_CARD.vi] || STUDY_CARD.vi, words: "", net: "off", virtual: true };
    entries = FeatureSearch.build([FEATURES_OTHER, FEATURES_GENERATED], tools);
    byKey = new Map(entries.filter(e => !e.isTool).map(e => [FeatureSearch.opKey(e), e]));
    return entries;
  }

  const cardOf = tool => tool === "study" ? STUDY_CARD : deps.cards.find(c => c.id === tool);
  const span = (cls, text) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
  const label = e => (I18n.lang === "en" ? e.en : e.vi);

  function recordOp(e) {
    if (e.tool !== "study") deps.seen(e.tool);
    if (e.isTool || !deps.state) return;
    ensureIndex();
    const k = FeatureSearch.opKey(e), now = Date.now();
    deps.state.update(s => {
      const rest = (s.recentOps || []).filter(([x]) => x !== k && byKey.has(x));
      s.recentOps = [[k, now], ...rest].slice(0, HomeState.MAX_RECENT_OPS);
    });
  }

  function togglePinOp(e) {
    if (e.isTool || !deps.state) return;
    ensureIndex();
    const k = FeatureSearch.opKey(e);
    deps.state.update(s => {
      const list = (s.pinOps || []).filter(x => byKey.has(x));
      s.pinOps = list.includes(k) ? list.filter(x => x !== k) : [...list, k].slice(-HomeState.MAX_PIN_OPS);
    });
    render(deps.state.read());
    restoreQ();
  }

  function row(e, i, pinSet) {
    const wrap = document.createElement("div"), a = document.createElement("a"), text = span("res-text", ""), card = cardOf(e.tool);
    wrap.className = "res-row"; wrap.setAttribute("role", "presentation");
    a.className = "res"; a.id = "res" + i; a.href = url(e); a.dataset.tool = e.tool; a.tabIndex = -1; a.setAttribute("role", "option");
    const hint = e.tool === "one-editor" && !e.go && !e.isTool ? " · " + T(e.net ? TRANSLATE_HINT : PLAIN_HINT) : "";
    text.append(span("res-name", label(e)), span("res-tool", e.isTool ? T("Mở công cụ") : T(card.vi) + hint));
    a.append(span("mark", card.mark), text);
    if (e.net) a.append(span("net on", T("Cần mạng")));
    a.onclick = () => recordOp(e);
    a.onmousemove = () => { if (at !== i) mark(i); };
    wrap.append(a);
    if (e.demo && e.go !== "?demo=" + e.demo) {
      const d = Object.assign(document.createElement("a"), { className: "res-demo", href: url(e, sampleLink(e)), textContent: T("Mẫu") });
      d.setAttribute("aria-label", T("Mở với dữ liệu mẫu") + ": " + label(e));
      d.onclick = () => recordOp(e);
      wrap.append(d);
    }
    if (!e.isTool && deps.state) {
      const pinned = pinSet.has(FeatureSearch.opKey(e));
      const p = Object.assign(document.createElement("button"), { type: "button", className: "res-pin", textContent: pinned ? "★" : "☆", title: T("Ghim / bỏ ghim tác vụ") });
      p.setAttribute("aria-pressed", String(pinned));
      p.setAttribute("aria-label", T("Ghim / bỏ ghim tác vụ") + ": " + label(e));
      keepQ(p);
      p.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); togglePinOp(e); };
      wrap.append(p);
    }
    return wrap;
  }
  const sampleLink = e => { const tab = /[?&]tab=[^&]+/.exec(e.go); return tab ? "?" + tab[0].slice(1) + "&demo=" + e.demo : "?demo=" + e.demo; };

  function mark(i) {
    at = i;
    box.querySelectorAll(".res").forEach((a, k) => a.setAttribute("aria-selected", k === i));
    if (i >= 0 && i < shown.length) q.setAttribute("aria-activedescendant", "res" + i); else q.removeAttribute("aria-activedescendant");
  }

  function shortcuts(prefer) {
    ensureIndex();
    const out = [], used = new Set();
    for (const k of prefer.pinOps || []) { const e = byKey.get(k); if (e && !used.has(k)) { used.add(k); out.push(e); } }
    for (const [k] of prefer.recentOps || []) { const e = byKey.get(k); if (e && !used.has(k)) { used.add(k); out.push(e); } }
    return out.slice(0, 8);
  }

  // → number of search results shown (0 in empty shortcut mode so empty-filter card messages stay accurate)
  function render(prefer) {
    const text = q.value.trim(), closed = box.hidden;
    const pinSet = new Set(prefer.pinOps || []);
    box.setAttribute("aria-label", T("Kết quả tìm"));
    if (text) {
      emptyMode = false;
      shown = FeatureSearch.search(ensureIndex(), text, prefer);
    } else if (openEmpty) {
      emptyMode = true;
      shown = shortcuts(prefer);
    } else {
      emptyMode = false;
      shown = [];
    }
    const items = shown.map((e, i) => row(e, i, pinSet));
    if (shown.length && emptyMode) {
      const head = document.createElement("div");
      head.className = "res-head"; head.setAttribute("role", "presentation");
      head.append(span("res-scope-note", T("Tác vụ đã ghim & vừa dùng")));
      if ((prefer.recentOps || []).length) {
        const clr = Object.assign(document.createElement("button"), { type: "button", className: "res-scope-btn", textContent: T("Xoá gần đây") });
        keepQ(clr);
        clr.onclick = ev => { ev.stopPropagation(); deps.state.update(s => { delete s.recentOps; }); render(deps.state.read()); restoreQ(); };
        head.append(clr);
      }
      items.unshift(head);
    } else if (shown.length && deps.getCat?.() && deps.getCat() !== "all") {
      const head = document.createElement("div"), btn = document.createElement("button");
      head.className = "res-head"; head.setAttribute("role", "presentation");
      btn.type = "button"; btn.className = "res-scope-btn"; btn.textContent = T("Hiện tất cả thẻ");
      btn.onclick = () => deps.resetCat?.();
      head.append(span("res-scope-note", T("Kết quả trên tất cả công cụ")), btn);
      items.unshift(head);
    }
    box.replaceChildren(...items);
    box.hidden = !shown.length;
    q.setAttribute("aria-expanded", shown.length > 0);
    // The on-screen keyboard covers the lower half: bring the search box to the top.
    if (closed && shown.length && !emptyMode && matchMedia("(pointer: coarse)").matches) q.scrollIntoView({ block: "start" });
    mark(emptyMode ? -1 : shown.length ? 0 : -1);
    return emptyMode ? 0 : shown.length;
  }

  function closeShortcuts() {
    if (!openEmpty) return;
    openEmpty = false;
    if (!q.value.trim()) render(deps.state ? deps.state.read() : { pins: [], seen: {} });
  }

  function onKey(e) {
    if (!shown.length) return false;
    if (e.key === "Escape") {
      if (emptyMode) { closeShortcuts(); e.preventDefault(); return true; }
      openEmpty = false;
      return false;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const next = at < 0 ? (e.key === "ArrowDown" ? 0 : shown.length - 1) : (at + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length;
      mark(next);
      box.querySelector("#res" + next)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      if (at < 0) return false;
      const target = shown[at];
      recordOp(target);
      if (e.ctrlKey || e.metaKey) open(url(target), "_blank", "noopener"); else location.href = url(target);
    } else return false;
    e.preventDefault();
    return true;
  }

  // Built when the page is idle, so the first key does not wait for it.
  function init(d) {
    deps = d;
    q.addEventListener("focus", () => { if (!q.value.trim()) { openEmpty = true; render(deps.state ? deps.state.read() : { pins: [], seen: {} }); } });
    document.addEventListener("click", e => { if (openEmpty && e.target !== q && !box.contains(e.target)) closeShortcuts(); });
    const early = () => { ensureIndex(); };
    if (window.requestIdleCallback) requestIdleCallback(early, { timeout: 3000 }); else setTimeout(early, 1500);
  }

  return { init, render, onKey, url };
})();
