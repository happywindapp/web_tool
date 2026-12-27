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
  return { find, repeats, isReplay };
})();
