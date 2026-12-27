const FixCopies = (() => {
  function find(msgs) {
    const seen = new Map();
    return msgs.map((m, i) => {
      if (!m.get("34") || !m.get("49") || !m.get("52")) return -1;
      const key = JSON.stringify(m.fields.map(f => [f.tag, f.value]));
      if (seen.has(key)) return seen.get(key);
      seen.set(key, i);
      return -1;
    });
  }
  const isReplay = m => m.get("43") === "Y" || m.get("97") === "Y";

  // copyOf plus replays (43/97=Y) of a message already in the log: same body, only header and trailer changed.
  function repeats(msgs, copyOf = find(msgs)) {
    if (!msgs.some(isReplay)) return copyOf;
    const seen = new Map();
    return msgs.map((m, i) => {
      if (copyOf[i] >= 0) return copyOf[i];
      const body = JSON.stringify([m.type, m.get("49"), m.get("56"), ...m.fields.filter(f => f.section === "body").map(f => [f.tag, f.value])]);
      const numbered = m.get("34") + body, prev = m.get("43") === "Y" ? seen.get(numbered) : m.get("97") === "Y" ? seen.get(body) : undefined;
      if (prev !== undefined) return prev;
      for (const key of [numbered, body]) if (!seen.has(key)) seen.set(key, i);
      return -1;
    });
  }
  // m (43=Y) was first sent before x, same session; the time check tells an old message from a sequence reset.
  function older(m, x) {
    const sent = y => y.get("122") || y.get("52") || "", n = m.get("122") ? 17 : 8, a = sent(m).slice(0, n), b = sent(x).slice(0, n);
    return Number(m.get("34")) < Number(x.get("34")) && (n === 17 ? a <= b : a === b);
  }

  // A resend whose original position is unknown.
  const unplaced = m => isReplay(m) && !(m.get("43") === "Y" && m.get("34"));

  // Message indexes without copies, each late resend (43=Y) moved back to where it was first sent.
  function order(msgs, copyOf = repeats(msgs)) {
    const live = new Map(), before = new Map(), moved = new Set(), out = [];
    if (msgs.some(m => m.get("43") === "Y")) msgs.forEach((m, i) => {
      if (copyOf[i] >= 0 || !m.get("34")) return;
      const session = m.get("49") + "\x01" + m.get("56"), list = live.get(session) ?? [];
      live.set(session, list);
      if (m.get("43") !== "Y" || !list.length || !older(m, msgs[list.at(-1)])) { list.push(i); return; }
      let lo = 0, hi = list.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (older(m, msgs[list[mid]])) hi = mid; else lo = mid + 1;
      }
      const group = before.get(list[lo]) ?? [];
      let k = group.length;
      while (k && older(m, msgs[group[k - 1]])) k--;
      group.splice(k, 0, i);
      before.set(list[lo], group);
      moved.add(i);
    });
    msgs.forEach((m, i) => {
      if (copyOf[i] >= 0 || moved.has(i)) return;
      for (const j of before.get(i) ?? []) out.push(j);
      out.push(i);
    });
    return out;
  }
  return { find, repeats, isReplay, unplaced, order };
})();
