// Roadmap trạng thái, sắp xếp thẻ, ghim môn, chế độ gọn/đầy đủ, chip phụ trên thẻ môn (trang Ôn tập).
const StudyHubNav = (() => {
  const SORT_KEY = "study.hub.sort", PINS_KEY = "study.hub.pins", DENSITY_KEY = "study.hub.density";
  const S = StudyHubStats;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function readPins() {
    try {
      const a = JSON.parse(localStorage.getItem(PINS_KEY));
      return Array.isArray(a) ? a.filter(x => typeof x === "string") : [];
    } catch { return []; }
  }

  function togglePin(code) {
    const cur = readPins();
    const idx = cur.indexOf(code);
    if (idx >= 0) cur.splice(idx, 1);
    else cur.push(code);
    try { localStorage.setItem(PINS_KEY, JSON.stringify(cur)); } catch { /* ignore */ }
    return cur;
  }

  function readDensity() {
    try { return localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "full"; } catch { return "full"; }
  }

  function applyDensity(mode, btn) {
    const compact = mode === "compact";
    const cards = document.getElementById("cards");
    if (cards) cards.classList.toggle("is-compact", compact);
    if (btn) {
      btn.textContent = compact ? "▤ Đầy đủ" : "☰ Gọn";
      btn.setAttribute("aria-pressed", String(compact));
      btn.title = compact ? "Chuyển sang hiển thị đầy đủ" : "Thu gọn thẻ môn học";
    }
  }

  function readPaths() {
    return [...document.querySelectorAll(".rm-row")].map((row, i) => ({
      id: String(i),
      label: row.querySelector(".rm-title")?.textContent.trim() || `Lộ trình ${i + 1}`,
      codes: [...row.querySelectorAll(".rm-steps > .rm-step")].map(b => b.dataset.jump)
    }));
  }

  function paintRoadmap(items, target) {
    const byCode = new Map(items.map(s => [s.code, s]));
    document.querySelectorAll(".rm-step[data-jump]").forEach(btn => {
      const s = byCode.get(btn.dataset.jump), st = S.roadmapStatus(s, target);
      btn.dataset.status = st;
      btn.title = st === "done" ? `Đã đạt: điểm TB 3 lần gần nhất ${s.avg3} ≥ ${target}`
        : st === "wip" ? (s.attempts ? `Đang học: điểm TB ${s.avg3} < mục tiêu ${target}` : "Đang học (chưa có điểm thi)") : "Chưa học";
    });
    document.querySelectorAll(".rm-row").forEach(row => {
      const steps = [...row.querySelectorAll(".rm-steps > .rm-step")];
      const done = steps.filter(b => b.dataset.status === "done").length;
      let tag = row.querySelector(".rm-prog");
      if (!tag) { tag = el("span", "rm-prog"); row.querySelector(".rm-title").after(tag); }
      tag.textContent = `${done}/${steps.length} đạt`;
    });
  }

  function paintPins(items, onChange) {
    const pinSet = new Set(readPins());
    for (const s of items) {
      const head = document.querySelector(`#card-${s.code} .card-head`);
      if (!head) continue;
      let btn = head.querySelector(".pin-btn");
      if (!btn) {
        btn = el("button", "pin-btn", "📌");
        btn.type = "button";
        btn.onclick = () => { togglePin(s.code); onChange(); };
        head.append(btn);
      }
      const on = pinSet.has(s.code);
      btn.classList.toggle("is-pinned", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "Bỏ ghim môn này" : "Ghim môn lên đầu danh sách";
    }
  }

  function paintChips(items) {
    for (const s of items) {
      const chips = document.querySelector(`#card-${s.code} .chips`);
      if (!chips) continue;
      chips.querySelectorAll(".chip-extra").forEach(n => n.remove());
      const dueToday = s.wrong.due + s.reinforce.due;
      if (dueToday) {
        const aDue = el("a", "chip-extra chip-due", `Hôm nay cần ôn ${dueToday} câu`);
        aDue.href = `study/review.html?mode=wrong&code=${encodeURIComponent(s.code)}`;
        chips.append(aDue);
      }
      if (s.reinforce.n) chips.append(el("span", "chip-extra", `🔁 ${s.reinforce.n} củng cố`));
      if (s.bookmarks) {
        const a = el("a", "chip-extra chip-star", `★ ${s.bookmarks} đã lưu`);
        a.href = `study/review.html?mode=bookmark&code=${encodeURIComponent(s.code)}`;
        chips.append(a);
      }
    }
  }

  function sortCards(items, mode) {
    const host = document.getElementById("cards");
    if (!host) return;
    const pinnedTail = [...host.querySelectorAll(".card:not([data-slug])")];
    for (const s of S.sortItems(items, mode, readPins())) {
      const card = document.getElementById(`card-${s.code}`);
      if (card) host.append(card);
    }
    for (const c of pinnedTail) host.append(c);
  }

  function currentSort() {
    try { return localStorage.getItem(SORT_KEY) || "default"; } catch { return "default"; }
  }

  let rerenderCb = () => {};
  function init(onChange) {
    rerenderCb = onChange;
    const sel = document.getElementById("sort");
    if (sel) {
      sel.value = currentSort();
      if (sel.value !== currentSort()) sel.value = "default";
      sel.addEventListener("change", () => {
        try { localStorage.setItem(SORT_KEY, sel.value); } catch { /* ignore */ }
        onChange();
      });
    }
    const densBtn = document.getElementById("btn-density");
    applyDensity(readDensity(), densBtn);
    if (densBtn) {
      densBtn.addEventListener("click", () => {
        const next = readDensity() === "compact" ? "full" : "compact";
        try { localStorage.setItem(DENSITY_KEY, next); } catch { /* ignore */ }
        applyDensity(next, densBtn);
      });
    }
  }

  function update(items, target) {
    document.querySelectorAll("#cards .card").forEach((c, i) => { if (!c.dataset.ord) c.dataset.ord = String(i); });
    const ordered = items.map(s => ({ ...s, ord: Number(document.getElementById(`card-${s.code}`)?.dataset.ord) || 0 }));
    paintRoadmap(items, target);
    paintPins(items, rerenderCb);
    paintChips(items);
    sortCards(ordered, currentSort());
    applyDensity(readDensity(), document.getElementById("btn-density"));
  }

  return { readPaths, readPins, readDensity, init, update };
})();
