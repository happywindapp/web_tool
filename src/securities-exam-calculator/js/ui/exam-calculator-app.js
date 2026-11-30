// App shell: tabs, calculator pick / search, live solve, share link (#pako:), ?demo= / ?data= intake, VI/EN re-render.
const App = (() => {
  const state = { tab: "match", calc: {}, vals: {} };
  let lastRes = null, lastTitle = "";

  const say = (cls, vi, params) => { const s = $("status"); s.className = cls; s.textContent = T(vi, params); };
  const specFor = tab => Calc.get(state.calc[tab]) || Calc.inTab(tab)[0];
  const valsFor = spec => (state.vals[spec.id] ||= Calc.defaults(spec));

  function tabs() {
    const nav = $("tabs"); nav.innerHTML = "";
    for (const [id, label] of Calc.TABS) {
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
    const spec = specFor(state.tab), res = Calc.run(spec, valsFor(spec));
    CalcView.solution($("outBody"), res); lastRes = res; lastTitle = spec.title;
    say(res.errors.length ? "bad" : "good", res.errors.length ? "Kiểm tra lại số liệu." : "✔ Đã giải — {n} bước.", { n: res.steps.length });
  }

  function pick(spec) { state.tab = spec.tab; state.calc[spec.tab] = spec.id; $("find").value = ""; render(); }

  function render() {
    tabs();
    const q = $("find").value.trim(), box = $("inBody");
    if (q) {
      const hits = CalcView.search(q);
      box.innerHTML = `<div class="find-head"></div><div class="calc-list"></div>`;
      box.firstChild.textContent = T("{n} dạng bài khớp \"{q}\"", { n: hits.length, q });
      CalcView.chips(box.lastChild, hits, null, pick, true);
      return;
    }
    if (state.tab === "match") { BookView.render(box, solveNow); solveNow(); return; }
    const spec = specFor(state.tab);
    box.innerHTML = `<div class="calc-list"></div><div class="calc-form"></div>`;
    CalcView.chips(box.firstChild, Calc.inTab(state.tab), spec.id, pick);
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
    if (p.tab === "match" && p.book) { state.tab = "match"; return BookView.set(p.book); }
    const spec = Calc.get(p.calc);
    if (!spec) return false;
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
    if (hash || q.has("data") || q.has("demo")) history.replaceState(null, "", location.pathname);
    return ok;
  }

  function start() {
    I18n.init();
    ThemePicker.bind($("theme"), { get: (k, d) => Store.get("securities-exam-calculator." + k, d), set: (k, v) => Store.set("securities-exam-calculator." + k, v) });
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
    I18n.onChange(() => { Demos.fill($("demo")); render(); });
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
