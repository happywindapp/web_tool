// Search over every feature: accents ignored, entries with every word win (else those with most of them), the sentence counts more than the extra search words.
const FeatureSearch = (() => {
  const MAX = 8, PER_TOOL = 4;
  const fold = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const flat = s => " " + fold(s).replace(/[^\p{L}\p{N}#+]+/gu, " ").trim() + " ";
  const FILLER = new Set("toi muon can cach lam sao de cua cho mot cac nhung va how do i want to the a an in of my".split(" "));
  const opKey = e => `${e.tool}|${e.go}|${e.vi}`;

  // lists: [{ tool: [[go, vi, en, words, demo, net]] }]; tools: { id: { vi, en, words, net, virtual? } } — non-virtual tools are entries too.
  function build(lists, tools) {
    const entry = (tool, [go, vi, en, words = "", demo = "", net = ""], isTool = false) => ({
      tool, go, vi, en, demo, isTool,
      net: net === "net" || tools[tool]?.net === "on",
      title: flat(vi + " " + en),
      more: flat(words),
    });
    return [
      ...Object.entries(tools).filter(([, t]) => !t.virtual).map(([id, t]) => entry(id, ["", t.vi, t.en, t.words], true)),
      ...lists.flatMap(l => Object.entries(l).flatMap(([tool, rows]) => rows.map(r => entry(tool, r)))),
    ];
  }

  function rate(e, words) {
    let sum = 0, hit = 0;
    for (const w of words) {
      const s = e.title.includes(" " + w + " ") ? 6 : e.more.includes(" " + w + " ") ? 4 : e.title.includes(" " + w) ? 3
        : w.length < 3 ? 0 : e.more.includes(" " + w) ? 2 : e.title.includes(w) || e.more.includes(w) ? 1 : 0;
      if (s) hit++;
      sum += s;
    }
    const phrase = " " + words.join(" ");
    return { hit, s: sum + (words.length > 1 && (e.title.includes(phrase) || e.more.includes(phrase)) ? 4 : 0) };
  }

  // prefer: { pins: [tool], seen: { tool: time } } breaks ties.
  function search(entries, query, prefer = { pins: [], seen: {} }) {
    const all = flat(query).split(" ").filter(Boolean), told = all.filter(w => !FILLER.has(w)), words = told.length ? told : all;
    if (!words.length) return [];
    const pinned = e => (prefer.pins.includes(e.tool) ? 1 : 0), seen = e => prefer.seen[e.tool] || 0;
    const rated = entries.map((e, i) => ({ e, i, ...rate(e, words) })), most = Math.max(...rated.map(h => h.hit));
    const hits = rated.filter(h => h.hit && h.hit === most && most * 2 >= words.length)
      .sort((a, b) => b.s - a.s || pinned(b.e) - pinned(a.e) || seen(b.e) - seen(a.e) || a.i - b.i).map(h => h.e);
    const count = {}, first = [], rest = [];
    for (const e of hits) ((count[e.tool] = (count[e.tool] || 0) + 1) <= PER_TOOL ? first : rest).push(e);
    return [...first, ...rest].slice(0, MAX);
  }

  return { build, search, fold, opKey };
})();
