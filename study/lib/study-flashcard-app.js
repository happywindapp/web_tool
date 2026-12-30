// Giao diện trang Flashcard (Active Recall): tải dữ liệu lười, lật thẻ, lịch lặp 3 mức, phím tắt và xuất Anki .tsv.
const StudyFlashcardApp = (() => {
  const C = StudyFlashcardCore;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const loaded = {};
  let curCode = "CBTTCK", curSource = "all", curTopic = "", dueOnly = true;
  let allCards = [], deck = [], idx = 0, flipped = false, state = {}, countedSession = false;
  let stats = { rated: 0, forgot: 0, fuzzy: 0, known: 0 }, touchX = 0;

  function loadScript(src, ready) {
    if (ready()) return Promise.resolve(true);
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise(resolve => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve(ready());
      s.onerror = () => resolve(false);
      document.head.append(s);
    });
    return loaded[src];
  }

  async function ensureData(code, needBank) {
    const dReady = () => Boolean(window.STUDY_DATA?.[code]?.diagram);
    const bReady = () => Array.isArray(window.STUDY_DATA?.[code]?.bank);
    await loadScript(`data/${code}-diagram.js`, dReady);
    if (needBank) await loadScript(`data/${code}-bank.js`, bReady);
    return window.STUDY_DATA?.[code] || {};
  }

  function syncUrl() {
    const q = new URLSearchParams();
    q.set("exam", curCode);
    if (curSource !== "all") q.set("source", curSource);
    if (curTopic) q.set("topic", curTopic);
    try { history.replaceState(null, "", "?" + q.toString()); } catch { /* file:// */ }
  }

  function updateHeaderLinks() {
    $("back-exam").href = `${curCode}.html`;
    $("back-exam").textContent = `← Đề ${curCode}`;
    $("back-fc").href = `${curCode}-flowchart.html`;
  }

  function fillTopics() {
    const set = new Map();
    for (const c of allCards) {
      if (curSource !== "all" && c.source !== curSource) continue;
      if (c.topic) set.set(c.topic, (set.get(c.topic) || 0) + 1);
    }
    const sel = $("f-topic"), prev = curTopic;
    sel.replaceChildren(new Option(`Tất cả chủ đề (${[...set.values()].reduce((a, b) => a + b, 0)})`, ""));
    for (const [t, n] of set) sel.append(new Option(`${t} (${n})`, t));
    curTopic = set.has(prev) ? prev : "";
    sel.value = curTopic;
  }

  function rebuildDeck(doShuffle = false) {
    state = C.readState();
    let list = C.filterCards(allCards, { source: curSource, topic: curTopic, dueOnly, state });
    if (doShuffle) list = C.shuffle(list);
    deck = list; idx = 0; flipped = false; countedSession = false;
    stats = { rated: 0, forgot: 0, fuzzy: 0, known: 0 };
    syncUrl(); render();
  }

  function renderCard(keepFocus = false) {
    const stage = $("fc-stage"), card = deck[idx];
    const hadFocus = keepFocus || stage.contains(document.activeElement);
    const meta = $("fc-meta"), prog = $("fc-prog");
    if (!deck.length) {
      meta.textContent = "0 thẻ khớp bộ lọc"; prog.style.width = "0%";
      const box = el("div", "card fc-empty");
      box.append(el("h2", "", dueOnly ? "🎉 Bạn đã ôn hết thẻ đến hạn!" : "Không có thẻ nào khớp bộ lọc."));
      box.append(el("p", "muted", dueOnly ? "Bỏ chọn «Chỉ thẻ đến hạn / chưa thuộc» để ôn lại toàn bộ hoặc đổi nguồn khác." : "Hãy thử chọn nguồn khác (Con số cần nhớ, Cornell, Thuật ngữ)."));
      if (dueOnly) {
        const b = el("button", "main", "Xem tất cả thẻ"); b.type = "button";
        b.onclick = () => { dueOnly = false; $("f-due").checked = false; rebuildDeck(false); };
        box.append(b);
      }
      stage.replaceChildren(box); return;
    }
    if (idx >= deck.length) {
      meta.textContent = `Hoàn thành ${stats.rated} lượt đánh giá`; prog.style.width = "100%";
      const box = el("div", "card fc-done");
      box.append(el("h2", "", "🎉 Hoàn thành phiên Flashcard!"));
      box.append(el("p", "", `Đã ôn ${stats.rated} thẻ · Thuộc: ${stats.known} · Nhớ mờ: ${stats.fuzzy} · Quên: ${stats.forgot}.`));
      const row = el("div", "actions");
      const again = el("button", "main", "Ôn lại bộ thẻ này"), shuf = el("button", "", "🔀 Xáo trộn & ôn mới");
      again.type = shuf.type = "button";
      again.onclick = () => rebuildDeck(false);
      shuf.onclick = () => rebuildDeck(true);
      row.append(again, shuf); box.append(row); stage.replaceChildren(box);
      if (hadFocus) again.focus({ preventScroll: true });
      return;
    }
    const pct = Math.round((idx / deck.length) * 100);
    meta.textContent = `Thẻ ${idx + 1} / ${deck.length} · Thuộc ${stats.known} · Nhớ mờ ${stats.fuzzy} · Quên ${stats.forgot}`;
    prog.style.width = `${pct}%`;

    const wrap = el("div", "fc-wrap");
    const face = el("div", "card fc-card" + (flipped ? " is-flipped" : ""));
    face.tabIndex = 0; face.setAttribute("role", "button");
    face.setAttribute("aria-label", flipped ? "Mặt sau đáp án — bấm để lật lại" : "Mặt trước câu hỏi — bấm hoặc nhấn Space để xem đáp án");
    const head = el("div", "fc-head");
    head.append(el("span", "chip", card.sourceLabel));
    if (card.topic) head.append(el("span", "chip soft", card.topic));
    if (card.badge && card.badge !== card.sourceLabel) head.append(el("span", "chip soft", card.badge));
    const st = state[card.id];
    const lvlTxt = !st ? "Thẻ mới" : st.lvl === 2 ? "Đã thuộc" : st.lvl === 1 ? "Nhớ mờ" : "Cần ôn lại";
    head.append(el("span", "fc-lvl", lvlTxt));

    const body = el("div", "fc-body");
    body.append(el("div", "fc-side-lbl", flipped ? "ĐÁP ÁN / KIẾN THỨC" : "GỢI NHỚ (Bấm hoặc Space để lật)"));
    body.append(el("div", "fc-text", flipped ? card.back : card.front));
    if (flipped && card.extra) body.append(el("div", "fc-extra", card.extra));
    if (flipped && card.linkHref) {
      const a = el("a", "fc-link", card.linkLabel || "Xem câu gốc →");
      a.href = card.linkHref; a.onclick = e => e.stopPropagation();
      body.append(a);
    }
    face.append(head, body);
    face.onclick = () => { flipped = !flipped; renderCard(true); };
    face.onkeydown = e => {
      if (e.key === "Enter") { e.preventDefault(); flipped = !flipped; renderCard(true); }
    };
    face.addEventListener("touchstart", e => { touchX = e.changedTouches[0]?.clientX || 0; }, { passive: true });
    face.addEventListener("touchend", e => {
      const dx = (e.changedTouches[0]?.clientX || 0) - touchX;
      if (Math.abs(dx) > 60) { idx = Math.max(0, Math.min(deck.length - 1, idx + (dx < 0 ? 1 : -1))); flipped = false; renderCard(); }
    }, { passive: true });

    const ctrl = el("div", "fc-controls");
    if (!flipped) {
      const btnFlip = el("button", "main lg", "🔄 Lật xem đáp án (Space)");
      btnFlip.type = "button"; btnFlip.onclick = () => { flipped = true; renderCard(true); };
      ctrl.append(btnFlip);
    } else {
      const mkRate = (lvl, cls, label, sub) => {
        const b = el("button", `fc-rate ${cls}`); b.type = "button";
        b.append(el("b", "", label), el("span", "", sub));
        b.onclick = () => rateCurrent(lvl);
        return b;
      };
      ctrl.append(
        mkRate(1, "bad", "1 · Quên", "Lặp lại cuối phiên"),
        mkRate(2, "warn", "2 · Nhớ mờ", "Ôn lại ngày mai"),
        mkRate(3, "ok", "3 · Thuộc", st?.lvl === 2 ? "Hẹn +10 ngày" : "Hẹn +4 ngày")
      );
    }
    const nav = el("div", "fc-nav");
    const prev = el("button", "sm", "← Thẻ trước"), next = el("button", "sm", "Bỏ qua / Sau →");
    prev.type = next.type = "button"; prev.disabled = idx === 0;
    prev.onclick = () => { if (idx > 0) { idx--; flipped = false; renderCard(true); } };
    next.onclick = () => { idx = Math.min(deck.length, idx + 1); flipped = false; renderCard(true); };
    nav.append(prev, next);
    wrap.append(face, ctrl, nav);
    stage.replaceChildren(wrap);
    if (hadFocus) face.focus({ preventScroll: true });
  }

  function rateCurrent(lvl) {
    const card = deck[idx];
    if (!card) return;
    state = C.rate(state, card.id, lvl);
    C.writeState(state);
    stats.rated++;
    if (typeof StudyActivity !== "undefined" && stats.rated <= 50) {
      StudyActivity.record({ ts: Date.now(), attempts: countedSession ? 0 : 1, answered: 1 });
      countedSession = true;
    }
    if (lvl === 1) { stats.forgot++; deck.push(card); }
    else if (lvl === 2) stats.fuzzy++;
    else stats.known++;
    idx++; flipped = false; renderCard(true);
  }

  function render() {
    $("f-anki").disabled = !deck.length;
    renderCard();
  }

  function exportAnki() {
    const list = C.filterCards(allCards, { source: curSource, topic: curTopic, dueOnly: false, state });
    if (!list.length) return;
    const blob = new Blob([C.toAnkiTsv(list)], { type: "text/tab-separated-values;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `web-tool-flashcards-${curCode}-${curSource}.tsv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const hint = $("anki-hint");
    hint.textContent = `Đã xuất ${list.length} thẻ (.tsv UTF-8). Trong Anki: File → Import → chọn file, phân tách Tab và bật "Allow HTML in fields".`;
    hint.hidden = false;
  }

  async function loadExam(code) {
    curCode = C.EXAMS.some(e => e.code === code) ? code : C.EXAMS[0].code;
    $("f-exam").value = curCode;
    updateHeaderLinks();
    $("fc-stage").replaceChildren(el("div", "card muted", `Đang nạp dữ liệu môn ${curCode}…`));
    const needBank = curSource === "bookmarks" || curSource === "all";
    const data = await ensureData(curCode, needBank);
    const bookmarks = typeof StudyBookmarks !== "undefined" ? StudyBookmarks.readAll() : {};
    allCards = C.buildCards({ code: curCode, diagram: data.diagram, bank: data.bank, bookmarks });
    fillTopics();
    rebuildDeck(false);
  }

  function start() {
    if (typeof StudyTheme !== "undefined") StudyTheme.init("btn-theme");
    const q = new URLSearchParams(location.search);
    curCode = q.get("exam") || "CBTTCK";
    curSource = C.SOURCES.some(s => s.id === q.get("source")) ? q.get("source") : "all";
    curTopic = q.get("topic") || "";
    $("f-exam").replaceChildren(...C.EXAMS.map(e => new Option(`${e.code} — ${e.title}`, e.code)));
    $("f-source").replaceChildren(...C.SOURCES.map(s => new Option(s.label, s.id)));
    $("f-source").value = curSource;
    $("f-due").checked = dueOnly;

    $("f-exam").onchange = e => { curTopic = ""; loadExam(e.target.value); };
    $("f-source").onchange = e => { curSource = e.target.value; curTopic = ""; loadExam(curCode); };
    $("f-topic").onchange = e => { curTopic = e.target.value; rebuildDeck(false); };
    $("f-due").onchange = e => { dueOnly = e.target.checked; rebuildDeck(false); };
    $("f-shuffle").onclick = () => rebuildDeck(true);
    $("f-anki").onclick = exportAnki;

    document.addEventListener("keydown", e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(active?.tagName || "")) return;
      if (!deck.length || idx >= deck.length) return;
      if (e.code === "Space") {
        if (active?.closest?.("button, a")) return;
        e.preventDefault(); flipped = !flipped; renderCard(true);
      }
      else if (flipped && (e.key === "1" || e.key === "2" || e.key === "3")) { e.preventDefault(); rateCurrent(Number(e.key)); }
      else if (e.key === "ArrowLeft" && idx > 0) { e.preventDefault(); idx--; flipped = false; renderCard(true); }
      else if (e.key === "ArrowRight") { e.preventDefault(); idx = Math.min(deck.length, idx + 1); flipped = false; renderCard(true); }
    });
    loadExam(curCode);
  }

  return { start };
})();