const FixLatency = (() => {
  const requests = new Set(["D", "F", "G", "s", "t", "u", "S", "Z", "AJ", "MA", "ME", "MC", "N01", "N03", "N05"]);

  function summarize(pairs) {
    const times = pairs.map(p => p.ms).sort((a, b) => a - b);
    const count = times.length;
    if (!count) return { count, min: null, avg: null, p95: null, max: null };
    return {
      count, min: times[0], avg: times.reduce((a, b) => a + b, 0) / count,
      p95: times[Math.floor(count * 0.95)], max: times[count - 1],
    };
  }

  function pair(msgs, { copyOf = FixCopies.find(msgs), dict }) {
    const venue = dict.dialect === "venue" ? FixVenue.idOf(msgs) : "";
    const pending = new Map(), echoes = new Map(), pairs = [], waitPeer = [];
    const negative = [];

    msgs.forEach((m, i) => {
      if (copyOf[i] >= 0) return;
      const from = m.get("49"), to = m.get("56"), time = FixTime.ms(m.get("52"));
      if (!from || !to || time === null) return;
      const key = (tag, id, reverse = false) => id && JSON.stringify(reverse ? [to, from, tag, id] : [from, to, tag, id]);
      const cl = m.get("11"), refs = [m.get("41"), m.get("526")].filter(Boolean);
      if (m.type === "8" && from === venue) {
        for (const ref of refs) {
          const k = key("548", ref), echo = echoes.get(k);
          if (!echo) continue;
          const filled = FixStatus.isFill(dict, m);
          if (filled && time >= echo.time) waitPeer.push({ echo: echo.i, fill: i, ms: time - echo.time });
          if (filled || m.get("150") === "4") echoes.delete(k);
        }
      }

      const keys = [key("11", cl, true)];
      if (m.type === "3" || m.type === "j") keys.push(key("34", m.get("45"), true));
      if (m.type === "8") for (const ref of refs) keys.push(key("548", ref, true));
      const req = keys.map(k => pending.get(k)).find(Boolean);
      if (req) {
        for (const k of req.keys) if (pending.get(k) === req) pending.delete(k);
        if (time < req.time) negative.push({ request: req.i, response: i, ms: req.time - time });
        else pairs.push({ request: req.i, response: i, ms: time - req.time });
        if (from === venue && m.type === "s" && m.get("548")) echoes.set(key("548", m.get("548")), { i, time });
        return;
      }
      if (!requests.has(m.type) || from === venue) return;
      const ids = [key("11", cl), key("34", m.get("34"))];
      if (m.get("549") === "3") ids.push(key("548", m.get("548")));
      const entry = { i, time, keys: ids.filter(Boolean) };
      for (const k of entry.keys) pending.set(k, entry);
    });
    return { pairs, waitPeer, negative, skewed: negative.length, stats: summarize(pairs) };
  }

  return { pair, requests };
})();
