// Tìm kiếm câu hỏi trên toàn bộ ngân hàng đề (nạp lười *-bank.js theo data-code).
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

  function search(index, query) {
    const nq = norm(query);
    if (nq.length < 2) return [];
    const words = nq.split(/\s+/).filter(Boolean);
    return words.length ? index.filter(it => words.every(w => it.hay.includes(w))) : [];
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
    return Promise.all(codes.map(code => loadOneBank(code).then(r => {
      done++;
      onProgress(done, total);
      return r;
    }))).then(results => {
      const banks = {}, failed = [];
      for (const r of results) {
        if (r.ok) banks[r.code] = window.STUDY_DATA[r.code].bank;
        else failed.push(r.code);
      }
      return { banks, failed };
    });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function renderItem(item, rawQuery) {
    const card = el("article", "gs-item");
    const meta = el("div", "gs-meta");
    if (item.topic) meta.append(el("span", "gs-topic", item.topic));
    const chips = el("div", "gs-chips");
    const qParam = encodeURIComponent(rawQuery);
    for (const code of item.codes) {
      const a = el("a", "btn gs-chip", code);
      a.href = `study/${code}.html#browse&q=${qParam}`;
      chips.append(a);
    }
    meta.append(chips);
    card.append(meta, el("div", "gs-q", item.q));

    const act = el("div", "gs-act");
    const toggle = el("button", "btn gs-toggle", "Hiện đáp án");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    act.append(toggle);
    if (typeof StudyBookmarks !== "undefined") act.append(StudyBookmarks.button(item.codes[0].toLowerCase(), { q: item.q }));

    const ans = el("div", "gs-ans");
    ans.hidden = true;
    const valid = Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length;
    ans.append(el("div", "gs-ans-ok", valid
      ? `Đáp án đúng: ${String.fromCharCode(65 + item.answer)}. ${item.options[item.answer]}`
      : "Chưa có đáp án."));
    if (item.explain) ans.append(el("div", "gs-ans-exp", item.explain));

    toggle.addEventListener("click", () => {
      const open = ans.hidden;
      ans.hidden = !open;
      toggle.textContent = open ? "Ẩn đáp án" : "Hiện đáp án";
      toggle.setAttribute("aria-expanded", String(open));
    });

    card.append(act, ans);
    return card;
  }

  function mount(cfg) {
    const { input, status, errorBox, panel, summary, list, moreBtn, codes } = cfg;
    const pageSize = cfg.pageSize || 50;
    const debounceMs = cfg.debounceMs == null ? 200 : cfg.debounceMs;
    let index = null, loadPromise = null, matches = [], shown = 0, activeQuery = "", timer = 0;

    function resetView() {
      panel.hidden = moreBtn.hidden = true;
      list.replaceChildren();
      matches = [];
      shown = 0;
    }

    function appendMore() {
      const next = matches.slice(shown, shown + pageSize);
      const frag = document.createDocumentFragment();
      for (const item of next) frag.append(renderItem(item, activeQuery));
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
        if (index) {
          status.textContent = raw ? "Nhập ít nhất 2 ký tự để tìm kiếm." : "";
          status.hidden = !raw;
        }
        return;
      }
      if (!index) { ensureLoaded(); return; }
      activeQuery = raw;
      matches = search(index, raw);
      shown = 0;
      list.replaceChildren();
      panel.hidden = false;
      status.hidden = true;
      summary.textContent = matches.length
        ? `Tìm thấy ${matches.length} câu khớp (trong ${index.length} câu duy nhất)`
        : `Không tìm thấy câu hỏi nào khớp với "${raw}".`;
      appendMore();
    }

    function ensureLoaded() {
      if (index) return Promise.resolve(index);
      if (loadPromise) return loadPromise;
      status.hidden = false;
      loadPromise = loadBanks(codes, (done, total) => {
        status.textContent = `Đang tải dữ liệu ${done}/${total} đề…`;
      }).then(({ banks, failed }) => {
        index = buildIndex(banks);
        const okCount = codes.length - failed.length;
        if (failed.length) {
          errorBox.textContent = `Không tải được dữ liệu đề: ${failed.join(", ")}. Vẫn tìm trên ${okCount}/${codes.length} đề còn lại.`;
          errorBox.hidden = false;
        } else {
          errorBox.hidden = true;
        }
        if (norm(input.value).length >= 2) runSearch();
        else { status.textContent = `Đã sẵn sàng ${index.length} câu hỏi từ ${okCount}/${codes.length} đề.`; status.hidden = false; }
        return index;
      });
      return loadPromise;
    }

    input.addEventListener("focus", () => { ensureLoaded(); });
    input.addEventListener("input", () => {
      ensureLoaded();
      clearTimeout(timer);
      if (!input.value.trim()) runSearch();
      else timer = setTimeout(runSearch, debounceMs);
    });
    input.addEventListener("keydown", e => { if (e.key === "Escape") { clearTimeout(timer); input.value = ""; runSearch(); } });
    moreBtn.addEventListener("click", appendMore);
    return { ensureLoaded, runSearch };
  }

  return { norm, buildIndex, search, mount };
})();
