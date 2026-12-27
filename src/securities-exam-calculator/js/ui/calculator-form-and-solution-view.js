// Formula calculators: chip list (or search hits), input form with dynamic labels & "read as" echo, live solution (copyable result cards + numbered steps).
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

  function chips(box, specs, current, onPick, opts = {}) {
    box.innerHTML = "";
    const withTab = typeof opts === "boolean" ? opts : !!opts.withTab;
    const focusIdx = typeof opts === "object" && Number.isInteger(opts.focusIdx) ? opts.focusIdx : -1;
    const addChip = (parent, s, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.specId = s.id;
      const favMark = StudyTools.isFav(s.id) ? "★ " : "";
      const statusMark = StudyTools.isDue(s.id) ? "⏰ " : StudyTools.isMastered(s.id) ? "✓ " : "";
      b.textContent = favMark + statusMark + T(s.title);
      const tip = StudyTools.reviewTooltip(s.id);
      if (tip) b.title = tip;
      if (withTab) { const t = document.createElement("span"); t.className = "tag"; t.textContent = T(Calc.TABS.find(x => x[0] === s.tab)[1]); b.append(t); }
      b.classList.toggle("on", s.id === current);
      if (idx === focusIdx) b.classList.add("kb-focus");
      b.onclick = () => onPick(s);
      parent.append(b);
    };

    const groups = !withTab && opts.tab ? ExamHelper.subGroups(opts.tab, specs) : null;
    const favList = !withTab && opts.favs && opts.favs.length ? opts.favs : null;
    if (favList) {
      const g = document.createElement("div"); g.className = "chip-grp";
      const h = document.createElement("div"); h.className = "chip-grp-h"; h.textContent = T("★ Yêu thích");
      const r = document.createElement("div"); r.className = "calc-list";
      favList.forEach(s => addChip(r, s, -1));
      g.append(h, r); box.append(g);
    }
    if (groups) {
      const activeGroup = groups.find(g => g.specs.some(s => s.id === current)) || groups[0];
      const bar = document.createElement("div"); bar.className = "subgrp-bar";
      const selected = opts.subGroup || activeGroup.id;
      const shownGroups = selected === "__all" ? groups : groups.filter(g => g.id === selected);
      const mkTab = (id, label, cnt) => {
        const b = document.createElement("button"); b.type = "button";
        b.textContent = `${T(label)} (${cnt})`;
        b.classList.toggle("on", selected === id);
        b.onclick = () => { if (opts.onSubGroup) opts.onSubGroup(id); };
        bar.append(b);
      };
      for (const g of groups) mkTab(g.id, g.label, g.specs.length);
      mkTab("__all", "Tất cả", specs.length);
      box.append(bar);
      const list = document.createElement("div"); list.className = "calc-list";
      for (const g of shownGroups) g.specs.forEach(s => addChip(list, s, -1));
      box.append(list);
      return;
    }
    const list = document.createElement("div"); list.className = "calc-list";
    specs.forEach((s, i) => addChip(list, s, i));
    box.append(list);
  }

  const search = (q, subj) => typeof ProblemFinder !== "undefined"
    ? ProblemFinder.searchAll(q, subj)
    : (() => { const k = fold(q).trim().split(/\s+/).filter(Boolean); return Calc.all.filter(s => Calc.inSubject(s, subj) && k.every(w => fold(T(s.title) + " " + s.title + " " + s.kw + " " + s.id).includes(w))); })();

  function form(box, spec, vals, onChange, opts = {}) {
    box.innerHTML = `<div class="calc-head-row"><h2 class="calc-title"></h2><button type="button" class="fav-btn" id="favBtn"></button></div><p class="calc-src"></p><div class="pro-handoff" id="proHandoff"></div><div class="form"></div>`;
    box.querySelector(".calc-title").textContent = T(spec.title);
    const favBtn = box.querySelector("#favBtn");
    const syncFav = () => {
      const on = StudyTools.isFav(spec.id);
      favBtn.textContent = on ? "★" : "☆";
      favBtn.classList.toggle("on", on);
      favBtn.title = on ? T("Bỏ ghim khỏi Yêu thích") : T("Ghim vào danh sách Yêu thích");
    };
    syncFav();
    favBtn.onclick = () => { StudyTools.toggleFav(spec.id); syncFav(); if (opts.onFavChange) opts.onFavChange(); };

    const srcP = box.querySelector(".calc-src");
    srcP.textContent = T("Số liệu mặc định là ví dụ trong đề / tài liệu ({s}) — sửa số (hoặc gõ biểu thức như 2/5, 100k*12, 2,5tr) để giải bài của bạn.", { s: Calc.srcOf(spec).join(", ") });
    if (opts.subject && opts.subject !== "all") {
      const links = document.createElement("span"); links.className = "study-quick";
      const mk = (href, txt) => { const a = document.createElement("a"); a.href = href; a.textContent = T(txt); a.target = "_blank"; a.rel = "noopener"; return a; };
      links.append(" · ", mk(`../study/${opts.subject}-flowchart.html`, "Sơ đồ môn"), " · ", mk(`../study/game.html?exam=${opts.subject}`, "Chơi ôn tập"));
      srcP.append(links);
    }

    const grid = box.querySelector(".form");
    const rows = [];
    const syncVisibilityAndLabels = () => {
      for (const r of rows) {
        const show = ExamHelper.fieldVisible(spec, r.f, vals);
        r.lab.hidden = !show; r.fld.hidden = !show;
        if (r.hint) r.hint.hidden = !show;
        r.lab.textContent = T(ExamHelper.fieldLabel(spec, r.f, vals));
      }
    };

    for (const f of spec.fields) {
      const id = "f_" + f.k, lab = document.createElement("label"), fld = document.createElement("div");
      lab.htmlFor = id; lab.textContent = T(ExamHelper.fieldLabel(spec, f, vals)); fld.className = "fld";
      let el;
      if (f.type === "sel") {
        el = document.createElement("select");
        for (const [val, text] of f.options) el.add(new Option(T(text), val));
      } else if (f.type === "list") { el = document.createElement("textarea"); el.rows = 2; el.placeholder = T("Cách nhau bằng dấu cách hoặc xuống dòng"); }
      else { el = document.createElement("input"); el.type = "text"; el.inputMode = f.type === "date" ? "numeric" : "text"; el.autocomplete = "off"; if (f.type === "date") el.placeholder = "dd/mm/yyyy"; }
      el.id = id; el.value = shown(f, vals[f.k]);
      const echo = document.createElement("span"); echo.className = "echo";
      const sync = () => {
        const x = vals[f.k], bad = isBad(f, x);
        el.classList.toggle("bad", bad); echo.classList.toggle("bad", bad);
        echo.textContent = bad ? T("Chưa đọc được số") : f.type === "pct" && typeof x === "number" ? T("đọc là {x}", { x: Num.pct(x, 6) }) :
          typeof x === "number" && Num.fmt(x, 10) !== el.value.trim() ? T("đọc là {x}", { x: Num.fmt(x, 10) }) : "";
      };
      el.addEventListener(f.type === "sel" ? "change" : "input", () => {
        vals[f.k] = stored(f, el.value);
        sync();
        if (f.type === "sel") syncVisibilityAndLabels();
        onChange();
      });
      if (f.type === "pct" || f.unit) {
        const w = document.createElement("div"), u = document.createElement("span");
        w.className = "unit-wrap"; u.className = "unit"; u.textContent = f.type === "pct" ? "%" : T(f.unit);
        w.append(el, u); fld.append(w);
      } else fld.append(el);
      fld.append(echo); grid.append(lab, fld);
      let hintEl = null;
      if (f.hint) { hintEl = document.createElement("div"); hintEl.className = "hint"; hintEl.textContent = T(f.hint); grid.append(hintEl); }
      rows.push({ f, lab, fld, hint: hintEl });
      sync();
    }
    syncVisibilityAndLabels();
  }

  // Shared by the order-book view: result cards (with click-to-copy raw number for chaining) + numbered steps.
  function solution(box, res) {
    box.innerHTML = "";
    if (res.errors.length) { const e = document.createElement("div"); e.className = "errs"; e.textContent = res.errors.join(" "); box.append(e); }
    if (res.results && res.results.length) {
      const g = document.createElement("div"); g.className = "results";
      res.results.forEach((r, i) => {
        const c = document.createElement("div"); c.className = "res" + (i === 0 ? " main" : "");
        const val = r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
        const head = document.createElement("div"); head.className = "res-top";
        const lbl = document.createElement("div"); lbl.className = "lbl"; lbl.textContent = T(r.label);
        head.append(lbl);
        if (r.text == null && Number.isFinite(r.v)) {
          const cp = document.createElement("button"); cp.type = "button"; cp.className = "copy-num";
          cp.textContent = "📋"; cp.title = T("Chép nhanh số thuần để dán sang dạng bài khác");
          cp.onclick = async () => {
            const rawNum = Num.plain(r.pct ? r.v * 100 : r.v);
            const ok = await Dom.copy(rawNum);
            if (typeof App !== "undefined") App.say(ok ? "good" : "bad", ok ? "✔ Đã chép số {n} (dán thẳng sang bước tiếp theo)." : "Trình duyệt chặn clipboard — chưa chép được.", { n: rawNum });
          };
          head.append(cp);
        }
        const vEl = document.createElement("div"); vEl.className = "val"; vEl.textContent = val;
        c.append(head, vEl);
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

  // Plain-text / Markdown copy of a solution (including order-book tables when present).
  function asText(title, res) {
    const out = [T(title), ...(res.results || []).map(r => `${T(r.label)}: ${r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "")}`)];
    if (res.steps && res.steps.length) out.push("", ...res.steps.map((s, i) => `${i + 1}. ${s}`));
    if (res.tables && res.tables.length) {
      for (const tb of res.tables) {
        if (!tb.rows.length) continue;
        out.push("", ...(tb.title ? [T(tb.title)] : []));
        out.push("| " + tb.head.map(T).join(" | ") + " |");
        out.push("| " + tb.head.map(() => "---").join(" | ") + " |");
        for (const r of tb.rows) out.push("| " + r.join(" | ") + " |");
      }
    }
    if (res.errors && res.errors.length) out.push("", ...res.errors);
    return out.join("\n");
  }

  return { chips, search, form, solution, asText };
})();
