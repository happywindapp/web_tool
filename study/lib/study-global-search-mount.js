// Tải lười *-bank.js và gắn giao diện bộ lọc/kết quả cho GlobalSearch trên study.html.
const GlobalSearchMount = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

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

  function mount(core, cfg) {
    const { norm, buildIndex, search, readWrongMapAll, readBookmarkSet } = core;
    const { input, status, errorBox, panel, summary, list, moreBtn, codes, paths = [] } = cfg;
    const pageSize = cfg.pageSize || 50, debounceMs = cfg.debounceMs == null ? 200 : cfg.debounceMs;
    let active = true, index = null, loadPromise = null, loadFailed = [], loadOkCount = codes.length;
    let matches = [], shown = 0, activeQuery = "", activeWords = [], activeStatus = null, timer = 0;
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
      } catch {
        errorBox.hidden = false;
        errorBox.textContent = "Không lưu được bộ câu hỏi luyện nhanh (sessionStorage đầy hoặc bị chặn). Hãy thử lại.";
        return;
      }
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

    function syncError() {
      errorBox.hidden = !loadFailed.length;
      if (loadFailed.length) errorBox.textContent = `Không tải được dữ liệu đề: ${loadFailed.join(", ")}. Vẫn tìm trên ${loadOkCount}/${codes.length} đề còn lại.`;
    }

    function runSearch() {
      if (!active) return;
      const raw = input.value.trim();
      if (!raw || norm(raw).length < 2) {
        resetView();
        if (index) {
          syncError();
          status.textContent = raw ? "Nhập ít nhất 2 ký tự để tìm kiếm." : "";
          status.hidden = !raw;
        }
        return;
      }
      if (!index) { ensureLoaded(); return; }
      syncError();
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
      if (loadPromise) { if (active) status.hidden = false; return loadPromise; }
      if (active) status.hidden = false;
      loadPromise = loadBanks(codes, (done, total) => { if (active) status.textContent = `Đang tải dữ liệu ${done}/${total} đề…`; }).then(({ banks, failed }) => {
        index = buildIndex(banks);
        loadFailed = failed;
        loadOkCount = codes.length - failed.length;
        if (!active) return index;
        syncError();
        if (norm(input.value).length >= 2) runSearch();
        else { status.textContent = `Đã sẵn sàng ${index.length} câu hỏi từ ${loadOkCount}/${codes.length} đề.`; status.hidden = false; }
        return index;
      });
      return loadPromise;
    }

    function setActive(flag) {
      active = Boolean(flag);
      if (!active) { clearTimeout(timer); panel.hidden = status.hidden = true; return; }
      runSearch();
    }

    input.addEventListener("input", () => {
      if (!active) return;
      const raw = input.value.trim();
      clearTimeout(timer);
      if (!raw) { runSearch(); return; }
      ensureLoaded();
      timer = setTimeout(runSearch, debounceMs);
    });
    input.addEventListener("keydown", e => { if (!active) return; if (e.key === "Escape") { clearTimeout(timer); input.value = ""; runSearch(); } });
    moreBtn.addEventListener("click", appendMore);
    return { ensureLoaded, runSearch, setActive };
  }

  return { mount };
})();
