// Session diagnostics (SeqNum gaps/dups, duplicate ClOrdID, admin/reject counts), chain RTT latencies, order lifecycle summary, and Buy/Sell totals.
const FixSession = (() => {
  const REQ_TYPES = new Set(["D", "G", "F", "s", "t", "u", "S", "Z", "AJ"]);
  const RESP_TYPES = new Set(["8", "9", "3", "j", "AI"]);
  const ORDER_PLACE = new Set(["D", "s", "S", "AJ"]);
  const AMEND_TYPES = new Set(["G", "t"]);
  const REJ_TYPES = new Set(["3", "j", "9"]);
  const NUM = /^-?(\d+\.?\d*|\.\d+)$/;
  const num = v => v && NUM.test(v) ? Number(v) : null;
  const isRej = m => REJ_TYPES.has(m.type) || (m.type === "8" && (m.get("150") === "8" || m.get("39") === "8"));

  // Per-(Sender→Target, day) SeqNum continuity + duplicate ClOrdID + session counters.
  function diagnose(msgs) {
    const sessions = new Map(), byMsg = new Map(), events = [];
    const pushIssue = (i, level, key, params = {}, tag = "34") => {
      const it = { level, key, params, tag, i };
      events.push(it);
      if (!byMsg.has(i)) byMsg.set(i, []);
      byMsg.get(i).push(it);
    };
    const seenClOrd = new Map(); // "sender|type|clOrdId" → { i, sig }

    msgs.forEach((m, i) => {
      const s49 = m.get("49"), s56 = m.get("56"), seqStr = m.get("34");
      const day = (m.get("52") || "").slice(0, 8) || "—";
      const sKey = `${s49 || "?"} → ${s56 || "?"}`;
      let st = sessions.get(sKey);
      if (!st) {
        st = { key: sKey, sender: s49, target: s56, count: 0, minSeq: null, maxSeq: null, gaps: 0, dups: 0, possDup: 0, logons: 0, logouts: 0, resends: 0, rejects: 0, byDay: new Map() };
        sessions.set(sKey, st);
      }
      st.count++;
      if (m.type === "A") st.logons++;
      else if (m.type === "5") st.logouts++;
      else if (m.type === "2") st.resends++;
      if (isRej(m)) st.rejects++;

      if (/^\d+$/.test(seqStr)) {
        const seq = Number(seqStr), possDup = m.get("43") === "Y";
        if (possDup) st.possDup++;
        if (st.minSeq === null || seq < st.minSeq) st.minSeq = seq;
        if (st.maxSeq === null || seq > st.maxSeq) st.maxSeq = seq;
        let ds = st.byDay.get(day);
        if (!ds) { ds = { expected: null, seen: new Set() }; st.byDay.set(day, ds); }

        if (m.type === "4") {
          const newSeq = num(m.get("36"));
          if (newSeq !== null && newSeq > 0) ds.expected = newSeq;
        } else {
          if (ds.expected !== null) {
            if (seq > ds.expected && !possDup) {
              st.gaps++;
              pushIssue(i, "warn", "Nhảy cóc SeqNum (34): phiên {session} thiếu từ {from} đến {to}", { session: sKey, from: ds.expected, to: seq - 1 }, "34");
            } else if (seq < ds.expected && !possDup) {
              if (ds.seen.has(seq)) {
                st.dups++;
                pushIssue(i, "warn", "Trùng SeqNum (34)={seq} trong phiên {session} (không có 43=Y)", { seq, session: sKey }, "34");
              } else {
                st.gaps++;
                pushIssue(i, "warn", "SeqNum (34)={seq} lùi sau {expected} trong phiên {session}", { seq, expected: ds.expected, session: sKey }, "34");
              }
            }
          }
          ds.seen.add(seq);
          if (!possDup && (ds.expected === null || seq >= ds.expected)) ds.expected = seq + 1;
        }
      }

      // Duplicate ClOrdID across distinct new/amend/cancel requests from the same sender.
      const cl = m.get("11");
      if (cl && REQ_TYPES.has(m.type) && m.get("43") !== "Y") {
        const ck = `${s49}|${m.type}|${cl}`;
        const sig = [m.get("55"), m.get("54"), m.get("38"), m.get("44") || m.get("640"), m.get("1")].join("|");
        const prev = seenClOrd.get(ck);
        if (prev && prev.sig !== sig) {
          pushIssue(i, "warn", "Trùng ClOrdID (11)={id} với message #{prev} nhưng nội dung khác", { id: cl, prev: prev.i + 1 }, "11");
        } else if (!prev) seenClOrd.set(ck, { i, sig });
      }
    });

    return { sessions: [...sessions.values()], events, byMsg };
  }

  // Per-message delta (ms) from the previous message in the same order chain, plus aggregate RTT stats.
  function latencies(msgs, chain) {
    const deltas = new Array(msgs.length).fill(null);
    const lastByRoot = new Map();
    const rttSamples = [];
    msgs.forEach((m, i) => {
      const r = chain.root[i], t = FixTime.ms(m.get("52"));
      const prev = lastByRoot.get(r);
      if (prev && t !== null && prev.t !== null) {
        const d = t - prev.t;
        deltas[i] = d;
        // Count request → response transitions (non-negative, ≤ 5 min) for RTT percentiles.
        if (d >= 0 && d <= 300000 && REQ_TYPES.has(prev.type) && RESP_TYPES.has(m.type)) rttSamples.push(d);
      }
      if (t !== null) lastByRoot.set(r, { t, type: m.type, i });
    });
    rttSamples.sort((a, b) => a - b);
    const n = rttSamples.length;
    const stats = n ? {
      count: n,
      min: rttSamples[0],
      avg: rttSamples.reduce((a, b) => a + b, 0) / n,
      p95: rttSamples[Math.min(n - 1, Math.floor(n * 0.95))],
      max: rttSamples[n - 1],
    } : { count: 0, min: null, avg: null, p95: null, max: null };
    return { deltas, stats };
  }

  // Summarizes one order chain / family (array of message indices in chronological order).
  function lifecycle(msgs, indices, dict) {
    const list = [...indices].sort((a, b) => a - b).map(i => ({ i, m: msgs[i] })).filter(x => x.m);
    if (!list.length) return null;
    let symbol = "", side = "", orderQty = null, cumQty = null, leavesQty = null, avgPx = null, lastStatus = "", amends = 0, fills = 0;
    const rejects = [];
    let firstT = null, lastT = null, lastReqIdx = -1, lastRespIdx = -1;

    for (const { i, m } of list) {
      const t = FixTime.ms(m.get("52"));
      if (t !== null) { if (firstT === null) firstT = t; lastT = t; }
      if (!symbol && m.get("55")) symbol = m.get("55");
      if (!side && m.get("54")) side = FixDict.meaning(dict, "54", m.get("54")) || m.get("54");
      const q = num(m.get("38")); if (q !== null) orderQty = q;
      const c = num(m.get("14")); if (c !== null) cumQty = c;
      const l = num(m.get("151")); if (l !== null) leavesQty = l;
      const px = num(m.get("6")) ?? num(m.get("31")) ?? num(m.get("640")) ?? num(m.get("44"));
      if (px !== null && px > 0) avgPx = px;
      if (AMEND_TYPES.has(m.type)) amends++;
      if (m.type === "8") {
        const lq = num(m.get("32"));
        if (lq !== null && lq > 0 && (m.get("150") === "1" || m.get("150") === "2" || m.get("150") === "3" || m.get("150") === "F")) fills++;
        const s39 = m.get("39"), s150 = m.get("150");
        const txt = [s150 ? (FixDict.meaning(dict, "150", s150) || s150) : "", s39 ? (FixDict.meaning(dict, "39", s39) || s39) : ""].filter(Boolean).join(" / ");
        if (txt) lastStatus = txt;
      } else if (m.type === "AI" && m.get("537")) {
        lastStatus = FixDict.meaning(dict, "537", m.get("537")) || `QuoteType=${m.get("537")}`;
      }
      if (isRej(m)) {
        const code = m.get("373") || m.get("103") || m.get("102") || "";
        const reason = m.get("58") || (code && dict.dialect === "venue" ? FixKnow.venueError(code) : "") || code;
        rejects.push({ i, code, reason });
        lastStatus = "Rejected";
      }
      if (REQ_TYPES.has(m.type)) lastReqIdx = i;
      if (RESP_TYPES.has(m.type)) lastRespIdx = i;
    }

    const pending = lastReqIdx >= 0 && lastRespIdx < lastReqIdx;
    const spanMs = firstT !== null && lastT !== null ? lastT - firstT : null;
    return { count: list.length, symbol, side, orderQty, cumQty, leavesQty, avgPx, lastStatus, amends, fills, rejects, pending, spanMs };
  }

  // Buy/Sell quantity & notional totals across visible messages (prefers fills 35=8 when any exist; otherwise order submissions).
  function totals(msgs, vis) {
    const fillRows = [], orderRows = [];
    for (const i of vis) {
      const m = msgs[i];
      if (!m) continue;
      if (m.type === "8" && num(m.get("32")) > 0) fillRows.push(m);
      else if (ORDER_PLACE.has(m.type) && num(m.get("38")) > 0) orderRows.push(m);
    }
    const useFills = fillRows.length > 0;
    const src = useFills ? fillRows : orderRows;
    const out = { mode: useFills ? "fills" : "orders", count: src.length, buyQty: 0, buyVal: 0, sellQty: 0, sellVal: 0 };
    for (const m of src) {
      const side = m.get("54");
      const qty = useFills ? num(m.get("32")) : num(m.get("38"));
      const px = num(m.get("31")) ?? num(m.get("640")) ?? num(m.get("44")) ?? 0;
      const sv = num(m.get("6464"));
      const val = sv && sv > 0 ? sv : (qty || 0) * (px || 0);
      if (side === "1") { out.buyQty += qty || 0; out.buyVal += val; }
      else if (side === "2" || side === "5") { out.sellQty += qty || 0; out.sellVal += val; }
    }
    return out;
  }

  return { diagnose, latencies, lifecycle, totals, isRej, REQ_TYPES, RESP_TYPES };
})();
