// Logic thuần cho Game #12 (Lật thẻ con số): chọn cặp không trùng value/meaning, trộn đủ kind.
const GameNumberFlipLogic = (() => {
  const MIN_PAIRS = 4, MOBILE_PAIRS = 6, DESKTOP_PAIRS = 8, MAX_MEANING_LEN = 90;
  const KIND_ORDER = ["pct", "time", "money", "count"];
  const KIND_LABEL = { pct: "%", time: "Thời hạn", money: "Tiền", count: "Số lượng" };

  const normText = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();
  const normValue = v => typeof GameRegistry !== "undefined" ? GameRegistry.normNumValue(v) : String(v ?? "").replace(/\s+/g, "").toLowerCase();
  const normMeaning = m => String(m ?? "").trim().replace(/\s+/g, " ").toLowerCase();

  function truncateMeaning(text, limit = MAX_MEANING_LEN) {
    const s = String(text || "").trim();
    return s.length > limit ? s.slice(0, limit).trimEnd() + "…" : s;
  }

  function pickPairs(numbers, opts, rng) {
    const valid = (numbers || []).filter(x => x && normValue(x.value) && normMeaning(x.meaning));
    const target = opts?.targetPairs || DESKTOP_PAIRS;
    const tq = normText(opts?.topic);
    let pool = valid;
    if (tq) {
      const sub = valid.filter(x => normText(x.topic).includes(tq));
      const uniqSub = new Set(sub.map(x => normValue(x.value))).size;
      if (uniqSub >= MIN_PAIRS) pool = sub;
    }

    const byKind = new Map();
    for (const k of KIND_ORDER) byKind.set(k, []);
    const other = [];
    for (const item of pool) {
      if (byKind.has(item.kind)) byKind.get(item.kind).push(item);
      else other.push(item);
    }
    const queues = [];
    for (const k of KIND_ORDER) {
      const arr = byKind.get(k);
      if (arr.length) queues.push(rng.shuffle(arr));
    }
    if (other.length) queues.push(rng.shuffle(other));

    const picked = [], usedVal = new Set(), usedMeaning = new Set();
    let progress = true;
    while (picked.length < target && progress) {
      progress = false;
      for (const q of queues) {
        if (picked.length >= target) break;
        while (q.length) {
          const cand = q.shift();
          const nv = normValue(cand.value);
          const nm = normMeaning(cand.meaning);
          if (usedVal.has(nv) || usedMeaning.has(nm)) continue;
          usedVal.add(nv);
          usedMeaning.add(nm);
          picked.push(cand);
          progress = true;
          break;
        }
      }
    }
    return picked;
  }

  function buildDeck(numbers, opts, rng) {
    const pairs = pickPairs(numbers, opts, rng);
    const cards = [];
    pairs.forEach((p, idx) => {
      const pid = "p-" + (idx + 1);
      cards.push({
        id: pid + "-v", pairId: pid, side: "value",
        text: String(p.value).trim(), shortText: String(p.value).trim(),
        truncated: false, kind: p.kind || "", topic: p.topic || "", q: p.kw || p.q || ""
      });
      const fullM = String(p.meaning).trim();
      const shortM = truncateMeaning(fullM);
      cards.push({
        id: pid + "-m", pairId: pid, side: "meaning",
        text: fullM, shortText: shortM,
        truncated: shortM !== fullM, kind: p.kind || "", topic: p.topic || "", q: p.kw || p.q || ""
      });
    });
    return { pairs, cards: rng.shuffle(cards) };
  }

  return { MIN_PAIRS, MOBILE_PAIRS, DESKTOP_PAIRS, MAX_MEANING_LEN, KIND_LABEL, normValue, truncateMeaning, pickPairs, buildDeck };
})();
