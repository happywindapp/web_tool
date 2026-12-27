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
  const sent = (m, tag = "52") => (m.get(tag) || "").slice(0, 17), lower = (m, x) => Number(m.get("34")) < Number(x.get("34"));
  // Some engines copy the resend time into 122, so it only counts when earlier than 52.
  const timed = m => m.get("43") === "Y" && !!m.get("122") && sent(m, "122") < sent(m);

  // m (43=Y) was first sent before x, same session. Without a usable 122 only 34 within the day can tell.
  function older(m, x) {
    const time = sent(x, timed(x) ? "122" : "52");
    if (!timed(m)) return lower(m, x) && sent(m).slice(0, 8) === time.slice(0, 8);
    return sent(m, "122") < time || (sent(m, "122") === time && lower(m, x));
  }

  // list: message indexes without copies, each late resend (43=Y) moved back to where it was first sent; unknown: resends whose place cannot be told.
  function order(msgs, copyOf = repeats(msgs)) {
    const sessions = new Map(), before = new Map(), moved = new Set(), unknown = new Set(), list = [];
    if (msgs.some(isReplay)) msgs.forEach((m, i) => {
      if (copyOf[i] >= 0) return;
      const resent = m.get("43") === "Y";
      if (isReplay(m) && !(resent && m.get("34"))) unknown.add(i);
      if (!m.get("34")) return;
      const key = m.get("49") + "\x01" + m.get("56"), session = sessions.get(key) ?? { live: [], run: 0 }, { live } = session;
      sessions.set(key, session);
      const last = msgs[live.at(-1)];
      if (!resent || !last || !older(m, last)) {
        if (resent && last && !timed(m) && lower(m, last)) { unknown.add(i); return; }
        if (last && lower(m, last)) session.run = live.length; // 34 started again
        live.push(i);
        return;
      }
      let lo = timed(m) ? 0 : session.run, hi = live.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (older(m, msgs[live[mid]])) hi = mid; else lo = mid + 1;
      }
      const group = before.get(live[lo]) ?? [];
      let k = group.length;
      while (k && older(m, msgs[group[k - 1]])) k--;
      group.splice(k, 0, i);
      before.set(live[lo], group);
      moved.add(i);
    });
    msgs.forEach((m, i) => {
      if (copyOf[i] >= 0 || moved.has(i)) return;
      for (const j of before.get(i) ?? []) list.push(j);
      list.push(i);
    });
    return { list, unknown };
  }
  return { find, repeats, isReplay, order };
})();
