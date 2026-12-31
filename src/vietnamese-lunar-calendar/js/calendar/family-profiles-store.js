// Kho hồ sơ nhiều người (gia đình/đối tác, tối đa 50 hồ sơ, lưu localStorage, KHÔNG vào link chia sẻ #pako:).
const FamilyProfiles = (() => {
  const MAX = 50, MAX_NAME = 60;
  const RELATIONS = [
    { id: "self", label: "Bản thân" },
    { id: "spouse", label: "Vợ / Chồng" },
    { id: "child", label: "Con" },
    { id: "parent", label: "Bố / Mẹ" },
    { id: "partner", label: "Đối tác / Đồng nghiệp" },
    { id: "other", label: "Khác" },
  ];
  const relLabel = id => (RELATIONS.find(r => r.id === id) || RELATIONS[5]).label;

  function sanitizeOne(x) {
    if (!x || typeof x !== "object") return null;
    const id = typeof x.id === "string" && x.id.trim() ? x.id.trim().slice(0, 40) : "";
    const name = typeof x.name === "string" ? x.name.trim().slice(0, MAX_NAME) : "";
    const d = Number(x.d), m = Number(x.m), y = Number(x.y);
    if (!id || !name || !Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || !LunarCal.validSolar(d, m, y)) return null;
    const rel = RELATIONS.some(r => r.id === x.rel) ? x.rel : "other";
    const hour = Number.isInteger(x.hour) && x.hour >= 0 && x.hour < 24 ? x.hour : undefined;
    const minute = hour === undefined ? undefined : (Number.isInteger(x.minute) && x.minute >= 0 && x.minute < 60 ? x.minute : 0);
    return { id, name, rel, male: !!x.male, d, m, y, hour, minute };
  }

  function sanitize(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(), out = [];
    for (const x of raw) {
      const p = sanitizeOne(x);
      if (!p || seen.has(p.id) || out.length >= MAX) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }

  function migrateFromMe(me, list) {
    const clean = sanitize(list);
    if (clean.length || !me || !Number.isInteger(me.d) || !Number.isInteger(me.m) || !Number.isInteger(me.y)) return clean;
    const self = sanitizeOne({ id: "self-migrated", name: "Tôi", rel: "self", male: !!me.male, d: me.d, m: me.m, y: me.y, hour: me.hour, minute: me.minute });
    return self ? [self] : [];
  }

  function toBirthPayload(p) {
    const pad = n => String(n).padStart(2, "0");
    return {
      name: p.name,
      male: !!p.male,
      birth: `${pad(p.d)}/${pad(p.m)}/${p.y}`,
      lunar: false,
      time: p.hour !== undefined ? `${pad(p.hour)}:${pad(p.minute || 0)}` : "",
    };
  }

  return { MAX, MAX_NAME, RELATIONS, relLabel, sanitizeOne, sanitize, migrateFromMe, toBirthPayload };
})();
