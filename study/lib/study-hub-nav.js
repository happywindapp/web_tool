// Roadmap trạng thái, sắp xếp thẻ, chip phụ trên thẻ môn (trang Ôn tập).
const StudyHubNav = (() => {
  const SORT_KEY = "study.hub.sort";
  const S = StudyHubStats;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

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
    for (const s of S.sortItems(items, mode)) {
      const card = document.getElementById(`card-${s.code}`);
      if (card) host.append(card);
    }
    for (const c of pinnedTail) host.append(c);
  }

  function currentSort() {
    try { return localStorage.getItem(SORT_KEY) || "default"; } catch { return "default"; }
  }

  function init(onChange) {
    const sel = document.getElementById("sort");
    if (!sel) return;
    sel.value = currentSort();
    if (sel.value !== currentSort()) sel.value = "default";
    sel.addEventListener("change", () => {
      try { localStorage.setItem(SORT_KEY, sel.value); } catch { /* ignore */ }
      onChange();
    });
  }

  function update(items, target) {
    document.querySelectorAll("#cards .card").forEach((c, i) => { if (!c.dataset.ord) c.dataset.ord = String(i); });
    const ordered = items.map(s => ({ ...s, ord: Number(document.getElementById(`card-${s.code}`)?.dataset.ord) || 0 }));
    paintRoadmap(items, target);
    paintChips(items);
    sortCards(ordered, currentSort());
  }

  return { readPaths, init, update };
})();
