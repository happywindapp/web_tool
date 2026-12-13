// Logic thuần cho Game #10 (Tính nhanh): chọn spec, sinh đề ±20% và chấm đáp số.
const GameQuickCalcLogic = (() => {
  const ROUNDS = 5, TURN_SEC = 90, MAX_TRIES = 5;
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  function decimalsOf(n) {
    const s = String(n);
    const i = s.indexOf(".");
    return i < 0 ? 0 : Math.min(4, s.length - i - 1);
  }

  function varyNumber(base, rng) {
    if (typeof base !== "number" || !Number.isFinite(base) || base === 0) return base;
    const raw = base * (0.8 + rng.next() * 0.4);
    if (Number.isInteger(base)) {
      const r = Math.round(raw);
      return r === 0 ? (base > 0 ? 1 : -1) : r;
    }
    const dec = Math.max(1, decimalsOf(base));
    return Number(raw.toFixed(dec));
  }

  function varyInputs(spec, defs, rng, Num) {
    const vals = { ...defs };
    for (const f of spec.fields) {
      if (f.type === "sel" || f.type === "date") continue;
      if (f.type === "list") {
        const arr = Array.isArray(f.def) ? f.def : Num.list(f.def);
        vals[f.k] = arr.map(x => varyNumber(x, rng));
        continue;
      }
      if (typeof f.def !== "number" || !Number.isFinite(f.def)) continue;
      const v = varyNumber(f.def, rng);
      vals[f.k] = f.type === "pct" ? v / 100 : v;
    }
    return vals;
  }

  function formatFieldValue(f, val, Num) {
    if (val == null || val === "") return "";
    if (f.type === "sel") {
      const opt = (f.options || []).find(o => o[0] === val);
      return opt ? opt[1] : String(val);
    }
    if (f.type === "date") return String(val);
    if (f.type === "list") {
      const arr = Array.isArray(val) ? val : Num.list(val);
      return arr.map(x => Num.fmt(x, 4)).join("; ");
    }
    if (f.type === "pct") return Num.pct(val, 2);
    return Num.fmt(val, 4) + (f.unit ? " " + f.unit : "");
  }

  function firstNumericResult(results) {
    return (results || []).find(r => r && r.text == null && Number.isFinite(r.v)) || null;
  }

  function buildItem(spec, vals, res, Num, usedDefault) {
    const target = firstNumericResult(res.results);
    if (!target) return null;
    const given = [];
    for (const f of spec.fields) {
      const text = formatFieldValue(f, vals[f.k], Num);
      if (text) given.push({ label: f.label, value: text });
    }
    const d = typeof target.d === "number" ? target.d : 2;
    const expected = target.pct ? target.v * 100 : target.v;
    const unit = target.pct ? "%" : (target.unit || "");
    const displayAnswer = target.pct ? Num.pct(target.v, d) : (Num.fmt(target.v, d) + (unit ? " " + unit : ""));
    return {
      id: spec.id, tab: spec.tab, title: spec.title,
      given, targetLabel: target.label, expected, d, pct: !!target.pct, unit,
      displayAnswer, steps: res.steps || [], formula: res.formula || [], usedDefault
    };
  }

  function generateProblem(spec, engine, rng) {
    const { Calc, Num } = engine;
    const defs = Calc.defaults(spec);
    for (let i = 0; i < MAX_TRIES; i++) {
      const vals = varyInputs(spec, defs, rng, Num);
      const res = Calc.run(spec, vals);
      if (!res.errors.length) {
        const item = buildItem(spec, vals, res, Num, false);
        if (item) return item;
      }
    }
    const defRes = Calc.run(spec, defs);
    if (defRes.errors.length) return null;
    return buildItem(spec, defs, defRes, Num, true);
  }

  function selectSpecs(engine, examCode, topic) {
    const { Calc } = engine;
    const all = Calc.all.filter(s => Calc.inSubject(s, examCode));
    const q = norm(topic);
    if (!q) return all;
    const tabMap = new Map(Calc.TABS.map(([id, lbl]) => [id, norm(lbl)]));
    const filtered = all.filter(s =>
      norm(s.tab) === q || (tabMap.get(s.tab) || "").includes(q) || norm(s.title).includes(q)
    );
    return filtered.length ? filtered : all;
  }

  function buildRound(engine, examCode, topic, rng, count = ROUNDS) {
    const pool = rng.shuffle(selectSpecs(engine, examCode, topic));
    const items = [];
    for (const spec of pool) {
      if (items.length >= count) break;
      const item = generateProblem(spec, engine, rng);
      if (item) items.push(item);
    }
    return items;
  }

  function checkAnswer(rawInput, item, Num) {
    const parsed = Num.read(rawInput);
    if (!Number.isFinite(parsed.value)) return { ok: false, valid: false, value: NaN };
    const tol = Math.max(Math.abs(item.expected) * 0.005, 0.5 * Math.pow(10, -(item.d ?? 2)));
    const ok = Math.abs(parsed.value - item.expected) <= tol + 1e-12;
    return { ok, valid: true, value: parsed.value, tol };
  }

  function calcLink(examCode, specId) {
    return "../tools/securities-exam-calculator.html?subject=" +
      encodeURIComponent(examCode || "") + "&calc=" + encodeURIComponent(specId || "");
  }

  return { ROUNDS, TURN_SEC, MAX_TRIES, varyNumber, selectSpecs, generateProblem, buildRound, checkAnswer, calcLink };
})();
