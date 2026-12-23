// Batch-level checks across all messages loaded together: duplicate outbound references (:20: / :20C::SEME) and exact duplicate messages (pure, no DOM).
const FinBatchCheck = (() => {
  const byPos = (a, b) => a.line - b.line || a.col - b.col;

  const refFieldOf = m => {
    if (!m || m.kind !== "msg" || !m.fields) return null;
    return m.fields.find(f => f.tag === "20C" && f.qual === "SEME" && f.value.trim())
      || m.fields.find(f => f.tag === "20" && f.value.trim())
      || null;
  };

  const normRaw = raw => String(raw || "").replace(/\r\n/g, "\n").trim();

  // Returns a Map<msgIndex, Issue[]> so callers can merge into chks[i].issues without mutating input messages.
  function check(msgs) {
    const extra = new Map();
    if (!Array.isArray(msgs) || msgs.length < 2) return extra;
    const add = (i, issue) => {
      if (!extra.has(i)) extra.set(i, []);
      extra.get(i).push(issue);
    };

    const seenRaw = new Map();
    const seenRef = new Map();
    const dupMsgIdx = new Set();

    msgs.forEach((m, i) => {
      if (!m || m.kind === "ack" || m.ackIndex >= 0) return;
      const norm = normRaw(m.raw);
      if (norm) {
        if (seenRaw.has(norm)) {
          const first = seenRaw.get(norm);
          dupMsgIdx.add(i);
          add(i, { level: "warn", line: m.pos.line, col: m.pos.col, ruleId: "fin.dup-msg", msg: "Nội dung trùng hệt với điện #{n}", params: { n: first + 1 } });
        } else seenRaw.set(norm, i);
      }

      // Duplicate outbound reference (:20: / :20C::SEME) among distinct non-echo outbound messages (common cause of NAK T98).
      if (m.b2 && m.b2.io === "I" && !m.b2.mir && !dupMsgIdx.has(i)) {
        const rf = refFieldOf(m);
        const ref = rf ? rf.value.trim() : "";
        if (ref) {
          if (seenRef.has(ref)) {
            const first = seenRef.get(ref);
            add(i, { level: "warn", line: rf.valuePos.line, col: rf.valuePos.col, ruleId: "fin.dup-ref", msg: "Trùng tham chiếu gửi {ref} với điện #{n} (VSD có thể NAK T98)", params: { ref, n: first + 1 } });
          } else seenRef.set(ref, i);
        }
      }
    });

    return extra;
  }

  function apply(msgs, chks) {
    const extra = check(msgs);
    for (const [i, list] of extra) {
      if (!chks[i]) continue;
      chks[i] = { ...chks[i], issues: chks[i].issues.concat(list).sort(byPos) };
    }
    return chks;
  }

  return { check, apply };
})();
