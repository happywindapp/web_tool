// Danh sách chủ thể chung và hàm lọc thẻ cho game #3 Phân làn.
const GameSwimlaneActors = (() => {
  const MIN_CARDS = 8, ROUND_CARDS = 12, MAX_LANES = 5;
  const GENERIC_STEMS = ["cau nao", "phat bieu nao", "dieu nao", "nhan dinh nao", "chon cau"];
  // Thẻ user loại khi duyệt mẫu 2026-12-13: đáp án là hành động/tình huống/loại rủi ro, hoặc theo luật cũ mâu thuẫn thẻ khác.
  const EXCLUDED_HASHES = new Set([
    "1fyo382-1dgtmpc-2m", "d3b6ov-qjdkbl-1w", "1i6xy7b-1gsd9wh-3u",
    "1u8m4s8-1hgsnee-2b", "1l1o4z9-1p6mi0h-2p", "7kgef8-ggotae-1e"
  ]);
  // Cùng luật phủ định với game #5: câu "KHÔNG…" đưa vào làn sẽ gắn chủ thể với việc nó không làm.
  const NEG_RE = /(?:^|[^\p{L}])(không đúng|sai|ngoại trừ|không phải)(?:$|[^\p{L}])/iu;
  const CAPS_KHONG = /(?:^|[^\p{L}])KHÔNG(?:$|[^\p{L}])/u;

  const ACTORS = [
    { key: "ubck", name: "UBCKNN", aliases: ["chu tich uy ban chung khoan nha nuoc", "uy ban chung khoan nha nuoc", "uy ban chung khoan", "chu tich ubcknn", "ubcknn", "ubck"] },
    { key: "btc", name: "Bộ Tài chính", aliases: ["bo truong bo tai chinh", "bo tai chinh", "btc"] },
    { key: "ttcp", name: "Thủ tướng CP", aliases: ["thu tuong chinh phu", "thu tuong cp"] },
    { key: "cp", name: "Chính phủ", aliases: ["chinh phu"] },
    { key: "sgdc", name: "Sở GDCK", aliases: ["so giao dich chung khoan viet nam", "so giao dich chung khoan tp hcm", "so giao dich chung khoan ha noi", "so giao dich chung khoan", "so gdck vn", "so gdck hnx", "so gdck", "vnx", "hose", "hsx", "hnx"] },
    { key: "vsdc", name: "VSDC", aliases: ["tong cong ty luu ky va bu tru chung khoan viet nam", "tong cong ty luu ky va bu tru chung khoan", "trung tam luu ky chung khoan viet nam", "trung tam luu ky chung khoan", "trung tam luu ky", "vsdc", "vsd"] },
    { key: "nhtt", name: "NH Thanh toán", aliases: ["ngan hang thanh toan", "nh thanh toan", "nhtt"] },
    { key: "ctck", name: "CTCK", aliases: ["cong ty chung khoan", "ctck", "thanh vien giao dich", "thanh vien luu ky", "thanh vien bu tru", "tvgd", "tvlk", "tvbt", "nguoi hanh nghe chung khoan", "nguoi hanh nghe", "nhan vien moi gioi"] },
    { key: "nhgs", name: "NH Giám sát", aliases: ["ngan hang giam sat", "nh giam sat"] },
    { key: "nhlk", name: "NH Lưu ký", aliases: ["ngan hang luu ky"] },
    { key: "ctqlq", name: "Công ty QLQ", aliases: ["cong ty quan ly quy dau tu chung khoan", "cong ty quan ly quy", "cong ty qlq", "ctqlq", "cty qlq"] },
    { key: "bddq", name: "Ban đại diện quỹ", aliases: ["ban dai dien quy dau tu", "ban dai dien quy", "bddq"] },
    { key: "dhndt", name: "ĐH Nhà đầu tư", aliases: ["dai hoi nha dau tu", "dh nha dau tu", "dhndt"] },
    { key: "tcph", name: "Tổ chức phát hành", aliases: ["to chuc phat hanh", "tcph", "cong ty dai chung", "doanh nghiep phat hanh"] },
    { key: "blph", name: "Tổ chức BLPH", aliases: ["to chuc bao lanh phat hanh", "nha bao lanh phat hanh", "to hop bao lanh phat hanh", "to hop blph", "to chuc tu van phat hanh"] },
    { key: "ktdl", name: "Kiểm toán độc lập", aliases: ["to chuc kiem toan duoc chap thuan", "cong ty kiem toan doc lap", "kiem toan doc lap", "kiem toan vien doc lap", "kiem toan vien", "cong ty kiem toan"] },
    { key: "ndt", name: "Nhà đầu tư", aliases: ["nha dau tu chung khoan chuyen nghiep", "nha dau tu chien luoc", "nha dau tu ca nhan", "nha dau tu to chuc", "nha dau tu nuoc ngoai", "nha dau tu", "ndt"] },
    { key: "pt", name: "Chuyên viên PT", aliases: ["chuyen vien phan tich", "nha phan tich", "bo phan phan tich", "chuyen vien pt"] },
    { key: "hdqt", name: "HĐQT / Ban GĐ", aliases: ["hoi dong quan tri", "hdqt", "tong giam doc", "ban giam doc"] },
    { key: "ktdn", name: "Kế toán DN", aliases: ["ke toan truong", "ke toan doanh nghiep", "ke toan dn"] }
  ];

  const ACTOR_MAP = new Map(ACTORS.map(a => [a.key, a]));

  const norm = s => String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();

  const FLAT = [];
  for (const a of ACTORS) {
    for (const al of a.aliases) {
      const na = norm(al);
      if (na) FLAT.push({ key: a.key, alias: na, len: na.length });
    }
  }
  FLAT.sort((a, b) => b.len - a.len);

  function matchActors(text, strictAnswer = false) {
    const n = norm(text);
    if (!n) return [];
    let s = " " + n + " ";
    const found = [], seen = new Set();
    let matchedLen = 0;
    for (const it of FLAT) {
      const pat = " " + it.alias + " ";
      if (s.includes(pat)) {
        if (!seen.has(it.key)) { seen.add(it.key); found.push(it.key); }
        matchedLen += it.len;
        s = s.split(pat).join(" _ ");
      }
    }
    if (strictAnswer && found.length === 1 && matchedLen / n.length < 0.65) return [];
    return found;
  }

  function matchBankQuestion(q, qHashFn) {
    if (!q || q.fixed || !Array.isArray(q.options)) return null;
    if (typeof qHashFn === "function" && EXCLUDED_HASHES.has(qHashFn(q))) return null;
    const stem = String(q.q || "").trim();
    if (stem.length < 20 || stem.length > 220) return null;
    const nStem = norm(stem);
    if (GENERIC_STEMS.some(g => nStem.includes(g))) return null;
    if (NEG_RE.test(stem) || CAPS_KHONG.test(stem)) return null;
    const ans = String(q.options[q.answer] || "").trim();
    if (!ans || ans.length > 40) return null;
    if ((" " + norm(ans) + " ").includes(" va ")) return null;
    const keys = matchActors(ans, true);
    if (keys.length !== 1) return null;
    return {
      source: "bank",
      actorKey: keys[0],
      actorName: ACTOR_MAP.get(keys[0]).name,
      text: stem,
      sub: "",
      answerText: ans,
      explain: q.explain || "",
      topic: q.topic || "",
      q
    };
  }

  function buildPool(data, qHashFn) {
    const swKeys = new Set();
    const allCards = [];
    const swimlanes = (data?.models || []).filter(m => m && m.type === "swimlane");
    for (const sw of swimlanes) {
      const laneKeys = (sw.lanes || []).map(l => {
        const ms = matchActors(l?.name || "", false);
        if (ms.length !== 1) return null;
        swKeys.add(ms[0]);
        return ms[0];
      });
      for (const st of (sw.steps || [])) {
        if (!st || !st.title) continue;
        const k = typeof st.lane === "number" ? laneKeys[st.lane] : null;
        if (!k || !ACTOR_MAP.has(k)) continue;
        allCards.push({
          source: "swimlane",
          actorKey: k,
          actorName: ACTOR_MAP.get(k).name,
          text: st.title,
          sub: st.sub || "",
          answerText: ACTOR_MAP.get(k).name,
          explain: st.desc || "",
          topic: "",
          q: null
        });
      }
    }
    const hashFn = qHashFn || (typeof StudyProgress !== "undefined" ? StudyProgress.qHash : null);
    for (const q of (data?.bank || [])) {
      const c = matchBankQuestion(q, hashFn);
      if (c) allCards.push(c);
    }

    const counts = new Map();
    for (const c of allCards) counts.set(c.actorKey, (counts.get(c.actorKey) || 0) + 1);
    const chosenKeys = [...counts.entries()]
      .sort((a, b) => ((swKeys.has(b[0]) ? 1 : 0) - (swKeys.has(a[0]) ? 1 : 0)) || (b[1] - a[1]) || a[0].localeCompare(b[0]))
      .slice(0, MAX_LANES)
      .map(x => x[0]);
    const laneSet = new Set(chosenKeys);
    const cards = allCards.filter(c => laneSet.has(c.actorKey));
    const lanes = chosenKeys.map(k => ({ key: k, name: ACTOR_MAP.get(k).name, inSwimlane: swKeys.has(k), count: counts.get(k) || 0 }));
    return { lanes, cards, allCards, swKeys };
  }

  function hasEnoughCards(data) {
    const pool = buildPool(data);
    return pool.cards.length >= MIN_CARDS && pool.lanes.length >= 2;
  }

  function buildRound(pool, rng, count = ROUND_CARDS) {
    const swCards = rng.shuffle(pool.cards.filter(c => c.source === "swimlane"));
    const bankCards = rng.shuffle(pool.cards.filter(c => c.source === "bank"));
    const picked = [...swCards, ...bankCards].slice(0, Math.min(count, pool.cards.length));
    return rng.shuffle(picked).map((c, i) => ({ ...c, id: "slc-" + (i + 1) }));
  }

  return { ACTORS, EXCLUDED_HASHES, MIN_CARDS, ROUND_CARDS, MAX_LANES, norm, matchActors, matchBankQuestion, buildPool, hasEnoughCards, buildRound };
})();
