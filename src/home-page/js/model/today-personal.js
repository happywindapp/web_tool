// Pure: personal reminders for the "Today" strip read strictly from localStorage (no network, no DOM).
const TodayPersonal = (() => {
  const CAL = "web_tool.vietnamese-lunar-calendar.";
  const WINDOW_DAYS = 7;

  function parse(store, key) {
    try { const raw = store.getItem(key); return raw == null ? null : JSON.parse(raw); } catch { return null; }
  }

  function keysOf(store) {
    const out = [];
    try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (typeof k === "string") out.push(k); } } catch { /* blocked */ }
    return out;
  }

  function collect(store, now = new Date()) {
    const empty = { studyDue: 0, studyResume: null, calcDue: 0, events: [], dayNotes: 0 };
    if (!store) return empty;
    const ts = now.getTime(), iso = QuoteModel.vnIso(now), jd = TradingDays.fromIso(iso);
    if (!Number.isInteger(jd)) return empty;

    const dueHashes = new Set();
    let resume = null;
    for (const k of keysOf(store)) {
      const m = /^study\.([a-z0-9-]+)\.(wrong|srs|exam)$/.exec(k);
      if (!m) continue;
      const [, slug, kind] = m;
      if (slug === "calc" || slug === "hub") continue;
      const data = parse(store, k);
      if (!data || typeof data !== "object" || Array.isArray(data)) continue;
      if (kind === "wrong") {
        for (const [h, v] of Object.entries(data)) if (v && typeof v === "object" && Number(v.miss) > 0 && (v.dueAt || 0) <= ts) dueHashes.add(h);
      } else if (kind === "srs") {
        for (const [h, v] of Object.entries(data)) if (v && typeof v === "object" && (v.dueAt || 0) <= ts) dueHashes.add(h);
      } else if (kind === "exam" && Array.isArray(data.qs) && data.qs.length) {
        const at = Number(data.startAt) || 0;
        if (!resume || at > resume.at) resume = { code: slug.toUpperCase(), at };
      }
    }

    let calcDue = 0;
    const mastery = parse(store, "study.calc.mastery");
    if (mastery && typeof mastery === "object" && !Array.isArray(mastery)) {
      for (const v of Object.values(mastery)) if (v && typeof v.dueAt === "number" && Number.isFinite(v.dueAt) && v.dueAt <= ts) calcDue++;
    }

    const events = [];
    const rawEvents = parse(store, CAL + "annualEvents");
    if (Array.isArray(rawEvents) && rawEvents.length && typeof AnnualEvents !== "undefined") {
      const list = AnnualEvents.sanitize(rawEvents);
      const y0 = Number(iso.slice(0, 4)), yEnd = Number(TradingDays.toIso(jd + WINDOW_DAYS).slice(0, 4));
      const years = yEnd > y0 ? [y0, yEnd] : [y0];
      const seen = new Set();
      for (const ev of list) {
        for (const y of years) {
          for (const hit of AnnualEvents.resolveInSolarYear(ev, y)) {
            const days = hit.jd - jd;
            if (days < 0 || days > WINDOW_DAYS) continue;
            const idKey = `${ev.id}:${hit.jd}`;
            if (seen.has(idKey)) continue;
            seen.add(idKey);
            events.push({ title: ev.title, kind: ev.kind, icon: AnnualEvents.kindInfo(ev.kind).icon, days, iso: TradingDays.toIso(hit.jd) });
          }
        }
      }
      events.sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
    }

    let dayNotes = 0;
    const rawNotes = parse(store, CAL + "dayNotes");
    if (Array.isArray(rawNotes)) {
      for (const n of rawNotes) if (n && Number.isInteger(n.jd) && n.jd === jd && typeof n.text === "string" && n.text.trim()) dayNotes++;
    }

    return { studyDue: dueHashes.size, studyResume: resume ? resume.code : null, calcDue, events, dayNotes };
  }

  return { collect, WINDOW_DAYS };
})();
