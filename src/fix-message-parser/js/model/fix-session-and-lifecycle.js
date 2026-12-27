// Session diagnostics (SeqNum gaps/dups, duplicate ClOrdID, admin/reject counts), chain RTT latencies, and Buy/Sell totals.
const FixSession = (() => {
  const REQ_TYPES = FixLatency.requests;
  const RESP_TYPES = new Set(["8", "9", "3", "j", "AI"]);
  const ORDER_PLACE = new Set(["D", "s", "S", "AJ"]);
  const REJ_TYPES = new Set(["3", "j", "9"]);
  const { num } = FixStatus;
  const detectDict = msgs => FixDict.get(msgs.some(FixVenue.isVenue) ? "venue" : "fix44");
  const isRej = m => REJ_TYPES.has(m.type) || (m.type === "8" && (m.get("150") === "8" || m.get("39") === "8"));

  // Per-(Sender→Target, day) SeqNum continuity + duplicate ClOrdID + session counters.
  function diagnose(msgs, copyOf = FixCopies.find(msgs)) {
    const sessions = new Map(), byMsg = new Map(), events = [];
    const pushIssue = (i, level, key, params = {}, tag = "34", code) => {
      const it = { level, key, params, tag, i, code };
      events.push(it);
      if (!byMsg.has(i)) byMsg.set(i, []);
      byMsg.get(i).push(it);
    };
    const seenClOrd = new Map(); // "sender|type|clOrdId" → { i, sig }

    msgs.forEach((m, i) => {
      if (copyOf[i] >= 0) return;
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

        if (m.type === "A" && ds.expected !== null && seq < ds.expected) {
          if (m.get("141") !== "Y") {
            st.gaps++;
            pushIssue(i, "warn", "Logon đặt lại 34 về {seq} khi đang chờ {expected}, thiếu 141=Y.", { seq, expected: ds.expected }, "34", "seq-reset");
          }
          ds.seen.clear();
          ds.seen.add(seq);
          ds.expected = seq + 1;
        } else if (m.type === "4") {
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

    return { sessions: [...sessions.values()], events, byMsg, copyOf, repeats: FixCopies.repeats(msgs, copyOf), copies: copyOf.filter(i => i >= 0).length };
  }

  // Per-message delta (ms) from the previous message in the same order chain, plus aggregate RTT stats.
  function latencies(msgs, chain, dict = detectDict(msgs), copyOf = FixCopies.find(msgs)) {
    const deltas = new Array(msgs.length).fill(null);
    const lastByRoot = new Map(), times = [];
    msgs.forEach((m, i) => {
      const r = chain.root[i], t = FixTime.ms(m.get("52"));
      times.push(t);
      if (copyOf[i] >= 0 || (t === null && !Number.isFinite(m.logTime))) return;
      const prev = lastByRoot.get(r);
      if (prev !== undefined) deltas[i] = FixLatency.elapsed(msgs[prev], m, times[prev], t)?.ms ?? null;
      lastByRoot.set(r, i);
    });
    return { deltas, times, ...FixLatency.pair(msgs, { dict, copyOf }) };
  }

  // Buy/Sell quantity & notional totals across visible messages (prefers fills 35=8 when any exist; otherwise order submissions).
  function totals(msgs, vis, dict = detectDict(msgs), repeats = FixCopies.repeats(msgs)) {
    const fillRows = [], orderRows = [], replaced = new Map();
    const execKey = (m, tag) => JSON.stringify(["49", "56", "37", tag].map(t => m.get(t)));
    const correction = m => dict.dialect !== "venue" && m.type === "8" && ["G", "H"].includes(m.get("150"));
    for (const [i, m] of msgs.entries()) {
      if (repeats[i] >= 0 || !correction(m) || !m.get("19")) continue;
      const key = execKey(m, "19"), entry = replaced.get(key) ?? { seen: new Map() };
      if (!FixCopies.isLate(m, entry.seen)) entry.m = m;
      replaced.set(key, entry);
    }
    const current = m => (!m.get("17") || !replaced.has(execKey(m, "17"))) && (!correction(m) || !m.get("19") || replaced.get(execKey(m, "19")).m === m);
    for (const i of vis) {
      const m = msgs[i];
      if (!m || repeats[i] >= 0) continue;
      if (FixStatus.isFill(dict, m) || (correction(m) && m.get("150") === "G" && num(m.get("32")) > 0)) {
        if (current(m)) fillRows.push(m);
      }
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

  return { diagnose, latencies, totals, isRej, REQ_TYPES, RESP_TYPES };
})();
