// Phiên ôn câu sai toàn cục: thanh lọc môn/chủ đề/số câu/chưa đến hạn, gộp câu trùng giữa các môn và ghi kết quả về từng môn.
const ReviewWrong = (() => {
  const { el, readWrongOrHistory, answerKey } = ReviewCommon, SP = StudyProgress;
  let root, queue = [], idx = 0, right = 0, cleared = 0, countedSession = false, params, nextBtn = null, keysOn = false;

  function splitByAnswer({ k, entries }, banks) {
    const groups = new Map();
    for (const e of entries) {
      const code = ReviewCommon.codeOf(e.slug), q = banks[code]?.get(k);
      if (!q) continue;
      const a = answerKey(q), g = groups.get(a);
      if (g) { g.entries.push(e); g.codes.push(code); } else groups.set(a, { k, q, entries: [e], codes: [code], kind: e.kind, miss: e.miss, unsure: e.unsure });
    }
    return [...groups.values()];
  }

  async function buildQueue({ code, all, n, topic }) {
    const now = Date.now(), byKey = new Map(), slugCounts = new Map();
    const add = (k, e) => { if (byKey.has(k)) byKey.get(k).push(e); else byKey.set(k, [e]); };
    const allSlugs = ReviewCommon.slugsWithData();
    for (const slug of allSlugs) {
      const wkey = `study.${slug}.wrong`, wmap = readWrongOrHistory(slug, now), srs = SP.readSrs(wkey);
      let cnt = 0;
      for (const [k, v] of Object.entries(wmap)) if (v && v.miss > 0 && (all || SP.isDue(v, now))) { cnt++; if (!code || slug === code.toLowerCase()) add(k, { slug, kind: "wrong", miss: v.unsure ? 0 : v.miss, unsure: Boolean(v.unsure) }); }
      for (const [k, v] of Object.entries(srs)) if (!wmap[k] && (all || (v.dueAt || 0) <= now)) { cnt++; if (!code || slug === code.toLowerCase()) add(k, { slug, kind: "srs", miss: 0 }); }
      if (cnt > 0 || (code && slug === code.toLowerCase())) slugCounts.set(slug, cnt);
    }
    const items = [...byKey].map(([k, entries]) => { entries.sort((a, b) => b.miss - a.miss); return { k, entries, miss: entries[0].miss }; });
    items.sort((a, b) => (b.miss - a.miss) || (Math.random() - 0.5));
    const loadList = topic ? items : items.slice(0, n);
    const banks = {};
    await Promise.all([...new Set(loadList.flatMap(i => i.entries.map(e => ReviewCommon.codeOf(e.slug))))].map(async c => { banks[c] = await ReviewCommon.loadBank(c); }));
    const expanded = loadList.flatMap(i => splitByAnswer(i, banks));
    const topics = [...new Set(expanded.map(x => x.q?.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = topic ? expanded.filter(x => x.q?.topic === topic).slice(0, n) : expanded;
    return { queue: filtered, total: items.length, slugCounts, topics };
  }

  function applyEntry(k, e, ok, now, unsure) {
    const wkey = `study.${e.slug}.wrong`, map = readWrongOrHistory(e.slug, now);
    const res = e.kind === "srs" ? SP.answerReinforce(wkey, k, ok, now, unsure) : null;
    if (!ok) { SP.bump(map, k, false, now); SP.saveWrongMap(wkey, map); return { msg: "✗ Sai — câu quay lại danh sách cần ôn." }; }
    if (e.kind === "srs") {
      if (res === "again") return { msg: "🤔 Đã ghi là chưa chắc — hẹn củng cố lại, chưa tính lần này." };
      if (res === "done") return { done: true, msg: "✓ Hoàn tất vòng củng cố." };
      return { msg: res === "next" ? `✓ Đúng — hẹn củng cố lần cuối sau ${SP.REINFORCE_DAYS[1]} ngày.` : "✓ Đúng (chưa đến hạn củng cố)." };
    }
    const before = map[k]?.streak || 0, due = SP.isDue(map[k], now), done = SP.bump(map, k, true, now, unsure);
    SP.saveWrongMap(wkey, map);
    if (unsure) return { msg: due ? "🤔 Đã ghi là chưa chắc — hẹn ôn lại, chưa tính lần này." : "🤔 Đã ghi là chưa chắc — giữ nguyên lịch ôn đang có." };
    if (done) return { done, msg: `✓ Đã khắc phục! Hẹn củng cố sau ${SP.REINFORCE_DAYS[0]} ngày.` };
    return { msg: (map[k]?.streak || 0) > before ? "✓ Đúng lần 1/2 — hẹn ôn lại từ ngày mai." : "✓ Đúng (câu chưa đến hạn nên chưa tính)." };
  }

  function apply(it, ok) {
    const now = Date.now();
    const entrySlugs = new Set(it.entries.map(e => e.slug));
    it.before = it.entries.map(e => { const wkey = `study.${e.slug}.wrong`; return { wrong: readWrongOrHistory(e.slug, now)[it.k], srs: SP.readSrs(wkey)[it.k] }; });
    it.syncedBefore = [];
    if (typeof StudyCrossSync !== "undefined" && !StudyCrossSync.isAmbiguous(it.k)) {
      for (const slug of ReviewCommon.slugsWithData()) {
        if (entrySlugs.has(slug)) continue;
        const wk = `study.${slug}.wrong`, wm = SP.readWrongMap(wk), sr = SP.readSrs(wk);
        const wv = wm && wm[it.k], sv = sr[it.k];
        if ((wv && Number(wv.miss) > 0) || sv) {
          it.syncedBefore.push({ slug, hasWrongKey: wm !== null, wrong: wv ? { ...wv } : undefined, srs: sv ? { ...sv } : undefined });
        }
      }
    }
    const results = it.entries.map(e => applyEntry(it.k, e, ok, now));
    if (typeof StudyCrossSync !== "undefined") StudyCrossSync.propagate("", [{ k: it.k, ok, unsure: false }], now, [...entrySlugs]);
    StudySeen.record([{ k: it.k, ok }], now);
    StudyActivity.record({ ts: now, attempts: countedSession ? 0 : 1, answered: 1 });
    countedSession = true;
    it.done = results.some(r => r.done);
    if (it.done) cleared++;
    return results[0].msg;
  }

  function markGuess(it) {
    const now = Date.now();
    const entrySlugs = new Set(it.entries.map(e => e.slug));
    it.entries.forEach((e, i) => SP.restoreEntry(`study.${e.slug}.wrong`, it.k, it.before[i]));
    for (const s of (it.syncedBefore || [])) {
      const wk = `study.${s.slug}.wrong`;
      if (s.hasWrongKey || s.wrong) SP.restoreEntry(wk, it.k, s);
      else {
        const smap = SP.readSrs(wk);
        if (s.srs) smap[it.k] = s.srs; else delete smap[it.k];
        if (Object.keys(smap).length) SP.writeRaw(wk, smap);
        else try { localStorage.removeItem(SP.srsKey(wk)); } catch { /* ignore */ }
      }
    }
    const results = it.entries.map(e => applyEntry(it.k, e, true, now, true));
    if (typeof StudyCrossSync !== "undefined") StudyCrossSync.propagate("", [{ k: it.k, ok: true, unsure: true }], now, [...entrySlugs]);
    StudySeen.record([{ k: it.k, ok: true, unsure: true }], now);
    if (it.done) { it.done = false; cleared--; }
    return results[0].msg;
  }

  function syncUrl(p) {
    const qs = new URLSearchParams({ mode: "wrong" });
    if (p.code) qs.set("code", p.code);
    if (p.all) qs.set("all", "1");
    if (p.n && p.n !== 30) qs.set("n", String(p.n));
    if (p.topic) qs.set("topic", p.topic);
    try { history.replaceState(null, "", "?" + qs.toString()); } catch { /* file:// */ }
  }

  function makeToolbar(meta) {
    const bar = el("div", "bm-bar no-print");
    const selCode = el("select"), selTopic = el("select"), selN = el("select");
    selCode.setAttribute("aria-label", "Lọc theo môn");
    selCode.append(new Option("Tất cả môn", ""), ...[...meta.slugCounts.entries()].map(([s, c]) => new Option(`${ReviewCommon.codeOf(s)} (${c})`, ReviewCommon.codeOf(s))));
    selCode.value = params.code || "";
    selTopic.setAttribute("aria-label", "Lọc theo chủ đề");
    selTopic.append(new Option("Tất cả chủ đề", ""), ...meta.topics.map(t => new Option(t, t)));
    selTopic.value = params.topic || "";
    selTopic.hidden = meta.topics.length < 2;
    selN.setAttribute("aria-label", "Số câu mỗi phiên");
    [15, 30, 50, 100].forEach(v => selN.append(new Option(`${v} câu`, String(v))));
    selN.value = String([15, 30, 50, 100].includes(params.n) ? params.n : 30);
    const lblAll = el("label", "rw-chk"), chkAll = el("input");
    chkAll.type = "checkbox"; chkAll.checked = Boolean(params.all);
    lblAll.append(chkAll, " Gồm cả câu chưa đến hạn");
    const applyFilter = () => {
      if (idx > 0 && idx < queue.length && !confirm("Đang dở phiên ôn, đổi bộ lọc để bắt đầu lượt mới?")) {
        selCode.value = params.code || ""; selTopic.value = params.topic || ""; selN.value = String(params.n); chkAll.checked = Boolean(params.all); return;
      }
      const next = { code: selCode.value, topic: selCode.value === (params.code || "") ? selTopic.value : "", n: Number(selN.value) || 30, all: chkAll.checked };
      syncUrl(next);
      start(root, next);
    };
    selCode.onchange = selTopic.onchange = selN.onchange = chkAll.onchange = applyFilter;
    bar.append(selCode, selTopic, selN, lblAll);
    return bar;
  }

  let toolbarEl = null;

  function show() {
    if (idx >= queue.length) return summary();
    const it = queue[idx], q = it.q;
    const card = el("div", "card"), head = el("div", "q-head");
    head.append(el("span", "q-no", `Câu ${idx + 1}/${queue.length}`), ...it.codes.map(c => el("span", "chip", c)), el("span", "chip", q.topic || ""),
      el("span", "tag " + (it.kind === "wrong" ? "fail" : "muted"), it.kind !== "wrong" ? "Củng cố" : it.unsure ? "Chưa chắc" : `Sai ${it.miss}×`));
    head.append(StudyBookmarks.button(it.entries[0].slug, q));
    card.append(head, el("p", "q-text", q.q));
    const feedback = el("div", "feedback");
    nextBtn = el("button", "main lg", idx + 1 >= queue.length ? "Xem kết quả" : "Câu tiếp →");
    nextBtn.hidden = true; nextBtn.onclick = () => { idx++; show(); };
    const order = [...q.options.keys()];
    const box = ReviewCommon.optionsList(q, o => {
      const ok = o === q.answer;
      if (ok) right++;
      ReviewCommon.reveal(box, q, o);
      feedback.className = "feedback " + (ok ? "ok" : "bad");
      feedback.textContent = apply(it, ok);
      const ex = ReviewCommon.explainBox(q), guess = el("button", "guess-btn", "🤔 Mình đoán thôi");
      guess.type = "button"; guess.title = "Hẹn ôn lại câu này, lần này chưa tính là đúng (phím U)";
      guess.onclick = () => { feedback.textContent = markGuess(it); guess.disabled = true; nextBtn.focus(); };
      const fc = q.topic ? Object.assign(el("a", "fc-link no-print", "Xem sơ đồ chủ đề →"), { href: `${it.codes[0]}-flowchart.html#topic=${encodeURIComponent(q.topic)}` }) : null;
      card.append(...[feedback, ex, fc, ok ? guess : null, nextBtn].filter(Boolean));
      nextBtn.hidden = false; nextBtn.focus();
    }, ReviewCommon.keepOrder(q) ? order : ReviewCommon.shuffle(order));
    card.append(box, el("p", "muted kb-hint", "Phím 1, 2, 3… hoặc A, B, C… chọn đáp án; Enter hoặc → sang câu tiếp."));
    root.replaceChildren(...[toolbarEl, card].filter(Boolean));
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.("input,select,textarea")) return;
    if (e.key === "ArrowRight") { if (nextBtn?.isConnected && !nextBtn.hidden) nextBtn.click(); return; }
    if (e.key.length !== 1) return;
    const k = e.key.toUpperCase();
    if (k === "U") { root.querySelector(".guess-btn:not(:disabled)")?.click(); return; }
    const i = /[1-6]/.test(k) ? +k - 1 : ReviewCommon.LETTERS.indexOf(k);
    root.querySelectorAll("button.opt:not(:disabled)")[i]?.click();
  }

  function summary() {
    const card = el("div", "card");
    card.append(el("h2", "", "Kết thúc phiên ôn"), el("p", "", `Đúng ${right}/${queue.length} câu · khắc phục/hoàn tất ${cleared} câu.`));
    const again = el("button", "main lg", "Ôn tiếp"), home = el("a", "btn lg", "← Về trang Ôn tập");
    again.onclick = () => start(root, params); home.href = "../study.html";
    card.append(el("div", "actions"));
    card.lastChild.append(again, home);
    root.replaceChildren(...[toolbarEl, card].filter(Boolean));
  }

  async function start(rootEl, p) {
    root = rootEl; params = { code: p.code || "", all: Boolean(p.all), n: p.n || 30, topic: p.topic || "" };
    idx = right = cleared = 0; countedSession = false;
    if (!keysOn) { keysOn = true; document.addEventListener("keydown", onKey); }
    root.replaceChildren(el("p", "muted", "Đang tải câu hỏi cần ôn…"));
    const r = await buildQueue(params);
    queue = r.queue;
    toolbarEl = makeToolbar(r);
    if (!queue.length) {
      const card = el("div", "card");
      card.append(el("h2", "", "🎉 Không có câu nào đến hạn ôn"), el("p", "muted", "Làm thêm đề thi, đổi bộ lọc bên trên hoặc quay lại vào ngày mai."));
      const acts = el("div", "actions");
      if (!params.all) {
        const allBtn = el("button", "lg", "Vẫn ôn cả câu chưa đến hạn");
        allBtn.onclick = () => { const next = { ...params, all: true }; syncUrl(next); start(root, next); };
        acts.append(allBtn);
      }
      const home = el("a", "btn lg", "← Về trang Ôn tập"); home.href = "../study.html";
      acts.append(home); card.append(acts);
      root.replaceChildren(toolbarEl, card);
      return;
    }
    show();
  }

  return { start, buildQueue, apply, markGuess };
})();
