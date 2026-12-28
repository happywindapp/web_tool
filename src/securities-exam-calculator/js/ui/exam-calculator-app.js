// App shell: subject filter, tabs, calculator pick / search / reverse finder, live solve, practice mode, Exam Drill, Goal Seek, What-If, compare, history, cheat sheet, share link (#pako:), VI/EN re-render.
const App = (() => {
  const state = { tab: "match", subject: "all", calc: {}, vals: {}, subGroup: {} };
  let lastRes = null, lastTitle = "", searchHits = [], searchIdx = -1;

  const say = (cls, vi, params) => { const s = $("status"); s.className = cls; s.textContent = T(vi, params); };
  const specFor = tab => { const s = Calc.get(state.calc[tab]); return s && Calc.inSubject(s, state.subject) ? s : Calc.inTab(tab, state.subject)[0]; };
  const subjKey = "securities-exam-calculator.subject";
  const valsFor = spec => (state.vals[spec.id] ||= Calc.defaults(spec));

  function syncStudyLink() {
    const btn = $("studyLink");
    if (!btn) return;
    if (state.subject !== "all") {
      const info = Calc.SUBJECTS.find(x => x[0] === state.subject);
      btn.title = T("Mở đề ôn thi môn {s}", { s: info ? T(info[1]) : state.subject });
      btn.textContent = T("📝 Đề {m}", { m: state.subject });
    } else {
      btn.title = T("Đề ôn thi chứng chỉ hành nghề chứng khoán");
      btn.textContent = T("📝 Đề ôn thi");
    }
  }

  function syncReviewBtn() {
    const btn = $("reviewBtn");
    if (!btn) return;
    const n = StudyTools.dueCount(state.subject);
    btn.textContent = n > 0 ? T("🔁 Ôn hôm nay ({n})", { n }) : T("🔁 Ôn hôm nay");
    btn.classList.toggle("has-due", n > 0);
  }

  function syncToolbarState() {
    const isMatch = state.tab === "match";
    const prac = $("practiceMode"), pin = $("pinCompare"), fBtn = $("finderBtn");
    if (prac) { prac.classList.toggle("on", StudyTools.practice.active); prac.disabled = false; }
    if (fBtn) fBtn.classList.toggle("on", AnalysisPanels.finderState.open);
    if (pin) {
      const curSpec = isMatch ? null : specFor(state.tab);
      const pinned = StudyTools.getPin();
      pin.disabled = isMatch;
      pin.classList.toggle("on", Boolean(pinned && curSpec && pinned.id === curSpec.id));
    }
    syncReviewBtn();
  }

  function subjects() {
    const sel = $("subject"), n = c => " (" + I18n.num(Calc.count(c)) + ")";
    sel.innerHTML = "";
    sel.add(new Option(T("Tất cả môn") + n("all"), "all"));
    for (const [code, label] of Calc.SUBJECTS) { const o = new Option(T(label) + n(code), code); o.disabled = !Calc.count(code); sel.add(o); }
    sel.value = state.subject;
    syncStudyLink();
  }
  function setSubject(code, persist = true) {
    state.subject = code === "all" || Calc.count(code) ? code : "all";
    $("subject").value = state.subject;
    syncStudyLink();
    if (persist) Store.set(subjKey, state.subject);
  }

  function tabs() {
    const nav = $("tabs"), shown = Calc.TABS.filter(([id]) => Calc.tabHas(id, state.subject));
    if (!shown.some(([id]) => id === state.tab)) state.tab = shown[0][0];
    nav.innerHTML = "";
    for (const [id, label] of shown) {
      const b = document.createElement("button"); b.textContent = T(label); b.classList.toggle("on", id === state.tab);
      b.onclick = () => { state.tab = id; $("find").value = ""; AnalysisPanels.finderState.open = false; StudyTools.resetPractice(true); render(); };
      nav.append(b);
    }
  }

  function solveNow(recordHist = false) {
    try { solveTab(recordHist); }
    catch (e) { console.error(e); $("outBody").textContent = ""; lastRes = null; say("bad", "Lỗi khi giải: {m}", { m: e.message }); }
  }

  function solveTab(recordHist) {
    syncToolbarState();
    if (state.tab === "match") { const r = BookView.solve(); lastRes = r; lastTitle = BookView.title(); return; }
    const spec = specFor(state.tab), vals = valsFor(spec), res = Calc.run(spec, vals);
    lastRes = res; lastTitle = spec.title;
    ProHandoff.render($("proHandoff"), spec, vals);
    if (recordHist && !res.errors.length) StudyTools.pushHistory(spec, vals, res);
    const out = $("outBody");
    if (StudyTools.renderPracticeGate(out, spec, res, vals, () => solveTab(false))) {
      say("good", "👁 Đang ẩn lời giải — tự tính rồi bấm Kiểm tra.");
      return;
    }
    CalcView.solution(out, res);
    StudyTools.renderCompare(out, spec, res, oldVals => {
      state.vals[spec.id] = JSON.parse(JSON.stringify(oldVals));
      render();
    }, () => { StudyTools.unpin(); solveTab(false); });
    const chart = SolChart.render(spec, vals, res);
    if (chart) out.append(chart);
    const casio = CasioTips.render(spec);
    if (casio) out.append(casio);
    if (!res.errors.length) {
      const gs = AnalysisPanels.renderGoalSeek(spec, vals, res, (k, x) => {
        state.vals[spec.id] = { ...vals, [k]: x };
        render();
        say("good", "✔ Đã áp dụng nghiệm tìm ngược vào đề bài.");
      });
      if (gs) out.append(gs);
      const sens = AnalysisPanels.renderSensitivity(spec, vals, res);
      if (sens) out.append(sens);
    }
    say(res.errors.length ? "bad" : "good", res.errors.length ? "Kiểm tra lại số liệu." : "✔ Đã giải — {n} bước.", { n: res.steps.length });
  }

  function pick(spec, customVals) {
    state.tab = spec.tab; state.calc[spec.tab] = spec.id;
    delete state.subGroup[spec.tab];
    if (customVals) state.vals[spec.id] = JSON.parse(JSON.stringify(customVals));
    $("find").value = ""; searchHits = []; searchIdx = -1;
    AnalysisPanels.finderState.open = false;
    StudyTools.resetPractice(true);
    render();
  }

  function renderSearch(q, box) {
    searchHits = CalcView.search(q, state.subject);
    if (searchIdx >= searchHits.length) searchIdx = searchHits.length - 1;
    if (searchIdx < 0 && searchHits.length) searchIdx = 0;
    box.innerHTML = `<div class="find-head"></div><div class="chip-host"></div>`;
    const subj = Calc.SUBJECTS.find(x => x[0] === state.subject);
    box.firstChild.textContent = subj ? T("{n} dạng bài khớp \"{q}\" trong môn {s}", { n: searchHits.length, q, s: T(subj[1]) }) : T("{n} dạng bài khớp \"{q}\"", { n: searchHits.length, q });
    CalcView.chips(box.lastChild, searchHits, null, pick, { withTab: true, focusIdx: searchIdx });
  }

  function render() {
    tabs();
    syncToolbarState();
    const q = $("find").value.trim(), box = $("inBody");
    if (AnalysisPanels.finderState.open) {
      AnalysisPanels.renderFinder(box, state.subject, spec => pick(spec), () => { AnalysisPanels.finderState.open = false; render(); });
      return;
    }
    if (q) { renderSearch(q, box); return; }
    searchHits = []; searchIdx = -1;
    if (state.tab === "match") { BookView.render(box, () => { BookSolve.resetReplay(); StudyTools.resetPractice(true); solveNow(false); }); solveNow(false); return; }
    const spec = specFor(state.tab);
    box.innerHTML = `<div class="chip-host"></div><div class="calc-form"></div>`;
    const tabSpecs = Calc.inTab(state.tab, state.subject);
    CalcView.chips(box.firstChild, tabSpecs, spec.id, pick, {
      tab: state.tab,
      favs: StudyTools.favSpecs(state.subject),
      subGroup: state.subGroup[state.tab],
      onSubGroup: gid => { state.subGroup[state.tab] = gid; render(); },
    });
    CalcView.form(box.lastChild, spec, valsFor(spec), Dom.debounce(() => { StudyTools.resetPractice(true); solveNow(true); }, 120), {
      subject: state.subject,
      onFavChange: () => render(),
    });
    solveNow(false);
  }

  function payload() {
    if (state.tab === "match") return { tab: "match", book: BookView.get() };
    const spec = specFor(state.tab);
    return { tab: state.tab, calc: spec.id, v: valsFor(spec) };
  }

  // Untrusted payload: only known tab / calc ids and field keys with plain values.
  function apply(p) {
    if (!p || typeof p !== "object") return false;
    if (p.tab === "match" && p.book) { if (!Calc.tabHas("match", state.subject)) setSubject("all"); state.tab = "match"; BookSolve.resetReplay(); return BookView.set(p.book); }
    const spec = Calc.get(p.calc);
    if (!spec) return false;
    if (!Calc.inSubject(spec, state.subject)) setSubject("all");
    const v = Calc.defaults(spec);
    for (const f of spec.fields) {
      const x = p.v && p.v[f.k];
      if (typeof x === "number" || typeof x === "string") v[f.k] = x;
      else if (Array.isArray(x) && x.every(n => typeof n === "number")) v[f.k] = x;
    }
    state.tab = spec.tab; state.calc[spec.tab] = spec.id; state.vals[spec.id] = v;
    delete state.subGroup[spec.tab];
    AnalysisPanels.finderState.open = false;
    StudyTools.resetPractice(true);
    return true;
  }

  async function share() {
    let url;
    try { url = location.href.split(/[?#]/)[0] + "#" + await ShareCodec.encode(payload()); }
    catch { say("bad", "Trình duyệt không hỗ trợ nén link (cần Chrome/Edge/Firefox/Safari mới)."); return; }
    if (!(await Dom.copy(url))) { prompt(T("Chép link này:"), url); return; }
    say("good", location.protocol === "file:" ? "✔ Đã chép link ({n} ký tự) — mở bằng file:// nên link chỉ dùng được trên máy này." : "✔ Đã chép link ({n} ký tự).", { n: I18n.num(url.length) });
  }

  async function readIncoming() {
    const q = new URLSearchParams(location.search), hash = location.hash.slice(1);
    let ok = null;
    try {
      if (hash) ok = apply(await ShareCodec.decode(decodeURIComponent(hash)));
      else if (q.has("data")) ok = apply(await ShareCodec.decode(q.get("data")));
      else if (q.has("demo")) ok = Demos.load(q.get("demo"), apply);
    } catch (e) { console.error(e); ok = false; }
    if (hash || ["data", "demo", "subject", "calc", "tab", "review"].some(k => q.has(k))) history.replaceState(null, "", location.pathname);
    return ok;
  }

  function bindShortcuts() {
    const find = $("find");
    document.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); AnalysisPanels.finderState.open = false; find.focus(); find.select(); }
      else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); AnalysisPanels.finderState.open = false; find.focus(); }
    });
    find.addEventListener("keydown", e => {
      if (!searchHits.length) { if (e.key === "Escape") { find.value = ""; find.blur(); render(); } return; }
      if (e.key === "ArrowDown") { e.preventDefault(); searchIdx = (searchIdx + 1) % searchHits.length; renderSearch(find.value.trim(), $("inBody")); }
      else if (e.key === "ArrowUp") { e.preventDefault(); searchIdx = (searchIdx - 1 + searchHits.length) % searchHits.length; renderSearch(find.value.trim(), $("inBody")); }
      else if (e.key === "Enter" && searchHits[searchIdx]) { e.preventDefault(); pick(searchHits[searchIdx]); }
      else if (e.key === "Escape") { find.value = ""; find.blur(); render(); }
    });
  }

  function openDrill(reviewOnly = false) {
    StudyTools.openDrillModal(state.subject, (s, v) => {
      if (!Calc.inSubject(s, state.subject)) setSubject("all", false);
      pick(s, v);
      say("good", "✔ Đã mở bài từ phiên luyện đề.");
    }, book => {
      if (!Calc.tabHas("match", state.subject)) setSubject("all", false);
      state.tab = "match";
      BookView.set(book);
      BookSolve.resetReplay();
      AnalysisPanels.finderState.open = false;
      StudyTools.resetPractice(true);
      render();
      say("good", "✔ Đã mở bài từ phiên luyện đề.");
    }, { reviewOnly });
  }

  function refreshChipBadges() {
    document.querySelectorAll(".calc-list button[data-spec-id]").forEach(b => {
      const s = Calc.get(b.dataset.specId);
      if (!s || !b.firstChild || b.firstChild.nodeType !== 3) return;
      const favMark = StudyTools.isFav(s.id) ? "★ " : "";
      const statusMark = StudyTools.isDue(s.id) ? "⏰ " : StudyTools.isMastered(s.id) ? "✓ " : "";
      b.firstChild.nodeValue = favMark + statusMark + T(s.title);
      const tip = StudyTools.reviewTooltip(s.id);
      if (tip) b.title = tip;
      else b.removeAttribute("title");
    });
  }

  let opened = null, wantReview = false;

  function start() {
    I18n.init();
    StudyTools.loadStorage();
    StudyTools.setOnChange(() => { syncReviewBtn(); refreshChipBadges(); });
    ThemePicker.bind($("theme"), { get: (k, d) => Store.get("securities-exam-calculator." + k, d), set: (k, v) => Store.set("securities-exam-calculator." + k, v) });
    const params = new URLSearchParams(location.search), want = Calc.get(params.get("calc"));
    wantReview = params.get("review") === "1";
    subjects(); setSubject(Calc.resolveSubject(params.get("subject")) || Store.get(subjKey, "all"), !wantReview);
    if (want) { if (!Calc.inSubject(want, state.subject)) setSubject("all", false); state.tab = want.tab; state.calc[want.tab] = want.id; }
    else if (Calc.TABS.some(([id]) => id === params.get("tab"))) state.tab = params.get("tab");

    $("subject").onchange = e => { setSubject(e.target.value); $("find").value = ""; state.subGroup = {}; render(); };
    $("share").onclick = share;
    $("studyLink").onclick = () => { location.href = state.subject !== "all" ? `../study/${state.subject}.html` : "../study.html"; };
    $("find").addEventListener("input", Dom.debounce(() => { AnalysisPanels.finderState.open = false; searchIdx = 0; render(); }, 150));
    $("finderBtn").onclick = () => { AnalysisPanels.finderState.open = !AnalysisPanels.finderState.open; if (AnalysisPanels.finderState.open) $("find").value = ""; render(); };
    $("solve").onclick = () => { StudyTools.practice.showAll = true; solveNow(true); };
    $("reset").onclick = () => {
      if (state.tab === "match") { BookView.set(null); BookSolve.resetReplay(); } else delete state.vals[specFor(state.tab).id];
      StudyTools.resetPractice(true); render(); say("good", "Đã trả về số liệu mặc định.");
    };
    $("randomVals").onclick = () => {
      if (state.tab === "match") {
        const cur = BookView.get();
        BookView.set(ExamHelper.generateOrderBook(cur.mode, cur.exch, Math.random, cur.rule));
        BookSolve.resetReplay();
        StudyTools.resetPractice(true);
        render();
        say("good", "🎲 Đã sinh sổ lệnh luyện tập mới đúng bước giá & biên độ.");
        return;
      }
      const spec = specFor(state.tab), gen = ExamHelper.generatePractice(spec, Math.random, valsFor(spec));
      state.vals[spec.id] = gen.vals;
      StudyTools.resetPractice(true);
      render();
      say("good", gen.varied ? "🎲 Đã sinh bộ số liệu luyện tập mới." : "Dạng bài này giữ số liệu chuẩn.");
    };
    $("practiceMode").onclick = () => {
      const on = StudyTools.togglePractice();
      solveNow(false);
      say("good", on ? "👁 Đã bật chế độ Tự giải — lời giải tạm ẩn." : "Đã tắt chế độ Tự giải.");
    };
    $("drillBtn").onclick = () => openDrill(false);
    $("reviewBtn").onclick = () => openDrill(true);
    $("cheatSheet").onclick = () => StudyTools.openCheatSheet(state.subject, s => pick(s));
    $("historyBtn").onclick = () => StudyTools.openHistoryModal((s, v) => {
      if (!Calc.inSubject(s, state.subject)) setSubject("all", false);
      pick(s, v);
      say("good", "✔ Đã mở lại bài từ lịch sử.");
    }, () => say("good", "Đã xoá lịch sử giải."));
    $("pinCompare").onclick = () => {
      if (state.tab === "match" || !lastRes) return;
      const spec = specFor(state.tab), curPin = StudyTools.getPin();
      if (curPin && curPin.id === spec.id) { StudyTools.unpin(); solveNow(false); say("good", "Đã bỏ ghim so sánh."); return; }
      if (StudyTools.pin(spec, valsFor(spec), lastRes)) { solveNow(false); say("good", "📌 Đã ghim kịch bản A — sửa số liệu để so sánh chênh lệch."); }
    };
    $("printSol").onclick = () => window.print();
    $("copySol").onclick = async () => { if (!lastRes) return; const ok = await Dom.copy(CalcView.asText(lastTitle, lastRes)); say(ok ? "good" : "bad", ok ? "Đã chép lời giải." : "Trình duyệt chặn clipboard — chưa chép được."); };
    Demos.fill($("demo"));
    $("demo").onchange = e => { const k = e.target.value; e.target.value = ""; if (k && Demos.load(k, apply)) { render(); PhoneLayout.showLast(); say("good", "✔ Đã nạp mẫu."); } };
    bindShortcuts();
    I18n.onChange(() => { Demos.fill($("demo")); subjects(); render(); });
    const intake = () => readIncoming().then(ok => {
      render();
      if (ok === false) say("bad", "Link / mẫu không hợp lệ — giữ nguyên bài đang làm.");
      else if (ok) { say("good", "✔ Đã nạp bài từ link."); PhoneLayout.showLast(); }
    });
    addEventListener("hashchange", intake);
    opened = intake();
  }

  // Runs once the later scripts (drill, formula sheet, English dictionary) are in; an English UI starts here.
  function ready() {
    if (!opened) start();
    else if (I18n.lang === "en") { I18n.set("vi"); I18n.set("en"); }
    for (const id of ["drillBtn", "reviewBtn", "cheatSheet"]) $(id).disabled = false;
    addEventListener("storage", e => {
      if (!e.key || e.key === ReviewSchedule.MASTERY_KEY || e.key === ReviewSchedule.FAVS_KEY || e.key === DrillSession.SESSIONS_KEY) {
        StudyTools.loadStorage();
        render();
      }
    });
    opened.then(() => { if (wantReview) openDrill(true); });
  }

  return { start, ready, say };
})();
