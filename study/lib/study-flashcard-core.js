// Logic thuần cho Flashcard (Active Recall): sinh thẻ từ 4 nguồn, lịch lặp 3 mức và xuất Anki .tsv.
const StudyFlashcardCore = (() => {
  const KEY = "study.hub.flashcards";
  const LETTERS = "ABCDEFGH";
  const EXAMS = [
    { code: "CBTTCK", title: "Cơ bản về chứng khoán và TTCK" },
    { code: "PL-CK-TTCK", title: "Pháp luật về chứng khoán và TTCK" },
    { code: "MG-DT-CK", title: "Môi giới và Tư vấn đầu tư CK" },
    { code: "PT-DT-CK", title: "Phân tích và đầu tư chứng khoán" },
    { code: "QLQ", title: "Quản lý quỹ và tài sản" },
    { code: "PS", title: "Chứng khoán phái sinh và TTCK phái sinh" },
    { code: "PT-BC-TC-DN", title: "Phân tích Báo cáo tài chính doanh nghiệp" },
    { code: "TVTC-BLPHCK", title: "Tư vấn Tài chính và Bảo lãnh phát hành CK" },
    { code: "CCHN-MGCK", title: "Chứng chỉ hành nghề Môi giới CK" },
    { code: "CCHN-QLQ", title: "Chứng chỉ hành nghề Quản lý quỹ" },
    { code: "CCHN-PTTC", title: "Chứng chỉ hành nghề Phân tích tài chính" }
  ];
  const SOURCES = [
    { id: "all", label: "Tất cả nguồn" },
    { id: "numbers", label: "Con số cần nhớ" },
    { id: "cornell", label: "Cornell Cues → Notes" },
    { id: "terms", label: "Thuật ngữ chuyên ngành" },
    { id: "bookmarks", label: "Câu đã đánh dấu" }
  ];

  function hashStr(s) {
    const t = String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
    let h1 = 0x811c9dc5, h2 = 5381;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2, 33) ^ c;
    }
    return (h1 >>> 0).toString(36) + "-" + (h2 >>> 0).toString(36) + "-" + t.length.toString(36);
  }

  const cardId = (code, source, front, back) => `${code}:${source}:${hashStr(front + "|" + back)}`;
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function maskTerm(note, answer) {
    const src = String(note || ""), ans = String(answer || "").trim();
    if (!src || !ans || ans.length < 2) return src;
    let out = src.replace(new RegExp(escRe(ans), "gi"), "＿＿＿");
    const nAns = norm(ans);
    if (!nAns || out !== src) return out;
    const chars = Array.from(out), map = [];
    for (let i = 0; i < chars.length; i++) {
      const nc = norm(chars[i]);
      if (nc) map.push({ idx: i, ch: nc });
      else if (/\s/.test(chars[i])) map.push({ idx: i, ch: " " });
    }
    const flat = map.map(x => x.ch).join(""), ranges = [];
    let pos = 0;
    while (pos < flat.length) {
      const hit = flat.indexOf(nAns, pos);
      if (hit < 0) break;
      ranges.push([map[hit].idx, map[hit + nAns.length - 1].idx + 1]);
      pos = hit + nAns.length;
    }
    if (!ranges.length) return out;
    let rebuilt = "", cur = 0;
    for (const [s, e] of ranges) {
      if (s < cur) continue;
      rebuilt += chars.slice(cur, s).join("") + "＿＿＿";
      cur = e;
    }
    return rebuilt + chars.slice(cur).join("");
  }

  function buildCards({ code, diagram, bank, bookmarks }) {
    const out = [], seen = new Set();
    const push = c => {
      if (!c.front || !c.back) return;
      const front = String(c.front).trim(), back = String(c.back).trim();
      if (!front || !back || seen.has(c.id)) return;
      seen.add(c.id);
      out.push({ ...c, front, back, topic: String(c.topic || "").trim(), badge: String(c.badge || "").trim(), extra: String(c.extra || "").trim() });
    };
    const d = diagram || {};
    for (const n of d.numbers || []) {
      if (!n || !n.meaning || !n.value) continue;
      const linkHref = n.q ? `${code}.html#browse&q=${encodeURIComponent(n.q)}` : "";
      push({ id: cardId(code, "numbers", n.meaning, n.value), code, source: "numbers", sourceLabel: "Con số cần nhớ", topic: n.topic || "", badge: n.kind || "Con số", front: n.meaning, back: n.value, extra: "", linkHref, linkLabel: linkHref ? "Xem câu gốc →" : "" });
    }
    for (const c of d.cornell || []) {
      if (!c) continue;
      const cues = Array.isArray(c.cues) ? c.cues : [], notes = Array.isArray(c.notes) ? c.notes : [];
      const sum = c.summary ? `Tóm tắt: ${c.summary}` : "";
      if (cues.length && cues.length === notes.length) {
        cues.forEach((cue, i) => push({ id: cardId(code, "cornell", cue, notes[i]), code, source: "cornell", sourceLabel: "Cornell Notes", topic: c.topic || "", badge: "Gợi nhớ", front: cue, back: notes[i], extra: sum }));
      } else if (cues.length && notes.length) {
        const f = cues.join("\n"), b = notes.join("\n");
        push({ id: cardId(code, "cornell", f, b), code, source: "cornell", sourceLabel: "Cornell Notes", topic: c.topic || "", badge: "Gợi nhớ", front: f, back: b, extra: sum });
      }
    }
    for (const t of d.trees || []) {
      for (const b of t?.branches || []) {
        const bName = String(b?.title || b?.name || "").trim();
        for (const it of b?.items || []) {
          if (!it || !it.name || !it.note) continue;
          const base = String(it.name).split("(")[0].trim();
          const front = maskTerm(it.note, base);
          push({ id: cardId(code, "terms", it.name, it.note), code, source: "terms", sourceLabel: "Thuật ngữ", topic: t.topic || t.label || "", badge: bName, front, back: String(it.name).trim(), extra: bName ? `Nhánh: ${bName}` : "" });
        }
      }
    }
    if (bookmarks && typeof bookmarks === "object" && Array.isArray(bank) && bank.length) {
      const qHashFn = typeof StudyProgress !== "undefined" ? StudyProgress.qHash : (q => hashStr(q && q.q));
      const lookup = new Map(bank.filter(q => q && q.q).map(q => [qHashFn(q), q]));
      for (const [qh, bm] of Object.entries(bookmarks)) {
        const q = lookup.get(qh);
        if (!q) continue;
        const opts = (q.options || []).map((o, i) => `${LETTERS[i] || i + 1}. ${o}`).join("\n");
        const front = opts ? `${q.q}\n${opts}` : q.q;
        const ansText = (q.options || [])[q.answer] || "";
        const back = `Đáp án ${LETTERS[q.answer] || ""}: ${ansText}` + (q.explain ? `\n\n${q.explain}` : "");
        const extra = bm?.note ? `Ghi chú của bạn: ${bm.note}` : "";
        push({ id: cardId(code, "bookmarks", qh, ""), code, source: "bookmarks", sourceLabel: "Câu đã đánh dấu", topic: q.topic || "", badge: "★ Đã lưu", front, back, extra, linkHref: `${code}.html#browse&q=${encodeURIComponent(qh)}`, linkLabel: "Xem trong ngân hàng đề →" });
      }
    }
    return out;
  }

  const addDays = (ts, n) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
  const isDue = (st, now = Date.now()) => !st || (Number(st.dueAt) || 0) <= now;

  function readState(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    try {
      const o = JSON.parse(storage?.getItem(KEY) || "null");
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch { return {}; }
  }

  function writeState(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    try {
      if (typeof StudyProgress !== "undefined" && storage === localStorage) return StudyProgress.writeRaw(KEY, state);
      storage?.setItem(KEY, JSON.stringify(state));
      return true;
    } catch { return false; }
  }

  // Đánh giá 3 mức: 1 = Quên (lặp ngay), 2 = Nhớ mờ (+1 ngày), 3 = Thuộc (+4 ngày, hoặc +10 ngày nếu đã thuộc và đến hạn).
  function rate(state, id, level, now = Date.now()) {
    const prev = state[id], seen = (Number(prev?.seen) || 0) + 1;
    let next;
    if (level === 1) next = { lvl: 0, dueAt: 0, seen };
    else if (level === 2) next = { lvl: 1, dueAt: addDays(now, 1), seen };
    else {
      const days = prev && prev.lvl === 2 && isDue(prev, now) ? 10 : 4;
      next = { lvl: 2, dueAt: addDays(now, days), seen };
    }
    return { ...state, [id]: next };
  }

  function filterCards(cards, { source = "all", topic = "", dueOnly = false, state = {}, now = Date.now() } = {}) {
    return cards.filter(c => {
      if (source !== "all" && c.source !== source) return false;
      if (topic && c.topic !== topic) return false;
      if (dueOnly) {
        const st = state[c.id];
        if (st && st.lvl === 2 && !isDue(st, now)) return false;
      }
      return true;
    });
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Escape &, <, > trước khi đổi xuống dòng thành <br> để nội dung có dấu so sánh (vd ROE > 15%) không vỡ HTML trong Anki.
  const escAnki = s => String(s ?? "").replace(/\t/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");
  const cleanTag = s => String(s ?? "").replace(/[\s\t]+/g, "_");

  function toAnkiTsv(cards) {
    return (cards || []).map(c => {
      const front = (c.topic ? `[${c.topic}]\n` : "") + c.front;
      const back = c.back + (c.extra ? `\n\n${c.extra}` : "");
      const tags = `webtool::${cleanTag(c.code)} ${cleanTag(c.source)}`;
      return `${escAnki(front)}\t${escAnki(back)}\t${tags}`;
    }).join("\n");
  }

  return { KEY, EXAMS, SOURCES, hashStr, cardId, maskTerm, buildCards, isDue, readState, writeState, rate, filterCards, shuffle, toAnkiTsv };
})();