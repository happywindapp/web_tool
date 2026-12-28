// Shared view renderer for tab calculators: chips, cross-tab search, typed input forms, result cards + steps, and empty-tab cards.
const SecView = (() => {
  const fold = s => String(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

  function shown(f, x) {
    if (f.type === "list") return Array.isArray(x) ? x.map(Num.plain).join("  ") : String(x ?? "");
    if (f.type === "date" || f.type === "sel" || f.type === "text" || typeof x !== "number") return String(x ?? "");
    return Num.fmt(f.type === "pct" ? x * 100 : x, 10);
  }

  function stored(f, text) {
    if (f.type === "list") { if (f.opt && !String(text).trim()) return ""; const a = Num.list(text); return a.length && !a.some(Number.isNaN) ? a : text; }
    if (f.type === "date" || f.type === "sel" || f.type === "text") return text;
    const r = Num.read(text);
    if (!String(text).trim()) return f.opt ? "" : text;
    return Number.isNaN(r.value) ? text : f.type === "pct" ? r.value / 100 : r.value;
  }

  function isBad(f, x) {
    if (f.type === "sel" || f.type === "text") return false;
    if (f.type === "list") return !Array.isArray(x) && !(f.opt && x === "");
    if (f.type === "date") return Number.isNaN(Num.day(x)) && !(f.opt && !String(x ?? "").trim());
    return typeof x !== "number" && !(f.opt && x === "");
  }

  function chips(box, specs, currentId, onPick, tabLookup) {
    box.innerHTML = "";
    for (const s of specs) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = T(s.title);
      if (tabLookup) {
        const tab = tabLookup(s.tab);
        if (tab) { const t = document.createElement("span"); t.className = "tag"; t.textContent = T(tab.label); b.append(t); }
      }
      b.classList.toggle("on", s.id === currentId);
      b.onclick = () => onPick(s);
      box.append(b);
    }
  }

  function search(q, allSpecs) {
    const words = fold(q).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return allSpecs.filter(s => {
      const hay = fold([T(s.title), s.title, s.kw || "", s.id].join(" "));
      const tokens = hay.split(/[^a-z0-9]+/);
      return words.every(w => w.length <= 2 ? tokens.includes(w) : hay.includes(w));
    });
  }

  function form(box, spec, vals, onChange, ctx) {
    if (typeof spec.renderInput === "function") { spec.renderInput(box, vals, onChange, ctx); return; }
    box.innerHTML = `<h2 class="calc-title"></h2><p class="calc-src"></p><div class="form"></div>`;
    box.querySelector(".calc-title").textContent = T(spec.title);
    const srcText = spec.source ? T("Nguồn: {s}", { s: spec.source }) : T("Số liệu mặc định chỉ là ví dụ tham khảo — sửa theo chứng khoán thực tế của bạn.");
    box.querySelector(".calc-src").textContent = srcText;
    const grid = box.querySelector(".form");
    for (const f of spec.fields || []) {
      const id = "f_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(f.label); fld.className = "fld";
      let el;
      if (f.type === "sel") {
        el = document.createElement("select");
        for (const [val, text] of f.options) el.add(new Option(T(text), val));
      } else if (f.type === "list") {
        el = document.createElement("textarea"); el.rows = 2; el.placeholder = T("Cách nhau bằng dấu cách hoặc xuống dòng");
      } else {
        el = document.createElement("input"); el.type = "text"; el.autocomplete = "off";
        el.inputMode = f.type === "date" ? "numeric" : f.type === "text" ? "text" : "decimal";
        if (f.type === "date") el.placeholder = "dd/mm/yyyy";
        else if (f.placeholder) el.placeholder = T(f.placeholder);
      }
      el.id = id; el.value = shown(f, vals[f.k]);
      const echo = document.createElement("span"); echo.className = "echo";
      const sync = () => {
        const x = vals[f.k], bad = isBad(f, x);
        el.classList.toggle("bad", bad); echo.classList.toggle("bad", bad);
        if (bad) echo.textContent = f.type === "date" ? T("Chưa đúng định dạng dd/mm/yyyy") : T("Chưa đọc được số");
        else if (f.type === "pct" && typeof x === "number") echo.textContent = T("đọc là {x}", { x: Num.pct(x, 6) });
        else if (typeof x === "number" && Num.fmt(x, 10) !== el.value.trim()) echo.textContent = T("đọc là {x}", { x: Num.fmt(x, 10) });
        else echo.textContent = "";
      };
      el.addEventListener(f.type === "sel" ? "change" : "input", () => { vals[f.k] = stored(f, el.value); sync(); onChange(); });
      if (f.type === "pct" || f.unit) {
        const w = document.createElement("div"), u = document.createElement("span");
        w.className = "unit-wrap"; u.className = "unit"; u.textContent = f.type === "pct" ? "%" : T(f.unit);
        w.append(el, u); fld.append(w);
      } else fld.append(el);
      fld.append(echo); grid.append(lab, fld);
      if (f.hint) { const h = document.createElement("div"); h.className = "hint"; h.textContent = T(f.hint); grid.append(h); }
      sync();
    }
  }

  function solution(box, res, spec, ctx) {
    box.innerHTML = "";
    if (res.errors && res.errors.length) { const e = document.createElement("div"); e.className = "errs"; e.textContent = res.errors.join(" "); box.append(e); }
    if (res.results && res.results.length) {
      const g = document.createElement("div"); g.className = "results";
      res.results.forEach((r, i) => {
        const c = document.createElement("div"); c.className = "res" + (i === 0 ? " main" : "");
        const val = r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
        c.innerHTML = `<div class="lbl"></div><div class="val"></div>`;
        c.firstChild.textContent = T(r.label); c.lastChild.textContent = val;
        g.append(c);
      });
      box.append(g);
    }
    if (spec && typeof spec.renderExtra === "function") spec.renderExtra(box, res, ctx);
    if (res.steps && res.steps.length) {
      const h = document.createElement("div"); h.className = "sol-h"; h.textContent = T("Lời giải từng bước");
      const ol = document.createElement("ol"); ol.className = "steps";
      res.steps.forEach((s, i) => { const li = document.createElement("li"); li.textContent = s; if (res.formula && res.formula[i]) li.className = "f"; ol.append(li); });
      box.append(h, ol);
    }
  }

  function emptyTab(inBox, outBox, tab) {
    inBox.innerHTML = `<div class="empty-card"><h2></h2><p class="empty-desc"></p><p class="empty-note"></p></div>`;
    inBox.querySelector("h2").textContent = (tab.icon ? tab.icon + " " : "") + T(tab.label);
    inBox.querySelector(".empty-desc").textContent = tab.summary ? T(tab.summary) : "";
    inBox.querySelector(".empty-note").textContent = T("Nhóm chứng khoán này chưa có phép tính (khung giao diện đang chờ module nghiệp vụ).");
    outBox.innerHTML = `<div class="empty-card"><p class="empty-note"></p></div>`;
    outBox.querySelector(".empty-note").textContent = T("Kết quả và lời giải từng bước sẽ hiển thị tại đây sau khi nhóm phép tính được nạp.");
  }

  const asText = (title, res) => [
    T(title),
    ...(res.results || []).map(r => `${T(r.label)}: ${r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "")}`),
    "",
    ...(res.steps || []).map((s, i) => `${i + 1}. ${s}`),
    ...(res.errors || []),
  ].join("\n").trim();

  return { chips, search, form, solution, emptyTab, asText };
})();
