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
  return { find };
})();
