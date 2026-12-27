// Registry of general symbolic formulas shown in the printable Cheat Sheet (keyed by calculator spec id).
const FormulaSheet = (() => {
  const entries = new Map();
  const add = obj => {
    for (const [id, spec] of Object.entries(obj)) entries.set(id, spec);
  };
  const get = id => entries.get(id) || null;
  const lines = spec => {
    const id = typeof spec === "string" ? spec : spec && spec.id;
    const e = entries.get(id);
    return e && Array.isArray(e.f) ? e.f : [];
  };
  const ids = () => [...entries.keys()];
  return { add, get, lines, ids };
})();
