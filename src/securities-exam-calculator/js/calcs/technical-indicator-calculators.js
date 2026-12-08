// Technical analysis: SMA (list / rolling update), EMA, RSI, MACD histogram, Bollinger, OBV, money flow, Fibonacci, chart-pattern targets.
Calc.add({
  id: "ta-sma", tab: "tech", title: "SMA — trung bình động đơn giản", kw: "sma ma trung binh dong",
  fields: [FP.list("px", "Giá đóng cửa các phiên (cũ → mới)", [20.5, 21.2, 22, 21.8, 23.5]), FP.num("n", "Số phiên n", 5)],
  expect: [[0, 21.8, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số phiên n phải là số nguyên ≥ 1.");
    if (v.px.length < v.n) S.fail("Cần ít nhất {n} giá.", { n: v.n });
    const w = v.px.slice(-v.n), s = mean(w);
    S.raw(`SMA(${v.n}) = (${w.map(x => S.f(x)).join(" + ")}) / ${v.n} = ${S.f(s, 4)}`);
    return [R("SMA", s, 4)];
  },
}, {
  id: "ta-sma-roll", tab: "tech", title: "Cập nhật SMA khi có phiên mới", kw: "sma cap nhat gia bi loai",
  fields: [FP.num("old", "SMA hôm qua", 50), FP.num("nw", "Giá mới", 53), FP.num("out", "Giá bị loại khỏi cửa sổ", 47), FP.num("n", "Số phiên n", 10)],
  expect: [[0, 50.6, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const s = v.old + (v.nw - v.out) / v.n; S.raw(`SMA = ${S.f(v.old)} + (${S.f(v.nw)} − ${S.f(v.out)}) / ${v.n} = ${S.f(s, 4)}`); return [R("SMA mới", s, 4)]; },
}, {
  id: "ta-ema", tab: "tech", title: "EMA — trung bình động hàm mũ", kw: "ema he so lam tron",
  fields: [FP.num("prev", "EMA hôm qua", 40), FP.num("px", "Giá đóng cửa hôm nay", 42.5), FP.num("n", "Số kỳ n", 9)],
  expect: [[0, 40.5, 1e-9], [1, 0.2, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const t = 2 / (v.n + 1), e = v.px * t + v.prev * (1 - t);
    S.raw(`t = 2 / (n + 1) = 2 / ${v.n + 1} = ${S.f(t, 4)}`);
    S.raw(`EMA = ${S.f(v.px)} × ${S.f(t, 4)} + ${S.f(v.prev)} × ${S.f(1 - t, 4)} = ${S.f(e, 4)}`);
    return [R("EMA hôm nay", e, 4), R("Hệ số làm trơn t", t, 4)];
  },
}, {
  id: "ta-rsi", tab: "tech", title: "RSI", kw: "rsi suc manh tuong doi",
  fields: [FP.list("ch", "Mức thay đổi giá từng phiên (+/−)", [1.2, -0.6, 0.9, -0.3, 0.6, -0.3])],
  expect: [[0, 69.2308, 0.0001]], src: "PT-DT-CK",
  solve(v, S) {
    const n = v.ch.length, up = v.ch.filter(x => x > 0), dn = v.ch.filter(x => x < 0).map(x => -x);
    const a = up.reduce((s, x) => s + x, 0) / n, b = dn.reduce((s, x) => s + x, 0) / n;
    S.raw(`A = (${up.map(x => S.f(x)).join(" + ") || 0}) / ${n} = ${S.f(a, 4)};  B = (${dn.map(x => S.f(x)).join(" + ") || 0}) / ${n} = ${S.f(b, 4)}`);
    if (a === 0 && b === 0) S.fail("Giá không đổi trong mọi phiên ⇒ RSI không xác định.");
    if (b === 0) { S.step("Không có phiên giảm ⇒ RSI = 100."); return [R("RSI", 100, 2)]; }
    const rsi = 100 - 100 / (1 + a / b);
    S.raw(`RS = A / B = ${S.f(a / b, 4)};  RSI = 100 − 100 / (1 + RS) = ${S.f(rsi, 2)}`);
    S.step(rsi >= 70 ? "RSI ≥ 70: vùng quá mua." : rsi <= 30 ? "RSI ≤ 30: vùng quá bán." : "RSI giữa 30 và 70: trung tính.");
    return [R("RSI", rsi, 2), R("RS", a / b, 4)];
  },
}, {
  id: "ta-macd-bollinger", tab: "tech", title: "MACD-Histogram & dải Bollinger", kw: "macd histogram tin hieu bollinger",
  fields: [FP.num("e12", "EMA(12)", 25.4), FP.num("e26", "EMA(26)", 24.1), FP.num("sig", "Đường tín hiệu EMA(9) của MACD", 1), FP.num("sma", "SMA (Bollinger)", 50), FP.num("sd", "Độ lệch chuẩn giá", 1.5), FP.num("k", "Số lần độ lệch chuẩn", 2)],
  expect: [[0, 0.3, 1e-9], [2, 53, 1e-9], [3, 47, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const macd = v.e12 - v.e26;
    S.raw(`MACD = ${S.f(v.e12)} − ${S.f(v.e26)} = ${S.f(macd, 4)};  MACD-H = MACD − ${S.f(v.sig)} = ${S.f(macd - v.sig, 4)}`);
    S.raw(`${T("Dải trên")} = ${S.f(v.sma)} + ${S.f(v.k)} × ${S.f(v.sd)} = ${S.f(v.sma + v.k * v.sd, 4)};  ${T("Dải dưới")} = ${S.f(v.sma - v.k * v.sd, 4)}`);
    return [R("MACD-Histogram", macd - v.sig, 4), R("MACD", macd, 4), R("Dải Bollinger trên", v.sma + v.k * v.sd, 4), R("Dải Bollinger dưới", v.sma - v.k * v.sd, 4)];
  },
}, {
  id: "ta-obv-mf", tab: "tech", title: "OBV & dòng tiền MF", kw: "obv on balance volume mfi money flow",
  fields: [FP.num("obv0", "OBV ban đầu", 10000), FP.list("dir", "Hướng giá các phiên (+1 tăng, −1 giảm, 0 đứng)", [1, -1, 0, 1]), FP.list("vol", "Khối lượng các phiên", [3000, 2500, 1800, 4000]),
    FP.num("h", "Giá cao nhất (MF)", 34), FP.num("l", "Giá thấp nhất (MF)", 29), FP.num("c", "Giá đóng cửa (MF)", 33), FP.num("m", "Khối lượng (MF)", 10000)],
  expect: [[0, 14500, 1e-9], [1, 320000, 1e-6]], src: "PT-DT-CK",
  solve(v, S) {
    if (v.dir.length !== v.vol.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const obv = v.dir.reduce((s, d, i) => s + Math.sign(d) * v.vol[i], v.obv0), tp = (v.h + v.l + v.c) / 3;
    S.raw(`OBV = ${S.f(v.obv0)} ${v.dir.map((d, i) => (d > 0 ? "+ " : d < 0 ? "− " : "± 0 × ") + S.f(v.vol[i])).join(" ")} = ${S.f(obv)}`);
    S.raw(`P* = (${S.f(v.h)} + ${S.f(v.l)} + ${S.f(v.c)}) / 3 = ${S.f(tp, 4)};  MF = P* × m = ${S.f(tp * v.m, 2)}`);
    return [R("OBV", obv, 0), R("Dòng tiền MF", tp * v.m, 2)];
  },
}, {
  id: "ta-fibonacci", tab: "tech", title: "Thoái lui Fibonacci", kw: "fibonacci thoai lui 61,8 38,2",
  fields: [FP.num("lo", "Đáy", 20), FP.num("hi", "Đỉnh", 50), FP.sel("dir", "Xu hướng", "up", [["up", "Tăng (đáy → đỉnh)"], ["down", "Giảm (đỉnh → đáy)"]])],
  expect: [[0, 31.46, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const span = v.hi - v.lo, lv = [0.618, 0.236, 0.382, 0.5, 0.786];
    S.step("Biên độ = {h} − {l} = {s}", { h: S.f(v.hi), l: S.f(v.lo), s: S.f(span) });
    return lv.map(k => {
      const p = v.dir === "up" ? v.hi - k * span : v.lo + k * span;
      S.raw(`${S.f(k * 100, 1)}%: ${v.dir === "up" ? `${S.f(v.hi)} − ${S.f(k)} × ${S.f(span)}` : `${S.f(v.lo)} + ${S.f(k)} × ${S.f(span)}`} = ${S.f(p, 2)}`);
      return R(T("Mức {k}%", { k: S.f(k * 100, 1) }), p, 2);
    });
  },
}, {
  id: "ta-pattern", tab: "tech", title: "Giá mục tiêu theo mô hình giá", kw: "dau vai hai dinh hai day co chu nhat muc tieu",
  fields: [FP.sel("kind", "Mô hình", "hs", [["hs", "Đầu – vai (đỉnh)"], ["ihs", "Đầu – vai ngược"], ["dtop", "Hai đỉnh"], ["dbot", "Hai đáy"], ["flag", "Cờ / cờ đuôi nheo (tăng)"], ["rectUp", "Chữ nhật — bứt lên"], ["rectDn", "Chữ nhật — phá xuống"]]),
    FP.num("a", "Đỉnh đầu / đỉnh / đáy mô hình (hoặc chân cột cờ)", 68), FP.num("b", "Đường viền cổ / đáy giữa / đỉnh cột cờ / cạnh kia", 52), FP.num("brk", "Điểm bứt phá (chỉ mô hình cờ)", "", { opt: true })],
  expect: [[0, 36, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const h = Math.abs(v.a - v.b), k = v.kind;
    S.step("Chiều cao mô hình A = |{a} − {b}| = {h}", { a: S.f(v.a), b: S.f(v.b), h: S.f(h) });
    if (k === "flag") {
      if (!Number.isFinite(v.brk)) S.fail("Mô hình cờ cần điểm bứt phá.");
      S.raw(`${S.f(v.brk)} + ${S.f(h)} = ${S.f(v.brk + h)}`); return [R("Giá mục tiêu", v.brk + h, 2)];
    }
    const down = k === "hs" || k === "dtop" || k === "rectDn", base = k === "rectUp" ? Math.max(v.a, v.b) : k === "rectDn" ? Math.min(v.a, v.b) : v.b, t = down ? base - h : base + h;
    S.raw(`${S.f(base)} ${down ? "−" : "+"} ${S.f(h)} = ${S.f(t)}`);
    return [R("Giá mục tiêu", t, 2)];
  },
}, {
  id: "ta-stochastic", tab: "tech", title: "Stochastic %K & Williams %R", kw: "stochastic %k %d williams %r qua mua qua ban",
  fields: [FP.num("hi", "Giá cao nhất n phiên", 60), FP.num("lo", "Giá thấp nhất n phiên", 40), FP.num("c", "Giá đóng cửa hiện hành", 55)],
  expect: [[0, 75, 1e-9], [1, -25, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    if (!(v.hi > v.lo)) S.fail("Giá cao nhất phải lớn hơn giá thấp nhất.");
    if (v.c < v.lo || v.c > v.hi) S.fail("Giá đóng cửa phải nằm trong [giá thấp nhất, giá cao nhất].");
    const k = (v.c - v.lo) / (v.hi - v.lo) * 100, wr = (v.hi - v.c) / (v.hi - v.lo) * -100;
    S.raw(`%K = (C − Ln) / (Hn − Ln) × 100 = (${S.f(v.c)} − ${S.f(v.lo)}) / (${S.f(v.hi)} − ${S.f(v.lo)}) × 100 = ${S.f(k, 2)}`);
    S.raw(`%R = (Hn − C) / (Hn − Ln) × (−100) = ${S.f(wr, 2)}`);
    S.step("%D = trung bình 3 phiên của %K; %K > 80 quá mua, < 20 quá bán.");
    return [R("Stochastic %K", k, 2), R("Williams %R", wr, 2)];
  },
}, {
  id: "ta-fib-projection", tab: "tech", title: "Fibonacci Projection (mở rộng)", kw: "fibonacci projection mo rong 1,618 muc tieu song",
  fields: [FP.num("a", "Điểm A (bắt đầu sóng)", 20), FP.num("b", "Điểm B (kết thúc sóng)", 30), FP.num("c", "Điểm C (kết thúc điều chỉnh)", 26)],
  expect: [[2, 42.18, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const span = v.b - v.a;
    S.step("Biên độ sóng AB = {b} − {a} = {s}", { a: S.f(v.a), b: S.f(v.b), s: S.f(span) });
    return [0.618, 1, 1.618, 2.618].map(k => {
      const p = v.c + k * span;
      S.raw(`${S.f(k * 100, 1)}%: ${S.f(v.c)} + ${S.f(k)} × ${S.f(span)} = ${S.f(p, 2)}`);
      return R(T("Mức {k}%", { k: S.f(k * 100, 1) }), p, 2);
    });
  },
});
