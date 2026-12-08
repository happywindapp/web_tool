// Option pricing (binomial, Black-Scholes-Merton), bounds & put-call parity, option strategies, FRA, interest-rate swap, cap/floor.
const normCdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? 1 - p : p; };
const OPT_TYPE = () => FP.sel("type", "Loại", "call", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]);
const payoff = (type, s, k) => Math.max(type === "call" ? s - k : k - s, 0);

Calc.add({
  id: "ps-binomial", tab: "margin", title: "Định giá quyền chọn kiểu Châu Âu — mô hình nhị thức", kw: "nhi thuc binomial xac suat trung lap rui ro u d quyen chon chau au 1 2 giai doan",
  fields: [OPT_TYPE(), FP.num("s", "Giá tài sản cơ sở S0", 40000), FP.num("su", "Giá sau 1 kỳ nếu tăng (Su)", 42000), FP.num("sd", "Giá sau 1 kỳ nếu giảm (Sd)", 38000),
    FP.num("k", "Giá thực hiện K", 39000), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 8), FP.num("dt", "Độ dài 1 kỳ (tháng)", 1),
    FP.sel("n", "Số giai đoạn", "1", [["1", "1 giai đoạn"], ["2", "2 giai đoạn"]])],
  expect: [[0, 1689.7, 0.5]], src: ["PS", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const u = v.su / v.s, d = v.sd / v.s, t = v.dt / 12, g = Math.exp(v.r * t), n = Number(v.n);
    if (!(d < g && g < u)) S.fail("Cần d < e^(r×t) < u, nếu không sẽ có cơ hội kinh doanh chênh lệch giá.");
    const p = (g - d) / (u - d);
    S.raw(`u = ${S.f(v.su)} / ${S.f(v.s)} = ${S.f(u)};  d = ${S.f(v.sd)} / ${S.f(v.s)} = ${S.f(d)}`);
    S.raw(`π = (e^(r×t) − d) / (u − d) = (${S.f(g, 6)} − ${S.f(d)}) / (${S.f(u)} − ${S.f(d)}) = ${S.f(p, 6)}`);
    let f;
    if (n === 1) {
      const fu = payoff(v.type, v.su, v.k), fd = payoff(v.type, v.sd, v.k);
      S.raw(`fu = ${S.f(fu)};  fd = ${S.f(fd)}`);
      f = (p * fu + (1 - p) * fd) / g;
      S.raw(`f = e^(−r×t) × [π × fu + (1 − π) × fd] = ${S.f(f, 4)}`);
    } else {
      const fuu = payoff(v.type, v.s * u * u, v.k), fud = payoff(v.type, v.s * u * d, v.k), fdd = payoff(v.type, v.s * d * d, v.k);
      S.raw(`Suu = ${S.f(v.s * u * u)} → fuu = ${S.f(fuu)};  Sud = ${S.f(v.s * u * d)} → fud = ${S.f(fud)};  Sdd = ${S.f(v.s * d * d)} → fdd = ${S.f(fdd)}`);
      f = (p * p * fuu + 2 * p * (1 - p) * fud + (1 - p) ** 2 * fdd) / (g * g);
      S.raw(`f = e^(−2r×t) × [π² × fuu + 2π(1 − π) × fud + (1 − π)² × fdd] = ${S.f(f, 4)}`);
    }
    return [R("Giá quyền chọn", f, 2), R("Xác suất trung lập rủi ro π", p, 6), R("Hệ số tăng u", u, 4), R("Hệ số giảm d", d, 4)];
  },
}, {
  id: "ps-bsm", tab: "margin", title: "Định giá quyền chọn Black-Scholes-Merton", kw: "black scholes merton bsm d1 d2 n(d1) delta quyen chon chau au khong tra co tuc",
  fields: [FP.num("s0", "Giá tài sản cơ sở S0", 92500), FP.num("k", "Giá thực hiện K", 100000), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 12),
    FP.rate("sigma", "Độ biến động σ / năm", 52.3), FP.num("months", "Thời hạn T (tháng)", 1),
    { ...FP.list("divs", "Cổ tức trong thời hạn (tuỳ chọn)", []), opt: true }, { ...FP.list("tdivs", "Thời điểm trả từng cổ tức (tháng)", []), opt: true }],
  expect: [[0, 3082.06, 0.01]], src: ["PS", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    v.t = v.months / 12;
    if (!(v.s0 > 0 && v.k > 0 && v.sigma > 0 && v.t > 0)) S.fail("S0, K, σ và T phải lớn hơn 0.");
    if (v.divs.length !== v.tdivs.length) S.fail("Số khoản cổ tức và số thời điểm phải bằng nhau.");
    if (v.tdivs.some(x => x < 0 || x > v.months)) S.fail("Thời điểm trả cổ tức phải nằm trong thời hạn quyền chọn.");
    const pvd = v.divs.reduce((a, d, i) => a + d * Math.exp(-v.r * v.tdivs[i] / 12), 0), sn = pvd ? "S*" : "S0";
    v.s = v.s0 - pvd;
    if (!(v.s > 0)) S.fail("PV cổ tức phải nhỏ hơn S0.");
    if (pvd) S.raw(`S* = S0 − PV(${T("cổ tức")}) = ${S.f(v.s0)} − ${S.f(pvd, 2)} = ${S.f(v.s, 2)}`);
    const sq = v.sigma * Math.sqrt(v.t), d1 = (Math.log(v.s / v.k) + (v.r + v.sigma ** 2 / 2) * v.t) / sq, d2 = d1 - sq, pk = v.k * Math.exp(-v.r * v.t);
    const c = v.s * normCdf(d1) - pk * normCdf(d2), p = pk * normCdf(-d2) - v.s * normCdf(-d1);
    S.raw(`d1 = [ln(${sn}/K) + (r + σ²/2)T] / (σ√T) = ${S.f(d1)};  d2 = d1 − σ√T = ${S.f(d2)}`);
    S.raw(`N(d1) = ${S.f(normCdf(d1))};  N(d2) = ${S.f(normCdf(d2))};  K·e^(−rT) = ${S.f(pk)}`);
    S.raw(`C = ${sn}·N(d1) − K·e^(−rT)·N(d2) = ${S.f(c)};  P = K·e^(−rT)·N(−d2) − ${sn}·N(−d1) = ${S.f(p)}`);
    S.step(pvd ? "Kiểm tra ngang giá: C + K·e^(−rT) = P + S*." : "Kiểm tra ngang giá: C + K·e^(−rT) = P + S0.");
    return [R("Giá quyền chọn mua C", c, 4), R("Giá quyền chọn bán P", p, 4), R("d1", d1, 4), R("d2", d2, 4), R("Delta quyền chọn mua N(d1)", normCdf(d1), 4), R("Delta quyền chọn bán N(d1) − 1", normCdf(d1) - 1, 4)];
  },
}, {
  id: "ps-option-bounds", tab: "margin", title: "Cận dưới giá quyền chọn & ngang giá put–call (kinh doanh chênh lệch)", kw: "ngang gia quyen chon put call parity can duoi arbitrage co tuc ban khong",
  fields: [FP.num("s", "Giá cổ phiếu S0", 64), FP.num("k", "Giá thực hiện K", 60), FP.rate("r", "Lãi suất phi rủi ro gộp liên tục / năm", 10), FP.num("t", "Thời hạn (tháng)", 4),
    FP.num("div", "Cổ tức trong thời hạn", 0.8), FP.num("tdiv", "Cổ tức trả sau (tháng)", 3), FP.num("c", "Giá quyền chọn mua C", 5), FP.num("p", "Giá quyền chọn bán P (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 5.186786, 0.000001]], src: ["PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.div && !(v.tdiv >= 0 && v.tdiv <= v.t)) S.fail("Thời điểm trả cổ tức phải nằm trong thời hạn quyền chọn.");
    const pk = v.k * Math.exp(-v.r * v.t / 12), pd = v.div * Math.exp(-v.r * v.tdiv / 12), lowC = v.s - pd - pk;
    S.raw(`PV(K) = ${S.f(v.k)} × e^(−${S.p(v.r)} × ${S.f(v.t)}/12) = ${S.f(pk)};  PV(D) = ${S.f(v.div)} × e^(−${S.p(v.r)} × ${S.f(v.tdiv)}/12) = ${S.f(pd)}`);
    S.raw(`${T("Cận dưới")} C ≥ S0 − PV(D) − PV(K) = ${S.f(v.s)} − ${S.f(pd)} − ${S.f(pk)} = ${S.f(lowC)}`);
    const out = [R("Cận dưới giá quyền chọn mua", Math.max(lowC, 0), 4)];
    if (v.c < lowC) { S.step("C = {c} < cận dưới ⇒ có arbitrage: bán khống cổ phiếu, mua quyền chọn mua, mua trái phiếu (cho vay) kỳ hạn bằng thời hạn quyền chọn.", { c: S.f(v.c) }); out.push(RT("Arbitrage?", T("Có"))); }
    else { S.step("C = {c} ≥ cận dưới ⇒ không có arbitrage theo cận dưới.", { c: S.f(v.c) }); out.push(RT("Arbitrage?", T("Không"))); }
    const fairP = v.c + pk + pd - v.s;
    if (fairP >= 0) { S.raw(`P = C + PV(K) + PV(D) − S0 = ${S.f(fairP)}`); out.push(R("Giá quyền chọn bán theo ngang giá", fairP, 4)); }
    if (Number.isFinite(v.p)) S.step(v.p > fairP ? "P thị trường đắt hơn ngang giá ⇒ bán quyền chọn bán, bán khống cổ phiếu, mua quyền chọn mua, cho vay PV(K) + PV(D)." : v.p < fairP ? "P thị trường rẻ hơn ngang giá ⇒ mua quyền chọn bán, mua cổ phiếu, bán quyền chọn mua, vay PV(K) + PV(D)." : "P khớp ngang giá ⇒ không có arbitrage.");
    return out;
  },
}, {
  id: "ps-option-strategy", tab: "margin", title: "Chiến lược quyền chọn: lãi/lỗ, lãi tối đa, lỗ tối đa, hoà vốn", kw: "chien luoc quyen chon covered call protective put bull spread bear spread straddle strangle hoa von",
  fields: [FP.sel("kind", "Chiến lược", "bull", [["covered", "Covered call: mua CP + bán call K1"], ["protective", "Protective put: mua CP + mua put K1"],
    ["bull", "Bull spread: mua call K1, bán call K2"], ["bear", "Bear spread: mua put K2, bán put K1"], ["straddle", "Straddle: mua call + put cùng K1"], ["strangle", "Strangle: mua put K1 + call K2"]]),
    FP.num("s0", "Giá mua cổ phiếu (covered / protective)", 50000), FP.num("k1", "Giá thực hiện K1", 50000), FP.num("p1", "Phí quyền chọn theo K1", 3000),
    FP.num("k2", "Giá thực hiện K2 (K2 > K1)", 55000), FP.num("p2", "Phí quyền chọn thứ 2 (theo K2; put của straddle)", 1200), FP.num("st", "Giá cổ phiếu khi đáo hạn ST", 54000)],
  expect: [[1, 3200, 1e-9], [2, -1800, 1e-9]], src: ["PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const L = { covered: [["stock", 1, 0, v.s0], ["call", -1, v.k1, v.p1]], protective: [["stock", 1, 0, v.s0], ["put", 1, v.k1, v.p1]],
      bull: [["call", 1, v.k1, v.p1], ["call", -1, v.k2, v.p2]], bear: [["put", 1, v.k2, v.p2], ["put", -1, v.k1, v.p1]],
      straddle: [["call", 1, v.k1, v.p1], ["put", 1, v.k1, v.p2]], strangle: [["put", 1, v.k1, v.p1], ["call", 1, v.k2, v.p2]] }[v.kind];
    if (["bull", "bear", "strangle"].includes(v.kind) && !(v.k2 > v.k1)) S.fail("Cần K2 > K1.");
    const leg = ([t, q, k, c], x) => q * ((t === "stock" ? x : payoff(t, x, k)) - c), eps = 1e-9 * Math.max(1, v.s0, v.k1, v.k2);
    const pl = x => L.reduce((a, l) => a + leg(l, x), 0), kinks = [...new Set([0, v.k1, v.k2, ...L.map(l => l[2])])].filter(x => x >= 0).sort((a, b) => a - b);
    const top = kinks[kinks.length - 1], slope = pl(top + 1) - pl(top), vals = kinks.map(pl);
    const max = slope > 1e-9 ? Infinity : Math.max(...vals), min = Math.min(...vals), be = [];
    const pts = [...kinks, top + 1e9];
    for (let i = 0; i + 1 < pts.length; i++) { const a = pl(pts[i]), b = pl(pts[i + 1]); if (Math.abs(a) < eps) { if (!be.includes(pts[i])) be.push(pts[i]); } else if (Math.abs(b) >= eps && a * b < 0) be.push(pts[i] + (pts[i + 1] - pts[i]) * a / (a - b)); }
    S.step("Các vị thế: {l}", { l: L.map(([t, q, k, c]) => (q > 0 ? T("mua") : T("bán")) + " " + (t === "stock" ? T("cổ phiếu") + " " + S.f(c) : t + " K = " + S.f(k) + ", " + T("phí") + " " + S.f(c))).join("; ") });
    S.raw(`${T("Lãi/lỗ tại")} ST = ${S.f(v.st)}: ${L.map(l => S.f(leg(l, v.st))).join(" + ")} = ${S.f(pl(v.st))}`);
    S.step("Lãi/lỗ là hàm tuyến tính từng đoạn, cực trị nằm tại các giá thực hiện hoặc khi ST → 0 / ST → ∞.");
    return [R("Lãi / lỗ tại ST", pl(v.st), 2), max === Infinity ? RT("Lãi tối đa", T("Không giới hạn")) : R("Lãi tối đa", max, 2), R("Lỗ tối đa (âm)", min, 2),
      RT("Điểm hoà vốn", be.map(x => S.f(x, 2)).join("; ") || "—")];
  },
}, {
  id: "ps-fra-rate", tab: "margin", title: "Lãi suất kỳ hạn (FRA) từ lãi suất ngắn hạn & dài hạn", kw: "fra lai suat ky han forward rate agreement ngan han dai han so ngay",
  fields: [FP.rate("rs", "Lãi suất ngắn hạn rS / năm", 5), FP.num("ds", "Số ngày ngắn hạn DS", 90), FP.rate("rl", "Lãi suất dài hạn rL / năm", 6), FP.num("dl", "Số ngày dài hạn DL", 270), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 0.064198, 0.000001]], src: "PS",
  solve(v, S) {
    if (!(v.dl > v.ds)) S.fail("Số ngày dài hạn phải lớn hơn số ngày ngắn hạn.");
    const fr = ((1 + v.rl * v.dl / v.b) / (1 + v.rs * v.ds / v.b) - 1) * v.b / (v.dl - v.ds);
    S.raw(`FR = [(1 + rL×DL/B) / (1 + rS×DS/B) − 1] × B/(DL − DS) = [(1 + ${S.p(v.rl)}×${S.f(v.dl)}/${S.f(v.b)}) / (1 + ${S.p(v.rs)}×${S.f(v.ds)}/${S.f(v.b)}) − 1] × ${S.f(v.b)}/${S.f(v.dl - v.ds)} = ${S.p(fr, 4)}`);
    return [RP("Lãi suất kỳ hạn FR", fr, 4)];
  },
}, {
  id: "ps-fra-value", tab: "margin", title: "Giá trị FRA khi đáo hạn (bên mua)", kw: "fra thanh toan dao han ben mua lai suat tham chieu thoa thuan chiet khau",
  fields: [FP.rate("rref", "Lãi suất tham chiếu rtc", 9), FP.rate("rfra", "Lãi suất thoả thuận rFRA", 8.5), FP.num("m", "Giá trị danh nghĩa M", 10e6),
    FP.num("days", "Số ngày kỳ hạn khoản vay cơ sở T", 180), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 23923.444976, 0.000001]], src: "PS",
  solve(v, S) {
    const diff = (v.rref - v.rfra) * v.m * v.days / v.b, val = diff / (1 + v.rref * v.days / v.b);
    S.raw(`${T("Chênh lệch lãi")} = (${S.p(v.rref)} − ${S.p(v.rfra)}) × ${S.f(v.m)} × ${S.f(v.days)}/${S.f(v.b)} = ${S.f(diff, 2)}`);
    S.raw(`VF = ${S.f(diff, 2)} / (1 + ${S.p(v.rref)} × ${S.f(v.days)}/${S.f(v.b)}) = ${S.f(val, 2)}`);
    S.step(val >= 0 ? "VF > 0 ⇒ bên mua FRA nhận tiền (lãi suất thị trường cao hơn mức thoả thuận)." : "VF < 0 ⇒ bên mua FRA trả tiền cho bên bán.");
    return [R("Giá trị FRA VF (thanh toán đầu kỳ)", val, 2), R("Chênh lệch lãi cuối kỳ", diff, 2)];
  },
}, {
  id: "ps-cap-floor", tab: "margin", title: "Quyền chọn lãi suất trần / sàn (cap, floor)", kw: "cap floor quyen chon lai suat tran san collar",
  fields: [FP.sel("type", "Loại", "cap", [["cap", "Lãi suất trần (cap)"], ["floor", "Lãi suất sàn (floor)"]]), FP.rate("l", "Lãi suất thị trường L", 7), FP.rate("x", "Lãi suất thực hiện R", 6),
    FP.num("p", "Vốn gốc danh nghĩa P", 30e6), FP.num("d", "Số ngày trong kỳ D", 92), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 76666.666667, 0.000001]], src: "PS",
  solve(v, S) {
    const gap = v.type === "cap" ? v.l - v.x : v.x - v.l, val = Math.max(gap, 0) * v.d / v.b * v.p;
    S.raw(`V = max(${v.type === "cap" ? "L − R" : "R − L"}, 0) × D/B × P = max(${S.p(gap)}, 0) × ${S.f(v.d)}/${S.f(v.b)} × ${S.f(v.p)} = ${S.f(val, 2)}`);
    S.step(val > 0 ? "Quyền có lợi ⇒ người mua nhận khoản chênh lệch." : "Quyền không có lợi ⇒ người mua không nhận gì, chỉ mất phí.");
    return [R("Giá trị quyền chọn khi thực hiện", val, 2)];
  },
}, {
  id: "ps-irs-swap", tab: "margin", title: "Hoán đổi lãi suất — thanh toán ròng mỗi kỳ", kw: "hoan doi lai suat swap co dinh tha noi thanh toan rong",
  fields: [FP.num("p", "Giá trị danh nghĩa", 200e9), FP.rate("fixed", "Lãi suất cố định", 7), FP.rate("float", "Lãi suất thả nổi kỳ này", 6.2),
    FP.num("d", "Số ngày trong kỳ D", 180), FP.num("b", "Số ngày quy ước / năm (B)", 360)],
  expect: [[0, 800e6, 0.001]], src: "PS",
  solve(v, S) {
    const fix = v.p * v.fixed * v.d / v.b, flo = v.p * v.float * v.d / v.b, net = fix - flo;
    S.raw(`${T("Lãi cố định")} = ${S.f(v.p)} × ${S.p(v.fixed)} × ${S.f(v.d)}/${S.f(v.b)} = ${S.f(fix, 0)}`);
    S.raw(`${T("Lãi thả nổi")} = ${S.f(v.p)} × ${S.p(v.float)} × ${S.f(v.d)}/${S.f(v.b)} = ${S.f(flo, 0)}`);
    S.step(net >= 0 ? "Chỉ thanh toán phần chênh lệch: bên trả lãi cố định trả {n} cho bên trả lãi thả nổi." : "Chỉ thanh toán phần chênh lệch: bên trả lãi thả nổi trả {n} cho bên trả lãi cố định.", { n: S.f(Math.abs(net), 0) });
    return [R("Bên trả cố định trả ròng (âm = nhận)", net, 0), R("Lãi cố định", fix, 0), R("Lãi thả nổi", flo, 0)];
  },
});
