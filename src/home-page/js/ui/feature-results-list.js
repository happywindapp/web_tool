// Result list under the search box (combobox + listbox): ↑ ↓ choose, Enter opens, Ctrl+Enter opens a new tab.
const FeatureResults = (() => {
  const box = document.getElementById("results"), q = document.getElementById("q");
  const PLAIN_HINT = "Trong One Editor: bấm 📖 “Tôi muốn…” rồi tìm việc này", TRANSLATE_HINT = "Trong One Editor: bôi đen chữ rồi bấm 🌐";
  let entries = null, shown = [], at = 0, deps = null;

  // One Editor operations start from its share link format, on an empty temporary tab.
  const runHash = op => "#base64:" + btoa(JSON.stringify({ v: 1, views: [[{ n: "", t: "" }], []], run: op }));
  const url = (e, go = e.go) => `tools/${e.tool}.html` + (go.startsWith("run:") ? runHash(go.slice(4)) : go);

  function index() {
    const tools = Object.fromEntries(deps.cards.map(c => [c.id, { vi: c.vi, en: HOME_EN[c.vi] || c.vi, words: TOOL_CARDS[c.id].kw, net: TOOL_CARDS[c.id].net }]));
    return FeatureSearch.build([FEATURES_OTHER, FEATURES_GENERATED], tools);
  }

  const span = (cls, text) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
  const label = e => (I18n.lang === "en" ? e.en : e.vi);

  function row(e, i) {
    const wrap = document.createElement("div"), a = document.createElement("a"), text = span("res-text", ""), card = deps.cards.find(c => c.id === e.tool);
    wrap.className = "res-row"; wrap.setAttribute("role", "presentation");
    a.className = "res"; a.id = "res" + i; a.href = url(e); a.dataset.tool = e.tool; a.tabIndex = -1; a.setAttribute("role", "option");
    const hint = e.tool === "one-editor" && !e.go && !e.isTool ? " · " + T(e.net ? TRANSLATE_HINT : PLAIN_HINT) : "";
    text.append(span("res-name", label(e)), span("res-tool", e.isTool ? T("Mở công cụ") : T(card.vi) + hint));
    a.append(span("mark", card.mark), text);
    if (e.net) a.append(span("net on", T("Cần mạng")));
    a.onclick = () => deps.seen(e.tool);
    a.onmousemove = () => { if (at !== i) mark(i); };
    wrap.append(a);
    if (e.demo && e.go !== "?demo=" + e.demo) {
      const d = Object.assign(document.createElement("a"), { className: "res-demo", href: url(e, sampleLink(e)), textContent: T("Mẫu") });
      d.setAttribute("aria-label", T("Mở với dữ liệu mẫu") + ": " + label(e));
      d.onclick = () => deps.seen(e.tool);
      wrap.append(d);
    }
    return wrap;
  }
  const sampleLink = e => { const tab = /[?&]tab=[^&]+/.exec(e.go); return tab ? "?" + tab[0].slice(1) + "&demo=" + e.demo : "?demo=" + e.demo; };

  function mark(i) {
    at = i;
    box.querySelectorAll(".res").forEach((a, k) => a.setAttribute("aria-selected", k === i));
    if (shown.length) q.setAttribute("aria-activedescendant", "res" + i); else q.removeAttribute("aria-activedescendant");
  }

  // → number of results shown
  function render(prefer) {
    const text = q.value.trim(), closed = box.hidden;
    box.setAttribute("aria-label", T("Kết quả tìm"));
    shown = text ? FeatureSearch.search(entries ??= index(), text, prefer) : [];
    box.replaceChildren(...shown.map(row));
    box.hidden = !shown.length;
    q.setAttribute("aria-expanded", shown.length > 0);
    // The on-screen keyboard covers the lower half: bring the search box to the top.
    if (closed && shown.length && matchMedia("(pointer: coarse)").matches) q.scrollIntoView({ block: "start" });
    mark(0);
    return shown.length;
  }

  function onKey(e) {
    if (!shown.length) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { mark((at + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length); box.querySelector("#res" + at).scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") {
      deps.seen(shown[at].tool);
      if (e.ctrlKey || e.metaKey) open(url(shown[at]), "_blank", "noopener"); else location.href = url(shown[at]);
    } else return false;
    e.preventDefault();
    return true;
  }

  // Built when the page is idle, so the first key does not wait for it.
  function init(d) {
    deps = d;
    const early = () => { entries ??= index(); };
    if (window.requestIdleCallback) requestIdleCallback(early, { timeout: 3000 }); else setTimeout(early, 1500);
  }

  return { init, render, onKey, url };
})();
