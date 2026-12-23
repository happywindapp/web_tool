// Formula calculators: chip list (or search hits), input form with "read as" echo, live solution (result cards + numbered steps).
const CalcView = (() => {
  const fold = s => String(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

  // Stored value → text shown in the box (numbers re-formatted per UI language so switching VI/EN never misreads them).
  function shown(f, x) {
    if (f.type === "list") return Array.isArray(x) ? x.map(Num.plain).join("  ") : String(x ?? "");
    if (f.type === "date" || f.type === "sel" || typeof x !== "number") return String(x ?? "");
    return Num.fmt(f.type === "pct" ? x * 100 : x, 10);
  }
  // Text typed → stored value (number / number[] / raw string when it cannot be read, so the error shows).
  function stored(f, text) {
    if (f.type === "list") { if (f.opt && !String(text).trim()) return ""; const a = Num.list(text); return a.length && !a.some(Number.isNaN) ? a : text; }
    if (f.type === "date" || f.type === "sel") return text;
    const r = Num.read(text);
    if (!String(text).trim()) return f.opt ? "" : text;
    return Number.isNaN(r.value) ? text : f.type === "pct" ? r.value / 100 : r.value;
  }
  const isBad = (f, x) => f.type === "list" ? !Array.isArray(x) && !(f.opt && x === "") : f.type === "date" ? Number.isNaN(Num.day(x)) : f.type !== "sel" && typeof x !== "number" && !(f.opt && x === "");

  function chips(box, specs, current, onPick, withTab) {
    box.innerHTML = "";
    for (const s of specs) {
      const b = document.createElement("button");
      b.textContent = T(s.title);
      if (withTab) { const t = document.createElement("span"); t.className = "tag"; t.textContent = T(Calc.TABS.find(x => x[0] === s.tab)[1]); b.append(t); }
      b.classList.toggle("on", s.id === current);
      b.onclick = () => onPick(s);
      box.append(b);
    }
  }

  const search = (q, subj) => { const k = fold(q).trim().split(/\s+/).filter(Boolean); return Calc.all.filter(s => Calc.inSubject(s, subj) && k.every(w => fold(T(s.title) + " " + s.title + " " + s.kw).includes(w))); };

  function form(box, spec, vals, onChange) {
    box.innerHTML = `<h2 class="calc-title"></h2><p class="calc-src"></p><div class="pro-handoff" id="proHandoff"></div><div class="form"></div>`;
    box.querySelector(".calc-title").textContent = T(spec.title);
    box.querySelector(".calc-src").textContent = T("Số liệu mặc định là ví dụ trong đề / tài liệu ({s}) — sửa số để giải bài của bạn.", { s: Calc.srcOf(spec).join(", ") });
    const grid = box.querySelector(".form");
    for (const f of spec.fields) {
      const id = "f_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(f.label); fld.className = "fld";
      let el;
      if (f.type === "sel") {
        el = document.createElement("select");
        for (const [val, text] of f.options) el.add(new Option(T(text), val));
      } else if (f.type === "list") { el = document.createElement("textarea"); el.rows = 2; el.placeholder = T("Cách nhau bằng dấu cách hoặc xuống dòng"); }
      else { el = document.createElement("input"); el.type = "text"; el.inputMode = f.type === "date" ? "numeric" : "decimal"; el.autocomplete = "off"; if (f.type === "date") el.placeholder = "dd/mm/yyyy"; }
      el.id = id; el.value = shown(f, vals[f.k]);
      const echo = document.createElement("span"); echo.className = "echo";
      const sync = () => {
        const x = vals[f.k], bad = isBad(f, x);
        el.classList.toggle("bad", bad); echo.classList.toggle("bad", bad);
        echo.textContent = bad ? T("Chưa đọc được số") : f.type === "pct" && typeof x === "number" ? T("đọc là {x}", { x: Num.pct(x, 6) }) :
          typeof x === "number" && Num.fmt(x, 10) !== el.value.trim() ? T("đọc là {x}", { x: Num.fmt(x, 10) }) : "";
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

  // Shared by the order-book view: result cards + numbered steps (formula-looking lines in monospace).
  function solution(box, res) {
    box.innerHTML = "";
    if (res.errors.length) { const e = document.createElement("div"); e.className = "errs"; e.textContent = res.errors.join(" "); box.append(e); }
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
    if (res.steps.length) {
      const h = document.createElement("div"); h.className = "sol-h"; h.textContent = T("Lời giải từng bước");
      const ol = document.createElement("ol"); ol.className = "steps";
      res.steps.forEach((s, i) => { const li = document.createElement("li"); li.textContent = s; if (res.formula && res.formula[i]) li.className = "f"; ol.append(li); });
      box.append(h, ol);
    }
  }

  // Plain-text copy of a solution for pasting into notes / chat.
  const asText = (title, res) => [T(title), ...(res.results || []).map(r => `${T(r.label)}: ${r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d)}`), "", ...res.steps.map((s, i) => `${i + 1}. ${s}`), ...res.errors].join("\n");

  return { chips, search, form, solution, asText };
})();
