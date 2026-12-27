// Pure helpers for exam drill sessions: match-auction items, non-repeating picking, draft save/resume validation, and session history.
const DrillSession = (() => {
  const DRILL_KEY = "securities-exam-calculator.drill";
  const SESSIONS_KEY = "study.calc.sessions";
  const MAX_SESSIONS = 30;
  const TYPES = new Set(["LO", "ATO", "ATC", "MP", "MTL", "MOK", "MAK"]);
  const MKT_CALL = new Set(["ATO", "ATC"]);
  const ASKS = ["price", "volume", "order"];

  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const validSubject = s => s === "all" || Calc.SUBJECTS.some(([c]) => c === s);
  const validMode = m => m === "type" ? "type" : "mcq";

  function safeReadStorage(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeWriteStorage(key, val) {
    try { localStorage.setItem(key, val); return true; } catch { return false; }
  }

  function sanitizeSessionRow(r) {
    if (!isObj(r)) return null;
    if (!Number.isFinite(r.ts) || r.ts <= 0) return null;
    if (typeof r.subject !== "string" || !validSubject(r.subject)) return null;
    if (!Number.isInteger(r.n) || r.n <= 0 || r.n > 200) return null;
    if (!Number.isInteger(r.ok) || r.ok < 0 || r.ok > r.n) return null;
    if (!Number.isFinite(r.sec) || r.sec < 0) return null;
    return {
      ts: Math.floor(r.ts),
      subject: r.subject,
      n: r.n,
      ok: r.ok,
      sec: Math.round(r.sec),
      mode: r.mode === "type" ? "type" : "mcq",
    };
  }

  function loadSessions() {
    const raw = safeReadStorage(SESSIONS_KEY);
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.map(sanitizeSessionRow).filter(Boolean).slice(0, MAX_SESSIONS);
    } catch {
      return [];
    }
  }

  function recordSession(entry) {
    const clean = sanitizeSessionRow(entry);
    if (!clean) return false;
    const list = [clean, ...loadSessions()].slice(0, MAX_SESSIONS);
    return safeWriteStorage(SESSIONS_KEY, JSON.stringify(list));
  }

  function recentSessions(subject, limit = 5) {
    const all = loadSessions();
    const filtered = subject === "all" ? all : all.filter(s => s.subject === subject);
    return filtered.slice(0, limit);
  }

  function sanitizeBook(raw) {
    if (!isObj(raw) || !Array.isArray(raw.rows) || !raw.rows.length) return null;
    const num = x => typeof x === "number" && Number.isFinite(x) ? x : "";
    const exch = raw.exch === "HNX" ? "HNX" : "HOSE";
    const rows = raw.rows.slice(0, 200).filter(isObj).map(r => {
      const type = TYPES.has(r.type) ? r.type : "LO";
      const price = type === "LO" ? num(r.price) : "";
      const qty = num(r.qty);
      if (qty === "" || qty <= 0) return null;
      if (type === "LO" && price === "") return null;
      return {
        t: String(r.t ?? "").slice(0, 8),
        name: String(r.name ?? "").slice(0, 30),
        side: r.side === "S" ? "S" : "B",
        type,
        price,
        qty,
      };
    }).filter(Boolean);
    if (rows.length < 2) return null;
    return {
      mode: raw.mode === "cont" ? "cont" : "call",
      exch,
      rule: "old",
      unit: raw.unit === 1 ? 1 : 1000,
      ref: num(raw.ref),
      last: num(raw.last),
      minImb: raw.minImb === true,
      rows,
    };
  }

  function orderFillQty(fills, id) {
    return fills.filter(f => f.buy === id || f.sell === id).reduce((s, f) => s + f.qty, 0);
  }

  // Allocate matched volume strictly by better price then entry order (ignoring textbook ATO/ATC-first boost).
  function allocateNoMktPriority(orders, price) {
    const seq = new Map(orders.map((o, i) => [o, i]));
    const effPrice = o => MKT_CALL.has(o.type) ? price : o.price;
    const cmpB = (a, b) => effPrice(b) - effPrice(a) || seq.get(a) - seq.get(b);
    const cmpS = (a, b) => effPrice(a) - effPrice(b) || seq.get(a) - seq.get(b);
    const eB = orders.filter(o => o.side === "B" && (MKT_CALL.has(o.type) || o.price >= price)).sort(cmpB);
    const eS = orders.filter(o => o.side === "S" && (MKT_CALL.has(o.type) || o.price <= price)).sort(cmpS);
    const lb = eB.map(o => ({ o, left: o.qty })), ls = eS.map(o => ({ o, left: o.qty }));
    const max = Math.min(lb.reduce((s, x) => s + x.left, 0), ls.reduce((s, x) => s + x.left, 0));
    const fills = [];
    let i = 0, j = 0, v = max;
    while (v > 0 && i < lb.length && j < ls.length) {
      const q = Math.min(lb[i].left, ls[j].left, v);
      fills.push({ buy: lb[i].o.id, sell: ls[j].o.id, qty: q, price });
      lb[i].left -= q; ls[j].left -= q; v -= q;
      if (!lb[i].left) i++;
      if (!ls[j].left) j++;
    }
    return fills;
  }

  function matchTarget(book, ev, ask, orderId) {
    if (book.mode === "cont") {
      const cr = ev.contResult;
      if (!cr || !cr.trades.length) return null;
      const vol = cr.trades.reduce((s, t) => s + t.qty, 0);
      if (ask === "volume" && vol > 0) {
        return { label: "Tổng khối lượng khớp", v: vol, d: 0, unit: "CP", pct: false };
      }
      if (ask === "price" && cr.last != null) {
        return {
          label: "Giá khớp cuối",
          v: cr.last / book.unit,
          d: book.unit === 1 ? 0 : 4,
          unit: book.unit === 1 ? "đồng" : "nghìn đồng",
          pct: false,
        };
      }
      return null;
    }
    const r = ev.callResult;
    if (!r || r.price == null || !(r.volume > 0)) return null;
    if (ask === "price") {
      return {
        label: "Giá khớp định kỳ",
        v: r.price / book.unit,
        d: book.unit === 1 ? 0 : 4,
        unit: book.unit === 1 ? "đồng" : "nghìn đồng",
        pct: false,
      };
    }
    if (ask === "volume") {
      return { label: "Khối lượng khớp định kỳ", v: r.volume, d: 0, unit: "CP", pct: false };
    }
    if (ask === "order") {
      const ord = ev.list.find(o => o.id === orderId);
      if (!ord) return null;
      return { label: "Khối lượng khớp của lệnh", v: orderFillQty(r.fills, orderId), d: 0, unit: "CP", pct: false };
    }
    return null;
  }

  function shuffle(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function buildMatchDistractors(book, ev, ask, orderId, tgt, rng) {
    const r = ev.callResult;
    const correctText = DrillOptions.fmtValue(tgt);
    const seen = new Set([correctText]);
    const cands = [];
    const push = (v, whyKey, params) => {
      if (!Number.isFinite(v) || v < 0) return;
      if (ask === "price" && v <= 0) return;
      const text = DrillOptions.fmtValue(tgt, v);
      if (seen.has(text)) return;
      seen.add(text);
      cands.push({ text, value: v, why: whyKey ? T(whyKey, { ...(params || {}), v: DrillOptions.fmtBare(tgt, v) }) : "" });
    };

    const ref = typeof book.ref === "number" ? book.ref * book.unit : NaN;
    const last = typeof book.last === "number" ? book.last * book.unit : NaN;
    const krx = BookKrx.callAuction(ev.list, {
      ref, last, ceil: ev.lim ? ev.lim.ceil : Infinity, floor: ev.lim ? ev.lim.floor : 0, exch: book.exch,
    });

    if (ask === "price") {
      if (krx.price != null && krx.price !== r.price) {
        push(krx.price / book.unit, "{v} là giá khớp theo quy chế KRX (khác với giáo trình).");
      }
      const pIdx = r.table.findIndex(x => x.p === r.price);
      for (const offset of [-1, 1, -2, 2]) {
        const row = r.table[pIdx + offset];
        if (row) push(row.p / book.unit, "{v} là mức giá kề bên trên bảng cộng dồn.");
      }
      const tick = PriceRule.tick(r.price, book.exch);
      push((r.price + tick) / book.unit, "{v} là mức giá lệch 1 bước giá.");
      push((r.price - tick) / book.unit, "{v} là mức giá lệch 1 bước giá.");
    } else if (ask === "volume") {
      if (krx.volume !== r.volume && krx.volume > 0) {
        push(krx.volume, "{v} là khối lượng khớp theo quy chế KRX (khác với giáo trình).");
      }
      const row = r.table.find(x => x.p === r.price);
      if (row) {
        if (row.cb !== r.volume) push(row.cb, "{v} là tổng KL mua cộng dồn một phía tại mức giá khớp.");
        if (row.cs !== r.volume) push(row.cs, "{v} là tổng KL bán cộng dồn một phía tại mức giá khớp.");
      }
      const totB = ev.list.filter(o => o.side === "B").reduce((s, o) => s + o.qty, 0);
      const totS = ev.list.filter(o => o.side === "S").reduce((s, o) => s + o.qty, 0);
      push(Math.min(totB, totS), "{v} là tổng khối lượng nhỏ hơn của hai phía (chưa xét điều kiện giá).");
      push(Math.max(row ? row.cb : 0, row ? row.cs : 0), "{v} là KL cộng dồn lớn hơn thay vì min(mua, bán).");
    } else if (ask === "order") {
      const ord = ev.list.find(o => o.id === orderId);
      const noMktFills = allocateNoMktPriority(ev.list, r.price);
      const noMktQty = orderFillQty(noMktFills, orderId);
      if (noMktQty !== tgt.v) {
        push(noMktQty, "{v} là khối lượng khớp nếu bỏ quên ưu tiên lệnh ATO/ATC.");
      }
      if (krx.price != null) {
        const krxQty = orderFillQty(krx.fills, orderId);
        if (krxQty !== tgt.v) {
          push(krxQty, "{v} là khối lượng khớp theo quy chế KRX (không ưu tiên riêng ATO/ATC).");
        }
      }
      if (ord && ord.qty !== tgt.v) push(ord.qty, "{v} là toàn bộ khối lượng đặt (chưa trừ phần không khớp hết).");
      if (tgt.v > 0) push(0, "{v} là khi lệnh không được phân bổ do xếp sau về giá/thời gian.");
    }

    const picked = shuffle(cands, rng).slice(0, 3);
    const seenFinal = new Set([correctText, ...picked.map(x => x.text)]);
    // Fallback fillers respecting unit/rounding so every match question always has 4 unique options.
    if (picked.length < 3) {
      const step = ask === "price" ? PriceRule.tick(r.price, book.exch) / book.unit : 500;
      const order = shuffle([-2, -1, 1, 2, 3, -3, 4], rng);
      for (const k of order) {
        if (picked.length >= 3) break;
        const v = ask === "price" ? Math.round((tgt.v + k * step) * 10000) / 10000 : tgt.v + k * step;
        if (v < 0 || (ask === "price" && v <= 0)) continue;
        const text = DrillOptions.fmtValue(tgt, v);
        if (seenFinal.has(text)) continue;
        seenFinal.add(text);
        picked.push({ text, value: v, why: "" });
      }
      for (let k = 1; picked.length < 3 && k <= 20; k++) {
        const v = ask === "price" ? Math.round((tgt.v + k * step) * 10000) / 10000 : tgt.v + k * 100;
        const text = DrillOptions.fmtValue(tgt, v);
        if (!seenFinal.has(text)) { seenFinal.add(text); picked.push({ text, value: v, why: "" }); }
      }
    }

    const options = shuffle([{ text: correctText, value: tgt.v, why: "", correct: true }, ...picked], rng);
    return {
      options: options.map(({ text, value, why }) => ({ text, value, why })),
      answer: options.findIndex(o => o.correct),
    };
  }

  function buildContDistractors(book, ev, ask, tgt, rng) {
    const cr = ev.contResult;
    const correctText = DrillOptions.fmtValue(tgt);
    const seen = new Set([correctText]);
    const cands = [];
    const push = (v, whyKey) => {
      if (!Number.isFinite(v) || v < 0) return;
      if (ask === "price" && v <= 0) return;
      const text = DrillOptions.fmtValue(tgt, v);
      if (seen.has(text)) return;
      seen.add(text);
      cands.push({ text, value: v, why: whyKey ? T(whyKey, { v: DrillOptions.fmtBare(tgt, v) }) : "" });
    };
    const krxCont = Book.continuous(ev.list, {
      exch: book.exch, ceil: ev.lim ? ev.lim.ceil : Infinity, floor: ev.lim ? ev.lim.floor : 0, rule: "krx",
    });
    if (ask === "volume") {
      const kVol = krxCont.trades.reduce((s, t) => s + t.qty, 0);
      if (kVol > 0 && kVol !== tgt.v) push(kVol, "{v} là tổng KL khớp theo quy chế KRX.");
      const totB = ev.list.filter(o => o.side === "B").reduce((s, o) => s + o.qty, 0);
      const totS = ev.list.filter(o => o.side === "S").reduce((s, o) => s + o.qty, 0);
      push(totB, "{v} là tổng KL mua trong sổ lệnh (không phải KL khớp).");
      push(totS, "{v} là tổng KL bán trong sổ lệnh (không phải KL khớp).");
      if (cr.trades.length > 1) push(cr.trades[0].qty, "");
    } else {
      if (krxCont.last != null && krxCont.last !== cr.last) push(krxCont.last / book.unit, "{v} là giá khớp cuối theo quy chế KRX.");
      for (const tr of cr.trades) {
        if (tr.price !== cr.last) push(tr.price / book.unit, "{v} là giá khớp ở một giao dịch trước đó.");
      }
      if (typeof book.ref === "number") push(book.ref, "{v} là giá tham chiếu của phiên.");
      const tick = PriceRule.tick(cr.last, book.exch);
      push((cr.last + tick) / book.unit, "{v} là mức giá lệch 1 bước giá.");
      push((cr.last - tick) / book.unit, "{v} là mức giá lệch 1 bước giá.");
    }
    const picked = shuffle(cands, rng).slice(0, 3);
    const seenFinal = new Set([correctText, ...picked.map(x => x.text)]);
    const step = ask === "price" ? PriceRule.tick(cr.last, book.exch) / book.unit : 500;
    for (const k of shuffle([-2, -1, 1, 2, 3, -3, 4], rng)) {
      if (picked.length >= 3) break;
      const v = ask === "price" ? Math.round((tgt.v + k * step) * 10000) / 10000 : tgt.v + k * step;
      if (v < 0 || (ask === "price" && v <= 0)) continue;
      const text = DrillOptions.fmtValue(tgt, v);
      if (seenFinal.has(text)) continue;
      seenFinal.add(text);
      picked.push({ text, value: v, why: "" });
    }
    for (let k = 1; picked.length < 3 && k <= 20; k++) {
      const v = ask === "price" ? Math.round((tgt.v + k * step) * 10000) / 10000 : tgt.v + k * 100;
      const text = DrillOptions.fmtValue(tgt, v);
      if (!seenFinal.has(text)) { seenFinal.add(text); picked.push({ text, value: v, why: "" }); }
    }
    const options = shuffle([{ text: correctText, value: tgt.v, why: "", correct: true }, ...picked], rng);
    return {
      options: options.map(({ text, value, why }) => ({ text, value, why })),
      answer: options.findIndex(o => o.correct),
    };
  }

  function buildMatchItem(mode, rng = Math.random, preferredAsk = null, bookMode = "call") {
    const isCont = bookMode === "cont";
    for (let attempt = 0; attempt < 20; attempt++) {
      const exch = rng() < 0.7 ? "HOSE" : "HNX";
      const book = ExamHelper.generateOrderBook(isCont ? "cont" : "call", exch, rng, "old");
      const ev = BookSolve.evaluate(book);
      if (ev.res.errors.length || ev.list.length < 4) continue;
      if (isCont) {
        if (!ev.contResult || !ev.contResult.trades.length || ev.contResult.last == null) continue;
        const contAsks = ["volume", "price"];
        const ask = contAsks.includes(preferredAsk) ? preferredAsk : contAsks[Math.floor(rng() * contAsks.length)];
        const target = matchTarget(book, ev, ask, null);
        if (!target) continue;
        const mc = mode === "mcq" ? buildContDistractors(book, ev, ask, target, rng) : null;
        if (mode === "mcq" && (!mc || mc.options.length !== 4)) continue;
        return {
          kind: "match", specId: "match-cont", book, ask, orderId: null, target, res: ev.res,
          mc, chosen: null, done: false, ok: false, revealed: 0, grade: null, input: "",
        };
      }
      if (!ev.callResult || ev.callResult.price == null || !(ev.callResult.volume > 0)) continue;
      const ask = ASKS.includes(preferredAsk) ? preferredAsk : ASKS[Math.floor(rng() * ASKS.length)];
      let orderId = null;
      if (ask === "order") {
        const interesting = ev.list.filter(o => {
          const got = orderFillQty(ev.callResult.fills, o.id);
          return got > 0 || MKT_CALL.has(o.type);
        });
        const pool = interesting.length ? interesting : ev.list;
        orderId = pool[Math.floor(rng() * pool.length)].id;
      }
      const target = matchTarget(book, ev, ask, orderId);
      if (!target) continue;
      const mc = mode === "mcq" ? buildMatchDistractors(book, ev, ask, orderId, target, rng) : null;
      if (mode === "mcq" && (!mc || mc.options.length !== 4)) continue;
      return {
        kind: "match", specId: "match-call", book, ask, orderId, target, res: ev.res,
        mc, chosen: null, done: false, ok: false, revealed: 0, grade: null, input: "",
      };
    }
    return null;
  }

  // Pick non-repeating items; prioritize due → unseen → remaining (oldest seen first).
  function pickItems({ subject, count, mode, rng = Math.random, lastSeen = null, masteryOf = null, includeMatch = true, now = Date.now() }) {
    const pool = Calc.all.filter(s => Calc.inSubject(s, subject));
    const hasMatch = includeMatch && Calc.tabHas("match", subject);
    const getMast = id => typeof masteryOf === "function" ? masteryOf(id) : null;
    const isDueItem = m => typeof ReviewSchedule !== "undefined" ? ReviewSchedule.isDue(m, now) : Boolean(m && m.fail > m.ok);
    const getTs = id => {
      if (lastSeen && id in lastSeen) return lastSeen[id] || 0;
      const m = getMast(id);
      return m && Number.isFinite(m.ts) ? m.ts : 0;
    };
    const rank = s => {
      const m = getMast(s.id);
      const ts = getTs(s.id);
      if (isDueItem(m)) return ts / 1e14 + rng() * 0.05;
      if (!ts && (!m || (m.ok === 0 && m.fail === 0))) return 1 + rng();
      return 2 + ts / 1e14 + rng() * 0.05;
    };
    const sorted = [...pool].sort((a, b) => rank(a) - rank(b));
    const wantMatch = hasMatch && count >= 1 && (count >= 2 || pool.length === 0);
    const calcNeed = Math.min(wantMatch ? count - 1 : count, sorted.length);
    const items = [];
    const used = new Set();

    for (const spec of sorted) {
      if (items.length >= calcNeed) break;
      if (used.has(spec.id)) continue;
      const g = DrillOptions.pickVariant(spec, rng);
      const picked = DrillOptions.pickTarget(spec, g.vals, g.res, rng);
      if (!picked) continue;
      const mc = mode === "mcq" ? DrillOptions.build(spec, g.vals, g.res, picked.idx, rng) : null;
      if (mode === "mcq" && !mc) continue;
      used.add(spec.id);
      items.push({
        kind: "calc", specId: spec.id, spec, vals: g.vals, res: g.res,
        targetIdx: picked.idx, target: picked.r,
        mc, chosen: null, done: false, ok: false, revealed: 0, grade: null, input: "",
      });
    }

    if (wantMatch) {
      const mi = buildMatchItem(mode, rng);
      if (mi) items.push(mi);
    }
    return shuffle(items, rng);
  }

  function pickReviewItems({ subject, dueIds, mode, rng = Math.random }) {
    if (!Array.isArray(dueIds) || !dueIds.length) return [];
    const hasMatch = Calc.tabHas("match", subject);
    const items = [];
    const seen = new Set();
    for (const id of dueIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (id === "match-call" || id === "match-cont") {
        if (!hasMatch) continue;
        const mi = buildMatchItem(mode, rng, null, id === "match-cont" ? "cont" : "call");
        if (mi) items.push(mi);
        continue;
      }
      const spec = Calc.get(id);
      if (!spec || !Calc.inSubject(spec, subject)) continue;
      const g = DrillOptions.pickVariant(spec, rng);
      const picked = DrillOptions.pickTarget(spec, g.vals, g.res, rng);
      if (!picked) continue;
      const mc = mode === "mcq" ? DrillOptions.build(spec, g.vals, g.res, picked.idx, rng) : null;
      if (mode === "mcq" && !mc) continue;
      items.push({
        kind: "calc", specId: spec.id, spec, vals: g.vals, res: g.res,
        targetIdx: picked.idx, target: picked.r,
        mc, chosen: null, done: false, ok: false, revealed: 0, grade: null, input: "",
      });
    }
    return shuffle(items, rng);
  }

  function cloneForRetry(items) {
    return items.filter(it => !it.ok).map(it => ({
      ...it,
      chosen: null,
      done: false,
      ok: false,
      revealed: 0,
      grade: null,
      input: "",
    }));
  }

  function serializeDraft(session) {
    return {
      v: 1,
      ts: session.ts || Date.now(),
      subject: session.subject,
      mode: validMode(session.mode),
      blind: !!session.blind,
      timed: !!session.timed,
      idx: session.idx,
      secLeft: Math.max(0, Math.floor(session.secLeft || 0)),
      elapsedSec: Math.max(0, Math.floor(session.elapsedSec || 0)),
      items: session.items.map(it => {
        if (it.kind === "match") {
          return {
            kind: "match", book: it.book, ask: it.ask, orderId: it.orderId,
            mc: it.mc, chosen: it.chosen, done: !!it.done,
            revealed: Math.max(0, Math.floor(it.revealed || 0)), input: String(it.input || ""),
          };
        }
        return {
          kind: "calc", specId: it.spec.id, vals: it.vals, targetIdx: it.targetIdx,
          mc: it.mc, chosen: it.chosen, done: !!it.done,
          revealed: Math.max(0, Math.floor(it.revealed || 0)), input: String(it.input || ""),
        };
      }),
    };
  }

  function validateMc(mc, expectedVal) {
    if (!isObj(mc) || !Array.isArray(mc.options) || mc.options.length !== 4) return null;
    if (!Number.isInteger(mc.answer) || mc.answer < 0 || mc.answer > 3) return null;
    const options = [];
    for (const o of mc.options) {
      if (!isObj(o) || typeof o.text !== "string" || !o.text || !Number.isFinite(o.value)) return null;
      options.push({ text: o.text, value: o.value, why: typeof o.why === "string" ? o.why : "" });
    }
    const ansV = options[mc.answer].value;
    if (Math.abs(ansV - expectedVal) > Math.max(1e-6, Math.abs(expectedVal) * 1e-6)) return null;
    return { options, answer: mc.answer };
  }

  function validateCalcItem(raw, mode) {
    const spec = typeof raw.specId === "string" ? Calc.get(raw.specId) : null;
    if (!spec || !isObj(raw.vals)) return null;
    const vals = {};
    for (const f of spec.fields) {
      if (!(f.k in raw.vals)) continue;
      const x = raw.vals[f.k];
      if (f.type === "list") {
        if (Array.isArray(x) && x.every(n => typeof n === "number" && Number.isFinite(n))) vals[f.k] = x.slice();
      } else if (typeof x === "number" && Number.isFinite(x)) vals[f.k] = x;
      else if (typeof x === "string") vals[f.k] = x;
    }
    const defs = Calc.defaults(spec);
    const merged = { ...defs, ...vals };
    let res;
    try { res = Calc.run(spec, merged); } catch { return null; }
    if (!res || res.errors.length || !Array.isArray(res.results)) return null;
    const targetIdx = Number.isInteger(raw.targetIdx) ? raw.targetIdx : -1;
    const tgt = res.results[targetIdx];
    if (!tgt || tgt.text != null || !Number.isFinite(tgt.v)) return null;
    let mc = null;
    if (mode === "mcq") {
      mc = validateMc(raw.mc, tgt.v);
      if (!mc) return null;
    }
    const done = !!raw.done;
    const chosen = Number.isInteger(raw.chosen) && raw.chosen >= 0 && raw.chosen <= 3 ? raw.chosen : null;
    const input = typeof raw.input === "string" ? raw.input.slice(0, 60) : "";
    const revealed = Number.isInteger(raw.revealed) && raw.revealed >= 0 ? Math.min(raw.revealed, res.steps.length) : 0;
    const grade = done && mode === "type" && input.trim() ? ExamHelper.gradeAnswer(input, res, targetIdx, spec, merged) : null;
    const ok = done && (mode === "mcq" ? chosen === mc.answer : Boolean(grade && grade.ok));
    return { kind: "calc", specId: spec.id, spec, vals: merged, res, targetIdx, target: tgt, mc, chosen, done, ok, revealed, grade, input };
  }

  function validateMatchItem(raw, mode) {
    const book = sanitizeBook(raw.book);
    if (!book) return null;
    const isCont = book.mode === "cont";
    if (isCont ? (raw.ask !== "volume" && raw.ask !== "price") : !ASKS.includes(raw.ask)) return null;
    let ev;
    try { ev = BookSolve.evaluate(book); } catch { return null; }
    if (!ev || ev.res.errors.length) return null;
    if (isCont ? (!ev.contResult || !ev.contResult.trades.length) : (!ev.callResult || ev.callResult.price == null || !(ev.callResult.volume > 0))) return null;
    const orderId = !isCont && raw.ask === "order" ? String(raw.orderId || "") : null;
    const target = matchTarget(book, ev, raw.ask, orderId);
    if (!target) return null;
    let mc = null;
    if (mode === "mcq") {
      mc = validateMc(raw.mc, target.v);
      if (!mc) return null;
    }
    const done = !!raw.done;
    const chosen = Number.isInteger(raw.chosen) && raw.chosen >= 0 && raw.chosen <= 3 ? raw.chosen : null;
    const input = typeof raw.input === "string" ? raw.input.slice(0, 60) : "";
    const revealed = Number.isInteger(raw.revealed) && raw.revealed >= 0 ? Math.min(raw.revealed, ev.res.steps.length) : 0;
    const grade = done && mode === "type" && input.trim() ? ExamHelper.gradeAnswer(input, { results: [target], steps: ev.res.steps }, 0) : null;
    const ok = done && (mode === "mcq" ? chosen === mc.answer : Boolean(grade && grade.ok));
    return { kind: "match", specId: isCont ? "match-cont" : "match-call", book, ask: raw.ask, orderId, target, res: ev.res, mc, chosen, done, ok, revealed, grade, input };
  }

  function validateDraft(raw) {
    if (!isObj(raw) || raw.v !== 1 || !Array.isArray(raw.items) || !raw.items.length) return null;
    if (typeof raw.subject !== "string" || !validSubject(raw.subject)) return null;
    const mode = raw.mode === "type" ? "type" : raw.mode === "mcq" ? "mcq" : null;
    if (!mode) return null;
    const rawIdx = Number.isInteger(raw.idx) && raw.idx >= 0 ? raw.idx : 0;
    const items = [];
    let droppedBefore = 0;
    raw.items.slice(0, 50).forEach((it, i) => {
      if (!isObj(it)) { if (i < rawIdx) droppedBefore++; return; }
      const clean = it.kind === "match" ? validateMatchItem(it, mode) : it.kind === "calc" ? validateCalcItem(it, mode) : null;
      if (clean) items.push(clean);
      else if (i < rawIdx) droppedBefore++;
    });
    if (!items.length) return null;
    const idx = Math.max(0, Math.min(items.length - 1, rawIdx - droppedBefore));
    const secLeft = Number.isFinite(raw.secLeft) && raw.secLeft >= 0 ? Math.floor(raw.secLeft) : items.length * 90;
    const elapsedSec = Number.isFinite(raw.elapsedSec) && raw.elapsedSec >= 0 ? Math.floor(raw.elapsedSec) : 0;
    return {
      v: 1,
      ts: Number.isFinite(raw.ts) && raw.ts > 0 ? Math.floor(raw.ts) : Date.now(),
      subject: raw.subject,
      mode,
      blind: raw.blind === true,
      timed: raw.timed === true,
      idx,
      secLeft,
      elapsedSec,
      items,
    };
  }

  const saveDraft = session => Store.set(DRILL_KEY, serializeDraft(session));
  const loadDraft = () => {
    const raw = Store.get(DRILL_KEY, null);
    if (!raw) return null;
    const clean = validateDraft(raw);
    if (!clean) { Store.del(DRILL_KEY); return null; }
    return clean;
  };
  const clearDraft = () => Store.del(DRILL_KEY);

  return {
    DRILL_KEY, SESSIONS_KEY, MAX_SESSIONS,
    loadSessions, recordSession, recentSessions,
    sanitizeBook, orderFillQty, allocateNoMktPriority, matchTarget,
    buildMatchDistractors, buildContDistractors, buildMatchItem, pickItems, pickReviewItems, cloneForRetry,
    serializeDraft, validateDraft, saveDraft, loadDraft, clearDraft,
  };
})();
