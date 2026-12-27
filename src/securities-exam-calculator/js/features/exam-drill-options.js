// Pure helpers for multiple-choice exam drill: real-mistake distractors, filtered fallback, variant & target selection.
const DrillOptions = (() => {
  // Only metrics that can really be negative; "lãi suất", "M2", "phí quản lý"… must not get a sign-flipped option.
  const SIGNED_LABEL_RE = /^((tổng )?lãi \/ lỗ|lãi \(\+\)|npv|m²|t²|(jensen )?alpha|chênh lệch (?!bảo lãnh)|cơ sở \(basis\)|(% |mức )?thay đổi|ảnh hưởng nhân tố|tổng biến động|lợi nhuận ròng)/i;
  const PERIOD_KEY_RE = /^(n|T|t|years|k)$/;
  const PERIOD_LABEL_RE = /^(số năm|số kỳ|số phiên|số lần gửi|thời hạn|thời gian nắm giữ|trả vào cuối năm|chu kỳ thanh toán)/i;

  const decOf = tgt => typeof tgt.d === "number" ? Math.max(0, tgt.d) : 2;
  const fmtValue = (tgt, v = tgt.v) => {
    const d = decOf(tgt);
    return tgt.pct ? Num.pct(v, d) : Num.fmt(v, d) + (tgt.unit ? " " + T(tgt.unit) : "");
  };
  const fmtBare = (tgt, v = tgt.v) => {
    const d = decOf(tgt);
    return tgt.pct ? Num.pct(v, d) : Num.fmt(v, d);
  };
  const stepOf = tgt => Math.pow(10, -(tgt.pct ? decOf(tgt) + 2 : decOf(tgt)));

  function shuffle(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  const canBeNegative = tgt => SIGNED_LABEL_RE.test(tgt.label || "");

  function optionText(f, key) {
    const found = f.options.find(o => o[0] === key);
    return found ? T(found[1]) : String(key);
  }

  function roundToStep(v, tgt) {
    const scale = Math.pow(10, tgt.pct ? decOf(tgt) + 2 : decOf(tgt));
    return Math.round(v * scale) / scale;
  }

  function collectCandidates(spec, vals, res, idx, tgt) {
    const out = [];
    const seen = new Set([fmtValue(tgt)]);
    const zeroTarget = Math.abs(tgt.v) <= 1e-9;

    const push = (v, whyKey, params, allowOppositeSign = false) => {
      if (!Number.isFinite(v)) return;
      if (!zeroTarget && Math.abs(v) < 1e-9) return;
      const text = fmtValue(tgt, v);
      if (seen.has(text)) return;
      const rel = Math.abs(v - tgt.v) / Math.max(Math.abs(tgt.v), 1e-9);
      if (rel < 0.02) return;
      if (!zeroTarget && !allowOppositeSign) {
        if ((v > 0) !== (tgt.v > 0)) return;
        const ratio = v / tgt.v;
        if (ratio < 0.2 || ratio > 5) return;
      } else if (!zeroTarget && allowOppositeSign) {
        const absRatio = Math.abs(v) / Math.abs(tgt.v);
        if (absRatio < 0.2 || absRatio > 5) return;
      }
      seen.add(text);
      out.push({ text, value: v, whyKey, params: { ...(params || {}), v: fmtBare(tgt, v) } });
    };

    const rerun = (patch, whyKey, params) => {
      let r;
      try { r = Calc.run(spec, { ...vals, ...patch }); } catch { return; }
      if (!r || (r.errors && r.errors.length) || !r.results) return;
      const match = r.results.find(y => y.label === tgt.label) || r.results[idx];
      if (match && match.text == null && !!match.pct === !!tgt.pct && Number.isFinite(match.v)) {
        push(match.v, whyKey, params);
      }
    };

    if (!tgt.pct && (vals.basis === "d0" || vals.basis === "cf0") && Number.isFinite(vals.g) && vals.g !== 0 && 1 + vals.g > 0) {
      push(tgt.v / (1 + vals.g), "{v} là kết quả khi quên nhân thêm (1 + g).", {});
    }

    const vis = spec.fields.filter(f => ExamHelper.fieldVisible(spec, f, vals));
    for (const f of vis) {
      if (f.type === "sel") {
        const lbl = T(ExamHelper.fieldLabel(spec, f, vals));
        if (f.k === "m" && f.options.some(o => o[0] === "1") && String(vals[f.k]) !== "1") {
          rerun({ m: "1" }, "{v} là kết quả khi tính theo kỳ năm (m = 1) thay vì m = {m}.", { m: vals[f.k] });
        }
        for (const [optVal] of f.options) {
          if (optVal === vals[f.k] || (f.k === "m" && optVal === "1")) continue;
          rerun({ [f.k]: optVal }, "{v} là kết quả khi chọn nhầm \"{f}\" ({bad} thay vì {cur}).", {
            f: lbl, bad: optionText(f, optVal), cur: optionText(f, vals[f.k]),
          });
        }
      }
    }

    const numFields = vis.filter(f => f.type !== "sel" && f.type !== "date" && f.type !== "list" && typeof vals[f.k] === "number" && Number.isFinite(vals[f.k]));
    for (const f of numFields) {
      const rawLbl = ExamHelper.fieldLabel(spec, f, vals), lbl = T(rawLbl);
      if (PERIOD_KEY_RE.test(f.k) && PERIOD_LABEL_RE.test(rawLbl) && Number.isInteger(vals[f.k])) {
        rerun({ [f.k]: vals[f.k] + 1 }, "{v} là kết quả khi tính dư 1 kỳ (\"{f}\" tăng thêm 1).", { f: lbl });
        if (vals[f.k] - 1 >= 0) {
          rerun({ [f.k]: vals[f.k] - 1 }, "{v} là kết quả khi tính thiếu 1 kỳ (\"{f}\" giảm đi 1).", { f: lbl });
        }
      }
      if ((f.opt || f.type === "pct") && vals[f.k] !== 0) {
        rerun({ [f.k]: 0 }, "{v} là kết quả khi bỏ quên dữ kiện \"{f}\".", { f: lbl });
      }
    }

    for (let i = 0; i < numFields.length; i++) {
      for (let j = i + 1; j < numFields.length; j++) {
        const fi = numFields[i], fj = numFields[j];
        if (fi.type === fj.type && vals[fi.k] !== vals[fj.k]) {
          rerun(
            { [fi.k]: vals[fj.k], [fj.k]: vals[fi.k] },
            "{v} là kết quả khi đảo nhầm \"{a}\" và \"{b}\".",
            { a: T(ExamHelper.fieldLabel(spec, fi, vals)), b: T(ExamHelper.fieldLabel(spec, fj, vals)) }
          );
        }
      }
    }

    res.results.forEach((r, i) => {
      if (i !== idx && r && r.text == null && Number.isFinite(r.v) && !!r.pct === !!tgt.pct && (r.unit || "") === (tgt.unit || "") && r.label !== tgt.label) {
        push(r.v, "{v} là kết quả của chỉ tiêu khác \"{lbl}\".", { lbl: T(r.label) });
      }
    });

    if (!zeroTarget && canBeNegative(tgt)) {
      push(-tgt.v, "{v} là kết quả khi bị ngược dấu (+ / −).", {}, true);
    }

    return out;
  }

  function makeFallbacks(tgt, need, seen, rng) {
    const out = [];
    const step = stepOf(tgt);
    const zeroTarget = Math.abs(tgt.v) <= 1e-9;
    const belowCnt = Math.floor(rng() * (need + 1));

    for (let i = 0; i < need; i++) {
      const dir = i < belowCnt ? -1 : 1;
      let picked = null;
      if (zeroTarget) {
        const mag = tgt.pct ? 0.01 : Math.max(step, 1);
        for (let k = 1; k <= 20; k++) {
          const v = roundToStep(dir * k * mag, tgt);
          const text = fmtValue(tgt, v);
          if (!seen.has(text)) { picked = { text, value: v }; break; }
        }
      } else {
        const pct = 0.04 + rng() * 0.11;
        const baseCand = roundToStep(tgt.v + dir * Math.abs(tgt.v) * pct, tgt);
        const rel0 = Math.abs(baseCand - tgt.v) / Math.abs(tgt.v);
        if (rel0 >= 0.02 && (baseCand > 0) === (tgt.v > 0) && !seen.has(fmtValue(tgt, baseCand))) {
          picked = { text: fmtValue(tgt, baseCand), value: baseCand };
        }
        if (!picked) {
          const delta = Math.max(step, Math.abs(tgt.v) * pct);
          for (const dSign of [dir, -dir]) {
            for (let k = 1; k <= 40; k++) {
              const cand = roundToStep(tgt.v + dSign * k * delta, tgt);
              const text = fmtValue(tgt, cand);
              if (Number.isFinite(cand) && Math.abs(cand) > 1e-12 && (cand > 0) === (tgt.v > 0) && !seen.has(text)) {
                picked = { text, value: cand };
                break;
              }
            }
            if (picked) break;
          }
        }
        // Extreme fallback for tiny integers (e.g. target = 1, d = 0) where same-sign options exhaust quickly.
        if (!picked) {
          const fbStep = Math.max(step, Math.abs(tgt.v) * 0.1, 1);
          for (let k = 1; k <= 40; k++) {
            const cand = roundToStep(tgt.v + k * fbStep, tgt);
            const text = fmtValue(tgt, cand);
            if (!seen.has(text)) { picked = { text, value: cand }; break; }
          }
        }
      }
      if (picked) {
        seen.add(picked.text);
        out.push({ text: picked.text, value: picked.value, why: "" });
      }
    }
    return out;
  }

  function build(spec, vals, res, idx, rng = Math.random) {
    const tgt = res && res.results && res.results[idx];
    if (!tgt || tgt.text != null || !Number.isFinite(tgt.v)) return null;
    const correct = { text: fmtValue(tgt), value: tgt.v, why: "", whyKey: "", params: null, correct: true };
    const seen = new Set([correct.text]);

    const real = shuffle(collectCandidates(spec, vals, res, idx, tgt), rng).slice(0, 3);
    const chosen = real.map(o => {
      seen.add(o.text);
      return { text: o.text, value: o.value, why: T(o.whyKey, o.params), correct: false };
    });

    if (chosen.length < 3) {
      chosen.push(...makeFallbacks(tgt, 3 - chosen.length, seen, rng));
    }

    const options = shuffle([correct, ...chosen], rng);
    const answer = options.findIndex(o => o.correct);
    return {
      options: options.map(({ text, value, why }) => ({ text, value, why })),
      answer,
    };
  }

  // Randomly pick non-m sel variants and generate valid practice numbers; retry on invalid combinations.
  function pickVariant(spec, rng = Math.random) {
    const defs = Calc.defaults(spec);
    const selFields = spec.fields.filter(f => f.type === "sel" && f.k !== "m" && f.options.length > 1);
    if (!selFields.length) return ExamHelper.generatePractice(spec, rng, defs);
    for (let attempt = 0; attempt < 8; attempt++) {
      const base = { ...defs };
      for (const f of selFields) {
        const pick = f.options[Math.floor(rng() * f.options.length)][0];
        base[f.k] = pick;
      }
      const gen = ExamHelper.generatePractice(spec, rng, base);
      if (gen.res && !gen.res.errors.length && ExamHelper.numericResults(gen.res).length) return gen;
    }
    return ExamHelper.generatePractice(spec, rng, defs);
  }

  // Pick a target numeric result, preferring the first result and skipping echoes of input fields or duplicate labels.
  function pickTarget(spec, vals, res, rng = Math.random) {
    const nums = ExamHelper.numericResults(res);
    if (!nums.length) return null;
    const seenLabels = new Set();
    const dedup = nums.filter(x => {
      if (seenLabels.has(x.r.label)) return false;
      seenLabels.add(x.r.label);
      return true;
    });
    const visNums = spec.fields.filter(f =>
      f.type !== "sel" && f.type !== "date" && f.type !== "list" &&
      ExamHelper.fieldVisible(spec, f, vals) &&
      typeof vals[f.k] === "number" && Number.isFinite(vals[f.k])
    );
    const filtered = dedup.filter(x => !visNums.some(f => {
      if ((f.type === "pct") !== !!x.r.pct) return false;
      const diff = Math.abs(x.r.v - vals[f.k]);
      return diff <= Math.max(1e-6, Math.abs(x.r.v) * 1e-6);
    }));
    const pool = filtered.length ? filtered : dedup;
    if (pool.length === 1 || rng() < 0.55) return pool[0];
    return pool[1 + Math.floor(rng() * (pool.length - 1))];
  }

  return { build, pickVariant, pickTarget, fmtValue, fmtBare };
})();
