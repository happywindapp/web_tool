// Study & power-user features: favorites, solve history, mastery progress, scenario compare (pin A vs B), multi-metric practice gate, and printable formula cheat sheet.
const StudyTools = (() => {
  const HIST_KEY = "securities-exam-calculator.history";
  const MAX_HIST = 20;

  let favs = [], hist = [], mastery = {}, pinned = null, onDataChange = null;
  const practice = { active: false, revealed: 0, showAll: false, grade: null, userInput: "", targetIdx: null };

  const readDirect = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const writeDirect = (key, val) => { try { localStorage.setItem(key, val); return true; } catch { return false; } };

  function loadMastery() {
    const cur = readDirect(ReviewSchedule.MASTERY_KEY);
    if (cur !== null) return ReviewSchedule.parseMasteryMap(cur);
    const old = readDirect(ReviewSchedule.OLD_MASTERY_KEY);
    if (old === null) return {};
    const migrated = ReviewSchedule.migrateMastery(old);
    writeDirect(ReviewSchedule.MASTERY_KEY, JSON.stringify(migrated));
    return migrated;
  }

  function loadFavs() {
    const cur = readDirect(ReviewSchedule.FAVS_KEY);
    if (cur !== null) return ReviewSchedule.parseFavsList(cur).filter(id => Calc.get(id));
    const old = readDirect(ReviewSchedule.OLD_FAVS_KEY);
    if (old === null) return [];
    const migrated = ReviewSchedule.migrateFavs(old).filter(id => Calc.get(id));
    writeDirect(ReviewSchedule.FAVS_KEY, JSON.stringify(migrated));
    return migrated;
  }

  function loadStorage() {
    favs = loadFavs();
    mastery = loadMastery();
    try { const b = JSON.parse(Store.get(HIST_KEY, "[]")); if (Array.isArray(b)) hist = b.slice(0, MAX_HIST); } catch { hist = []; }
  }
  const setOnChange = fn => { onDataChange = typeof fn === "function" ? fn : null; };
  const saveFavs = () => writeDirect(ReviewSchedule.FAVS_KEY, JSON.stringify(favs));
  const saveHist = () => Store.set(HIST_KEY, JSON.stringify(hist));
  const saveMast = () => writeDirect(ReviewSchedule.MASTERY_KEY, JSON.stringify(mastery));

  function recordMastery(specId, ok, ts = Date.now()) {
    if (!specId) return null;
    // Re-read before write so concurrent tabs do not overwrite each other's updates.
    mastery = loadMastery();
    const next = ReviewSchedule.recordResult(mastery[specId], ok, ts);
    mastery[specId] = next;
    saveMast();
    if (onDataChange) onDataChange();
    return next;
  }
  const masteryOf = specId => mastery[specId] || null;
  const masteryMap = () => mastery;
  const isDue = (specId, now = Date.now()) => ReviewSchedule.isDue(mastery[specId], now);
  const isMastered = (specId, now = Date.now()) => ReviewSchedule.isMastered(mastery[specId], now);
  const reviewTooltip = (specId, now = Date.now()) => ReviewSchedule.tooltipText(mastery[specId], now, T);
  function dueIds(subject = "all", now = Date.now()) {
    const ids = Calc.all.filter(s => Calc.inSubject(s, subject)).map(s => s.id);
    if (Calc.tabHas("match", subject)) ids.push("match-call", "match-cont");
    return ReviewSchedule.dueIds(mastery, ids, now);
  }
  const dueCount = (subject = "all", now = Date.now()) => dueIds(subject, now).length;

  const isFav = id => favs.includes(id);
  function toggleFav(id) {
    if (!Calc.get(id)) return false;
    favs = loadFavs();
    favs = favs.includes(id) ? favs.filter(x => x !== id) : [id, ...favs].slice(0, 30);
    saveFavs();
    if (onDataChange) onDataChange();
    return isFav(id);
  }
  const favSpecs = subj => favs.map(id => Calc.get(id)).filter(s => s && Calc.inSubject(s, subj));

  function pushHistory(spec, vals, res) {
    if (!spec || !res || res.errors.length || !res.results || !res.results.length) return;
    const r0 = res.results[0];
    const summary = r0.text != null ? r0.text : r0.pct ? Num.pct(r0.v, r0.d) : Num.fmt(r0.v, r0.d) + (r0.unit ? " " + T(r0.unit) : "");
    const snap = JSON.stringify(vals);
    if (hist[0] && hist[0].id === spec.id && hist[0].snap === snap) return;
    hist = [{ id: spec.id, title: spec.title, vals: JSON.parse(snap), snap, summary, ts: Date.now() }, ...hist.filter(h => !(h.id === spec.id && h.snap === snap))].slice(0, MAX_HIST);
    saveHist();
  }
  const historyList = () => hist;
  function clearHistory() { hist = []; saveHist(); }

  // Scenario comparison (Pin result A vs live result B).
  function pin(spec, vals, res) {
    if (!spec || !res || res.errors.length) return false;
    pinned = { id: spec.id, title: spec.title, vals: JSON.parse(JSON.stringify(vals)), results: res.results.map(r => ({ ...r })) };
    return true;
  }
  const unpin = () => { pinned = null; };
  const getPin = () => pinned;

  function renderCompare(box, spec, res, onSwap, onClear) {
    if (!pinned || !spec || pinned.id !== spec.id || !res || res.errors.length) return;
    const wrap = document.createElement("div");
    wrap.className = "compare-box";
    const head = document.createElement("div");
    head.className = "compare-head";
    const ttl = document.createElement("b");
    ttl.textContent = T("📌 So sánh kịch bản (A đã ghim vs B hiện tại)");
    const btns = document.createElement("span");
    btns.className = "compare-acts";
    const sw = document.createElement("button"); sw.type = "button"; sw.textContent = T("⇄ Khôi phục A"); sw.onclick = () => onSwap(pinned.vals);
    const cl = document.createElement("button"); cl.type = "button"; cl.textContent = "✕"; cl.title = T("Bỏ ghim so sánh"); cl.onclick = onClear;
    btns.append(sw, cl); head.append(ttl, btns); wrap.append(head);

    const t = document.createElement("table"); t.className = "grid";
    t.innerHTML = "<thead><tr><th></th><th></th><th></th><th></th></tr></thead><tbody></tbody>";
    ["Chỉ tiêu", "Kịch bản A", "Hiện tại B", "Chênh lệch (B − A)"].forEach((h, i) => { t.tHead.rows[0].cells[i].textContent = T(h); });
    const fmtVal = r => !r ? "—" : r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
    res.results.forEach((b, i) => {
      const a = pinned.results[i];
      const tr = t.tBodies[0].insertRow();
      const c0 = tr.insertCell(); c0.className = "l"; c0.textContent = T(b.label);
      tr.insertCell().textContent = fmtVal(a);
      tr.insertCell().textContent = fmtVal(b);
      const cd = tr.insertCell();
      if (a && a.text == null && b.text == null && Number.isFinite(a.v) && Number.isFinite(b.v)) {
        const d = b.v - a.v;
        cd.textContent = (d > 0 ? "+" : "") + (b.pct ? Num.pct(d, b.d) : Num.fmt(d, b.d));
        cd.className = d > 1e-12 ? "buy" : d < -1e-12 ? "sell" : "";
      } else cd.textContent = "—";
    });
    const tw = document.createElement("div"); tw.className = "tbl-wrap"; tw.append(t);
    wrap.append(tw);
    box.prepend(wrap);
  }

  // Practice mode: hide solution, let user choose target metric, enter answer, diagnose mistakes, reveal step hints.
  function resetPractice(keepActive = true) {
    if (!keepActive) practice.active = false;
    practice.revealed = 0; practice.showAll = false; practice.grade = null; practice.userInput = ""; practice.targetIdx = null;
  }
  function togglePractice() {
    practice.active = !practice.active;
    resetPractice(true);
    return practice.active;
  }

  function renderPracticeGate(box, spec, res, vals, onRerender) {
    if (!practice.active || practice.showAll || !res || res.errors.length) return false;
    const nums = ExamHelper.numericResults(res);
    if (practice.targetIdx == null || !nums.some(x => x.idx === practice.targetIdx)) {
      practice.targetIdx = nums.length ? nums[0].idx : null;
    }
    const chosen = nums.find(x => x.idx === practice.targetIdx);
    const target = chosen ? chosen.r : null;
    box.innerHTML = "";
    const card = document.createElement("div"); card.className = "practice-box";
    const h = document.createElement("h3"); h.textContent = T("👁 Chế độ tự giải — Lời giải đang ẩn");
    const p = document.createElement("p"); p.className = "calc-src";
    p.textContent = target
      ? T("Tự bấm máy tính cầm tay rồi nhập kết quả cho \"{lbl}\" để kiểm tra.", { lbl: T(target.label) })
      : T("Dạng bài kết luận chữ — bấm Gợi ý từng bước hoặc Hiện toàn bộ lời giải để đối chiếu.");
    card.append(h, p);

    if (nums.length > 1) {
      const pickRow = document.createElement("div"); pickRow.className = "practice-pick";
      const lbl = document.createElement("label"); lbl.textContent = T("Chọn chỉ tiêu muốn kiểm tra:");
      const sel = document.createElement("select");
      for (const { r, idx } of nums) sel.add(new Option(T(r.label), String(idx)));
      sel.value = String(practice.targetIdx);
      sel.onchange = () => { practice.targetIdx = Number(sel.value); practice.grade = null; onRerender(); };
      pickRow.append(lbl, sel);
      card.append(pickRow);
    }

    if (target) {
      const row = document.createElement("div"); row.className = "practice-row";
      const inp = document.createElement("input");
      inp.type = "text"; inp.inputMode = "decimal"; inp.value = practice.userInput;
      inp.placeholder = target.pct ? T("Nhập đáp số (%)…") : T("Nhập đáp số của bạn…");
      inp.oninput = () => { practice.userInput = inp.value; };
      const chk = document.createElement("button"); chk.type = "button"; chk.className = "main"; chk.textContent = T("✔ Kiểm tra");
      const doCheck = () => {
        practice.grade = ExamHelper.gradeAnswer(inp.value, res, practice.targetIdx, spec, vals);
        if (practice.grade.reason !== "invalid" && practice.grade.reason !== "no-target" && spec && spec.id) {
          recordMastery(spec.id, practice.grade.ok);
        }
        onRerender();
      };
      chk.onclick = doCheck;
      inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); doCheck(); } };
      const unit = document.createElement("span"); unit.className = "practice-unit"; unit.textContent = T(ExamHelper.answerUnit(target));
      row.append(inp, unit, chk); card.append(row);
    }

    if (practice.grade) {
      const msg = document.createElement("div");
      if (practice.grade.reason === "invalid") {
        msg.className = "errs"; msg.textContent = T("Chưa đọc được số — kiểm tra lại đáp số bạn nhập.");
      } else if (practice.grade.ok) {
        msg.className = "practice-ok";
        const expStr = practice.grade.pct ? Num.pct(practice.grade.target.v, practice.grade.d) : Num.fmt(practice.grade.expected, practice.grade.d);
        msg.textContent = T("✔ Chính xác! Đáp số chuẩn là {a}.", { a: expStr });
      } else {
        msg.className = "errs";
        msg.textContent = T("✖ Chưa khớp (sai lệch {d}). Thử lại hoặc mở gợi ý từng bước.", { d: Num.fmt(practice.grade.diff, 4) }) +
          (practice.grade.hint ? " " + practice.grade.hint : "");
      }
      card.append(msg);
    }

    const acts = document.createElement("div"); acts.className = "row-acts";
    if (res.steps.length && practice.revealed < res.steps.length) {
      const hintBtn = document.createElement("button"); hintBtn.type = "button";
      hintBtn.textContent = T("💡 Gợi ý bước {n}/{m}", { n: practice.revealed + 1, m: res.steps.length });
      hintBtn.onclick = () => { practice.revealed++; onRerender(); };
      acts.append(hintBtn);
    }
    const showBtn = document.createElement("button"); showBtn.type = "button";
    showBtn.textContent = T("👁 Hiện toàn bộ lời giải");
    showBtn.onclick = () => { practice.showAll = true; onRerender(); };
    acts.append(showBtn);
    card.append(acts);
    box.append(card);

    if (practice.revealed > 0) {
      const sh = document.createElement("div"); sh.className = "sol-h"; sh.textContent = T("Các bước gợi ý đã mở");
      const ol = document.createElement("ol"); ol.className = "steps";
      for (let i = 0; i < Math.min(practice.revealed, res.steps.length); i++) {
        const li = document.createElement("li"); li.textContent = res.steps[i];
        if (res.formula && res.formula[i]) li.className = "f";
        ol.append(li);
      }
      box.append(sh, ol);
    }
    return true;
  }

  const openDrillModal = (subject, onOpenSpec, onOpenMatch, opts) => DrillView.open(subject, onOpenSpec, onOpenMatch, opts);

  // Printable Formula Cheat Sheet modal (reads symbolic FormulaSheet data; supports Favorites-only filter & formula search).
  function openCheatSheet(subject, onPick) {
    const existing = document.getElementById("studyModal");
    if (existing) existing.remove();
    const subjInfo = Calc.SUBJECTS.find(x => x[0] === subject);
    const titleText = subjInfo ? T("Bảng công thức — {s}", { s: T(subjInfo[1]) }) : T("Bảng công thức — Tất cả môn");

    const dlg = document.createElement("dialog");
    dlg.id = "studyModal"; dlg.className = "study-modal";
    dlg.innerHTML = `<div class="modal-head"><h2></h2><div class="modal-acts"><label class="sheet-fav-chk"><input type="checkbox" class="only-fav"><span></span></label><input type="search" class="modal-find" autocomplete="off"><button type="button" class="btn-print"></button><button type="button" class="btn-close">✕</button></div></div><div class="modal-body"></div>`;
    dlg.querySelector("h2").textContent = titleText;
    const favChk = dlg.querySelector(".only-fav");
    dlg.querySelector(".sheet-fav-chk span").textContent = T("★ Chỉ Yêu thích");
    const findInp = dlg.querySelector(".modal-find");
    findInp.placeholder = T("Lọc nhanh công thức…");
    const printBtn = dlg.querySelector(".btn-print");
    printBtn.textContent = T("🖨 In / Lưu PDF");
    // Swap between showModal() and non-modal show() around print so Chrome doesn't clip a top-layer dialog.
    let internalCloses = 0;
    const swapClose = () => { if (dlg.open) { internalCloses++; dlg.close(); } };
    const enterPrint = () => {
      document.body.classList.add("printing-sheet");
      if (dlg.open && typeof dlg.show === "function") { swapClose(); dlg.show(); }
    };
    const exitPrint = () => {
      document.body.classList.remove("printing-sheet");
      if (dlg.isConnected && typeof dlg.showModal === "function") { swapClose(); dlg.showModal(); }
    };
    printBtn.onclick = () => { enterPrint(); window.print(); };
    window.addEventListener("beforeprint", enterPrint);
    window.addEventListener("afterprint", exitPrint);
    dlg.querySelector(".btn-close").onclick = () => dlg.close();
    dlg.addEventListener("close", () => {
      if (internalCloses > 0) { internalCloses--; return; }
      window.removeEventListener("beforeprint", enterPrint);
      window.removeEventListener("afterprint", exitPrint);
      document.body.classList.remove("printing-sheet");
      dlg.remove();
    });
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });

    const body = dlg.querySelector(".modal-body");
    const fold = s => String(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

    function fillSheet() {
      body.innerHTML = "";
      const kws = fold(findInp.value || "").trim().split(/\s+/).filter(Boolean);
      const onlyFav = favChk.checked;
      let total = 0;
      for (const [tabId, tabLabel] of Calc.TABS) {
        const specs = Calc.inTab(tabId, subject).filter(s => {
          if (onlyFav && !isFav(s.id)) return false;
          if (!kws.length) return true;
          const entry = FormulaSheet.get(s.id);
          const fText = entry && entry.f ? entry.f.map(l => T(l) + " " + l).join(" ") : "";
          const nText = entry && entry.n ? Object.entries(entry.n).map(([k, d]) => k + " " + T(d) + " " + d).join(" ") : "";
          const hay = fold(T(s.title) + " " + s.title + " " + s.kw + " " + fText + " " + nText);
          return kws.every(w => hay.includes(w));
        });
        if (!specs.length) continue;
        total += specs.length;
        const sec = document.createElement("section"); sec.className = "sheet-sec";
        const h3 = document.createElement("h3"); h3.textContent = `${T(tabLabel)} (${specs.length})`;
        sec.append(h3);
        const tbl = document.createElement("table"); tbl.className = "grid sheet-tbl";
        tbl.innerHTML = "<thead><tr><th></th><th></th><th></th></tr></thead><tbody></tbody>";
        ["Dạng bài", "Công thức / Bước chính", "Ví dụ kết quả"].forEach((h, i) => { tbl.tHead.rows[0].cells[i].textContent = T(h); });
        for (const s of specs) {
          const r = Calc.run(s, Calc.defaults(s));
          const entry = FormulaSheet.get(s.id);
          const r0 = r.results && r.results[0];
          const resStr = r0 ? `${T(r0.label)}: ${r0.text != null ? r0.text : r0.pct ? Num.pct(r0.v, r0.d) : Num.fmt(r0.v, r0.d)}` : "—";
          const tr = tbl.tBodies[0].insertRow();
          const c0 = tr.insertCell(); c0.className = "l";
          const a = document.createElement("button"); a.type = "button"; a.className = "sheet-link"; a.textContent = (isFav(s.id) ? "★ " : "") + T(s.title);
          a.onclick = () => { dlg.close(); onPick(s); };
          c0.append(a);
          const c1 = tr.insertCell(); c1.className = "l mono-cell";
          if (entry && entry.f && entry.f.length) {
            for (const line of entry.f) {
              const div = document.createElement("div");
              div.className = "formula-line";
              div.textContent = T(line);
              c1.append(div);
            }
            if (entry.n) {
              const entries = Object.entries(entry.n);
              if (entries.length) {
                const note = document.createElement("div");
                note.className = "formula-notes";
                entries.forEach(([sym, desc], i) => {
                  if (i > 0) note.append(" · ");
                  const b = document.createElement("b");
                  b.textContent = T(sym);
                  note.append(b, ": " + T(desc));
                });
                c1.append(note);
              }
            }
          }
          const c2 = tr.insertCell(); c2.className = "l"; c2.textContent = resStr;
        }
        sec.append(tbl); body.append(sec);
      }
      if (!total) {
        const empty = document.createElement("p"); empty.className = "calc-src";
        empty.textContent = onlyFav ? T("Chưa có dạng bài nào được đánh dấu ★ Yêu thích trong môn này.") : T("Không có công thức nào khớp từ khoá.");
        body.append(empty);
      }
    }

    findInp.oninput = Dom.debounce(fillSheet, 120);
    favChk.onchange = fillSheet;
    fillSheet();
    document.body.append(dlg);
    dlg.showModal();
  }

  function openHistoryModal(onLoad, onCleared) {
    const existing = document.getElementById("studyModal");
    if (existing) existing.remove();
    const dlg = document.createElement("dialog");
    dlg.id = "studyModal"; dlg.className = "study-modal";
    dlg.innerHTML = `<div class="modal-head"><h2></h2><div class="modal-acts"><button type="button" class="btn-clear"></button><button type="button" class="btn-close">✕</button></div></div><div class="modal-body"></div>`;
    dlg.querySelector("h2").textContent = T("🕘 Lịch sử bài đã giải ({n})", { n: hist.length });
    const clr = dlg.querySelector(".btn-clear"); clr.textContent = T("🗑 Xoá lịch sử");
    clr.onclick = () => { clearHistory(); dlg.close(); if (onCleared) onCleared(); };
    dlg.querySelector(".btn-close").onclick = () => dlg.close();
    dlg.addEventListener("close", () => dlg.remove());
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });

    const body = dlg.querySelector(".modal-body");
    if (!hist.length) {
      const p = document.createElement("p"); p.className = "calc-src"; p.textContent = T("Chưa có bài nào trong lịch sử — hãy sửa số liệu ở bất kỳ dạng bài nào để tự lưu.");
      body.append(p);
    } else {
      const list = document.createElement("div"); list.className = "hist-list";
      for (const item of hist) {
        const spec = Calc.get(item.id);
        if (!spec) continue;
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "hist-item";
        const dt = new Date(item.ts);
        const hm = String(dt.getHours()).padStart(2, "0") + ":" + String(dt.getMinutes()).padStart(2, "0");
        btn.innerHTML = `<span class="hist-t"></span><span class="hist-s"></span>`;
        btn.firstChild.textContent = T(spec.title);
        btn.lastChild.textContent = `${item.summary} · ${hm}`;
        btn.onclick = () => { dlg.close(); onLoad(spec, item.vals); };
        list.append(btn);
      }
      body.append(list);
    }
    document.body.append(dlg);
    dlg.showModal();
  }

  return { loadStorage, setOnChange, recordMastery, masteryOf, masteryMap, isDue, isMastered, reviewTooltip, dueIds, dueCount, isFav, toggleFav, favSpecs, pushHistory, historyList, clearHistory, pin, unpin, getPin, renderCompare, practice, resetPractice, togglePractice, renderPracticeGate, openDrillModal, openCheatSheet, openHistoryModal };
})();
