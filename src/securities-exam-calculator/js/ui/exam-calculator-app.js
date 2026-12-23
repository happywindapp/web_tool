// App shell: subject filter, tabs, calculator pick / search, live solve, share link (#pako:), ?demo= / ?data= / ?calc= / ?tab= intake, VI/EN re-render.
const App = (() => {
  const state = { tab: "match", subject: "all", calc: {}, vals: {} };
  let lastRes = null, lastTitle = "";

  const say = (cls, vi, params) => { const s = $("status"); s.className = cls; s.textContent = T(vi, params); };
  const specFor = tab => { const s = Calc.get(state.calc[tab]); return s && Calc.inSubject(s, state.subject) ? s : Calc.inTab(tab, state.subject)[0]; };
  const subjKey = "securities-exam-calculator.subject";
  const valsFor = spec => (state.vals[spec.id] ||= Calc.defaults(spec));

  function subjects() {
    const sel = $("subject"), n = c => " (" + I18n.num(Calc.count(c)) + ")";
    sel.innerHTML = "";
    sel.add(new Option(T("Tất cả môn") + n("all"), "all"));
    for (const [code, label] of Calc.SUBJECTS) { const o = new Option(T(label) + n(code), code); o.disabled = !Calc.count(code); sel.add(o); }
    sel.value = state.subject;
  }
  function setSubject(code, persist = true) {
    state.subject = code === "all" || Calc.count(code) ? code : "all";
    $("subject").value = state.subject;
    if (persist) Store.set(subjKey, state.subject);
  }

  function tabs() {
    const nav = $("tabs"), shown = Calc.TABS.filter(([id]) => Calc.tabHas(id, state.subject));
    if (!shown.some(([id]) => id === state.tab)) state.tab = shown[0][0];
    nav.innerHTML = "";
    for (const [id, label] of shown) {
      const b = document.createElement("button"); b.textContent = T(label); b.classList.toggle("on", id === state.tab);
      b.onclick = () => { state.tab = id; $("find").value = ""; render(); };
      nav.append(b);
    }
  }

  function solveNow() {
    try { solveTab(); }
    catch (e) { console.error(e); $("outBody").textContent = ""; lastRes = null; say("bad", "Lỗi khi giải: {m}", { m: e.message }); }
  }
  function solveTab() {
    if (state.tab === "match") { const r = BookView.solve(); lastRes = r; lastTitle = BookView.title(); return; }
    const spec = specFor(state.tab), vals = valsFor(spec), res = Calc.run(spec, vals);
    CalcView.solution($("outBody"), res); lastRes = res; lastTitle = spec.title;
    ProHandoff.render($("proHandoff"), spec, vals);
    say(res.errors.length ? "bad" : "good", res.errors.length ? "Kiểm tra lại số liệu." : "✔ Đã giải — {n} bước.", { n: res.steps.length });
  }

  function pick(spec) { state.tab = spec.tab; state.calc[spec.tab] = spec.id; $("find").value = ""; render(); }

  function render() {
    tabs();
    const q = $("find").value.trim(), box = $("inBody");
    if (q) {
      const hits = CalcView.search(q, state.subject);
      box.innerHTML = `<div class="find-head"></div><div class="calc-list"></div>`;
      const subj = Calc.SUBJECTS.find(x => x[0] === state.subject);
      box.firstChild.textContent = subj ? T("{n} dạng bài khớp \"{q}\" trong môn {s}", { n: hits.length, q, s: T(subj[1]) }) : T("{n} dạng bài khớp \"{q}\"", { n: hits.length, q });
      CalcView.chips(box.lastChild, hits, null, pick, true);
      return;
    }
    if (state.tab === "match") { BookView.render(box, solveNow); solveNow(); return; }
    const spec = specFor(state.tab);
    box.innerHTML = `<div class="calc-list"></div><div class="calc-form"></div>`;
    CalcView.chips(box.firstChild, Calc.inTab(state.tab, state.subject), spec.id, pick);
    CalcView.form(box.lastChild, spec, valsFor(spec), Dom.debounce(solveNow, 120));
    solveNow();
  }

  function payload() {
    if (state.tab === "match") return { tab: "match", book: BookView.get() };
    const spec = specFor(state.tab);
    return { tab: state.tab, calc: spec.id, v: valsFor(spec) };
  }

  // Untrusted payload: only known tab / calc ids and field keys with plain values.
  function apply(p) {
    if (!p || typeof p !== "object") return false;
    if (p.tab === "match" && p.book) { if (!Calc.tabHas("match", state.subject)) setSubject("all"); state.tab = "match"; return BookView.set(p.book); }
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
    if (hash || ["data", "demo", "subject", "calc", "tab"].some(k => q.has(k))) history.replaceState(null, "", location.pathname);
    return ok;
  }

  function start() {
    I18n.init();
    ThemePicker.bind($("theme"), { get: (k, d) => Store.get("securities-exam-calculator." + k, d), set: (k, v) => Store.set("securities-exam-calculator." + k, v) });
    const params = new URLSearchParams(location.search), want = Calc.get(params.get("calc"));
    subjects(); setSubject(Calc.resolveSubject(params.get("subject")) || Store.get(subjKey, "all"));
    if (want) { if (!Calc.inSubject(want, state.subject)) setSubject("all", false); state.tab = want.tab; state.calc[want.tab] = want.id; }
    else if (Calc.TABS.some(([id]) => id === params.get("tab"))) state.tab = params.get("tab");
    $("subject").onchange = e => { setSubject(e.target.value); $("find").value = ""; render(); };
    $("share").onclick = share;
    $("studyLink").onclick = () => { location.href = "../study.html"; };
    $("find").addEventListener("input", Dom.debounce(render, 150));
    $("solve").onclick = () => { solveNow(); };
    $("reset").onclick = () => {
      if (state.tab === "match") BookView.set(null); else delete state.vals[specFor(state.tab).id];
      render(); say("good", "Đã trả về số liệu mặc định.");
    };
    $("copySol").onclick = async () => { if (!lastRes) return; const ok = await Dom.copy(CalcView.asText(lastTitle, lastRes)); say(ok ? "good" : "bad", ok ? "Đã chép lời giải." : "Trình duyệt chặn clipboard — chưa chép được."); };
    Demos.fill($("demo"));
    $("demo").onchange = e => { const k = e.target.value; e.target.value = ""; if (k && Demos.load(k, apply)) { render(); PhoneLayout.showLast(); say("good", "✔ Đã nạp mẫu."); } };
    I18n.onChange(() => { Demos.fill($("demo")); subjects(); render(); });
    // Render first, then report — solving would otherwise overwrite the link status.
    const intake = () => readIncoming().then(ok => {
      render();
      if (ok === false) say("bad", "Link / mẫu không hợp lệ — giữ nguyên bài đang làm.");
      else if (ok) { say("good", "✔ Đã nạp bài từ link."); PhoneLayout.showLast(); }
    });
    addEventListener("hashchange", intake);
    intake();
  }

  return { start, say };
})();
