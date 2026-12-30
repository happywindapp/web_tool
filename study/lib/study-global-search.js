// Tìm kiếm câu hỏi trên toàn bộ ngân hàng đề (nạp lười *-bank.js theo data-code, lọc theo môn / câu sai / đã lưu).
const GlobalSearch = (() => {
  const norm = s => String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  function buildIndex(banksByCode, hashFn) {
    const hash = hashFn || (typeof StudyProgress !== "undefined" ? StudyProgress.qHash : null);
    if (!hash) throw new Error("Thiếu StudyProgress.qHash");
    const byKey = new Map();
    for (const [code, val] of Object.entries(banksByCode || {})) {
      const bank = Array.isArray(val) ? val : val && val.bank;
      if (!Array.isArray(bank)) continue;
      for (const q of bank) {
        if (!q || !q.q) continue;
        const key = hash(q);
        const cur = byKey.get(key);
        if (cur) {
          if (!cur.codes.includes(code)) cur.codes.push(code);
          if (!cur.explain && q.explain) cur.explain = q.explain;
          if (!cur.topic && q.topic) cur.topic = q.topic;
          const nt = norm(q.topic || "");
          if (nt && !cur.hay.includes(nt)) cur.hay += " " + nt;
          continue;
        }
        const opts = Array.isArray(q.options) ? q.options : [];
        const hay = norm([q.topic || "", q.q, ...opts, q.explain || ""].join(" "));
        byKey.set(key, { key, q: q.q, options: opts, answer: q.answer, explain: q.explain || "", topic: q.topic || "", codes: [code], hay });
      }
    }
    return Array.from(byKey.values());
  }

  function search(index, query, opts = {}) {
    const nq = norm(query);
    if (nq.length < 2) return [];
    const words = nq.split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const {
      code = "", codes = null,
      onlyWrong = false, onlyBookmarked = false, onlyUnseen = false,
      wrongSet = null, bookmarkSet = null, seenObj = null
    } = opts;
    const allow = Array.isArray(codes) && codes.length ? new Set(codes) : null;
    return index.filter(it => {
      if (code && !it.codes.includes(code)) return false;
      if (allow && !it.codes.some(c => allow.has(c))) return false;
      if (onlyWrong && (!wrongSet || !wrongSet.has(it.key))) return false;
      if (onlyBookmarked && (!bookmarkSet || !bookmarkSet.has(it.key))) return false;
      if (onlyUnseen && seenObj && (it.key in seenObj)) return false;
      return words.every(w => it.hay.includes(w));
    });
  }

  function readWrongMapAll(codes) {
    const out = new Map();
    if (typeof StudyProgress === "undefined") return out;
    for (const c of codes || []) {
      const m = StudyProgress.readWrongMap(`study.${c.toLowerCase()}.wrong`);
      if (!m) continue;
      for (const [k, v] of Object.entries(m)) {
        if (!v || !(Number(v.miss) > 0)) continue;
        const prev = out.get(k);
        if (!prev || v.miss > prev.miss || (v.miss === prev.miss && !v.unsure && prev.unsure)) out.set(k, v);
      }
    }
    return out;
  }

  function readWrongSet(codes) {
    return new Set(readWrongMapAll(codes).keys());
  }

  function readBookmarkSet(codes) {
    const out = new Set();
    if (typeof StudyBookmarks === "undefined") return out;
    if (typeof StudyBookmarks.readAll === "function") {
      for (const k of Object.keys(StudyBookmarks.readAll())) out.add(k);
      return out;
    }
    for (const c of codes || []) for (const k of Object.keys(StudyBookmarks.read(c.toLowerCase()))) out.add(k);
    return out;
  }

  function loadOneBank(code) {
    const ready = () => Boolean(window.STUDY_DATA && window.STUDY_DATA[code] && Array.isArray(window.STUDY_DATA[code].bank));
    if (ready()) return Promise.resolve({ code, ok: true });
    return new Promise(resolve => {
      const s = document.createElement("script");
      s.src = `study/data/${code}-bank.js`;
      s.async = true;
      s.onload = () => resolve({ code, ok: ready() });
      s.onerror = () => resolve({ code, ok: false });
      document.head.append(s);
    });
  }

  function loadBanks(codes, onProgress) {
    const total = codes.length;
    let done = 0;
    onProgress(0, total);
    return Promise.all(codes.map(code => loadOneBank(code).then(r => { done++; onProgress(done, total); return r; }))).then(results => {
      const banks = {}, failed = [];
      for (const r of results) { if (r.ok) banks[r.code] = window.STUDY_DATA[r.code].bank; else failed.push(r.code); }
      return { banks, failed };
    });
  }

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function mount(cfg) {
    const { input, status, errorBox, panel, summary, list, moreBtn, codes, paths = [] } = cfg;
    const pageSize = cfg.pageSize || 50, debounceMs = cfg.debounceMs == null ? 200 : cfg.debounceMs;
    let index = null, loadPromise = null, matches = [], shown = 0, activeQuery = "", activeWords = [], activeStatus = null, timer = 0;
    const fState = { code: "", codes: null, onlyWrong: false, onlyBookmarked: false, onlyUnseen: false };

    const fBar = el("div", "gs-filters");
    const selCode = el("select"); selCode.setAttribute("aria-label", "Lọc kết quả theo môn hoặc lộ trình");
    selCode.append(new Option("Tất cả môn", ""));
    if (paths.length) {
      const og = document.createElement("optgroup");
      og.label = "Theo lộ trình";
      paths.forEach(p => og.append(new Option(p.label, "path:" + p.id)));
      selCode.append(og);
    }
    const ogCode = document.createElement("optgroup");
    ogCode.label = "Theo môn";
    codes.forEach(c => ogCode.append(new Option(c, c)));
    selCode.append(ogCode);
    const mkChk = (label, key) => {
      const l = el("label", "gs-fchk"), i = el("input"); i.type = "checkbox";
      i.onchange = () => { fState[key] = i.checked; runSearch(); };
      l.append(i, " " + label);
      return l;
    };
    selCode.onchange = () => {
      const v = selCode.value;
      if (v.startsWith("path:")) {
        const p = paths.find(x => "path:" + x.id === v);
        fState.code = "";
        fState.codes = p ? p.codes : null;
      } else {
        fState.code = v;
        fState.codes = null;
      }
      runSearch();
    };
    const quickBtn = el("button", "btn main sm gs-quick-btn", "▶ Luyện nhanh");
    quickBtn.type = "button";
    quickBtn.hidden = true;
    quickBtn.onclick = () => {
      const seenObj = activeStatus?.seen || {};
      const wrongMap = activeStatus?.wrong || new Map();
      const sorted = matches.slice().sort((a, b) => {
        const wa = wrongMap.has(a.key) ? 0 : !(a.key in seenObj) ? 1 : 2;
        const wb = wrongMap.has(b.key) ? 0 : !(b.key in seenObj) ? 1 : 2;
        return wa - wb;
      }).slice(0, 30);
      try {
        sessionStorage.setItem("study.search.queue", JSON.stringify({
          title: activeQuery,
          items: sorted.map(it => ({ key: it.key, codes: it.codes }))
        }));
      } catch { /* ignore */ }
      location.href = "study/review.html?mode=custom";
    };
    fBar.append(selCode, mkChk("Chỉ câu từng sai", "onlyWrong"), mkChk("Chỉ câu đã lưu", "onlyBookmarked"), mkChk("Chỉ câu chưa gặp", "onlyUnseen"), quickBtn);
    summary.parentElement?.append(fBar);

    function resetView() { panel.hidden = moreBtn.hidden = quickBtn.hidden = true; list.replaceChildren(); matches = []; shown = 0; }

    function appendMore() {
      const next = matches.slice(shown, shown + pageSize), frag = document.createDocumentFragment();
      for (const item of next) frag.append(GlobalSearchView.renderItem(item, activeQuery, { words: activeWords, status: activeStatus }));
      list.append(frag);
      shown += next.length;
      const rem = matches.length - shown;
      moreBtn.hidden = rem <= 0;
      if (rem > 0) moreBtn.textContent = `Xem thêm (${Math.min(pageSize, rem)} / còn ${rem} câu)`;
    }

    function runSearch() {
      const raw = input.value.trim();
      if (!raw || norm(raw).length < 2) {
        resetView();
        if (index) { status.textContent = raw ? "Nhập ít nhất 2 ký tự để tìm kiếm." : ""; status.hidden = !raw; }
        return;
      }
      if (!index) { ensureLoaded(); return; }
      activeQuery = raw;
      activeWords = norm(raw).split(/\s+/).filter(Boolean);
      const wrongMap = readWrongMapAll(codes);
      const bookmarkSet = readBookmarkSet(codes);
      const seenObj = typeof StudySeen !== "undefined" ? StudySeen.load().seen : {};
      activeStatus = { wrong: wrongMap, bookmarks: bookmarkSet, seen: seenObj };
      matches = search(index, raw, {
        ...fState,
        wrongSet: fState.onlyWrong ? new Set(wrongMap.keys()) : null,
        bookmarkSet: fState.onlyBookmarked ? bookmarkSet : null,
        seenObj
      });
      shown = 0; list.replaceChildren(); panel.hidden = false; status.hidden = true;
      quickBtn.hidden = matches.length === 0;
      if (matches.length) quickBtn.textContent = `▶ Luyện nhanh ${Math.min(30, matches.length)} câu`;
      summary.textContent = matches.length
        ? `Tìm thấy ${matches.length} câu khớp (trong ${index.length} câu duy nhất)`
        : `Không tìm thấy câu hỏi nào khớp với "${raw}".`;
      appendMore();
    }

    function ensureLoaded() {
      if (index) return Promise.resolve(index);
      if (loadPromise) return loadPromise;
      status.hidden = false;
      loadPromise = loadBanks(codes, (done, total) => { status.textContent = `Đang tải dữ liệu ${done}/${total} đề…`; }).then(({ banks, failed }) => {
        index = buildIndex(banks);
        const okCount = codes.length - failed.length;
        errorBox.hidden = !failed.length;
        if (failed.length) errorBox.textContent = `Không tải được dữ liệu đề: ${failed.join(", ")}. Vẫn tìm trên ${okCount}/${codes.length} đề còn lại.`;
        if (norm(input.value).length >= 2) runSearch();
        else { status.textContent = `Đã sẵn sàng ${index.length} câu hỏi từ ${okCount}/${codes.length} đề.`; status.hidden = false; }
        return index;
      });
      return loadPromise;
    }

    input.addEventListener("input", () => {
      const raw = input.value.trim();
      clearTimeout(timer);
      if (!raw) { runSearch(); return; }
      ensureLoaded();
      timer = setTimeout(runSearch, debounceMs);
    });
    input.addEventListener("keydown", e => { if (e.key === "Escape") { clearTimeout(timer); input.value = ""; runSearch(); } });
    moreBtn.addEventListener("click", appendMore);
    return { ensureLoaded, runSearch };
  }

  return { norm, buildIndex, search, readWrongMapAll, readWrongSet, readBookmarkSet, mount };
})();
