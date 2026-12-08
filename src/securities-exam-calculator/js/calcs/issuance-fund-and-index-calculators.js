// Primary market & funds & indices: bond auction (uniform / multiple rate), NAV & premium/discount & expense ratio, price indices, net settlement.
Calc.add({
  id: "is-bond-auction", tab: "issue", title: "Đấu thầu trái phiếu (lãi suất trúng thầu)", kw: "dau thau trai phieu canh tranh phi canh tranh lai suat thong nhat da gia",
  fields: [FP.num("total", "Khối lượng gọi thầu", 200), FP.rate("nc", "Tỷ lệ dành cho không cạnh tranh", 30), FP.list("amt", "Khối lượng đặt thầu cạnh tranh", [70, 20, 60, 90, 80]),
    FP.list("rate", "Lãi suất đặt thầu tương ứng (%)", [8.4, 8.5, 8.6, 8.7, 9]), FP.sel("mode", "Phương thức", "uniform", [["uniform", "Lãi suất thống nhất"], ["multi", "Đa lãi suất"]])],
  expect: [[0, 0.086, 1e-9]], src: ["CBTTCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.amt.length !== v.rate.length) S.fail("Hai danh sách phải cùng số phần tử.");
    let left = v.total * (1 - v.nc), cut = null, cost = 0, won = 0;
    S.step("Phần cạnh tranh = {t} × (1 − {nc}) = {c}; xét lãi suất từ thấp lên:", { t: S.f(v.total), nc: S.p(v.nc), c: S.f(left) });
    const bids = v.amt.map((a, i) => ({ a, r: v.rate[i] })).sort((x, y) => x.r - y.r);
    for (const r of [...new Set(bids.map(b => b.r))]) {
      if (left <= 0) break;
      const g = bids.filter(b => b.r === r), want = g.reduce((s, b) => s + b.a, 0), give = Math.min(want, left);
      // Bids tied at the cut-off rate share the remainder pro rata.
      for (const b of g) S.raw(`${S.f(r)}%: ${S.f(give * b.a / want, 4)} / ${S.f(b.a)}`);
      left -= give; won += give; cost += give * r; cut = r;
      S.raw(`→ ${T("còn")} ${S.f(left)}`);
    }
    if (cut == null) S.fail("Không có đặt thầu hợp lệ.");
    if (left > 0) S.step("Đặt thầu không đủ khối lượng — còn thiếu {x}.", { x: S.f(left) });
    S.step(v.mode === "uniform" ? "Mọi người trúng thầu (kể cả không cạnh tranh) hưởng lãi suất cao nhất trúng thầu {r}%." : "Đa lãi suất: mỗi người trúng ở lãi suất mình đặt; không cạnh tranh hưởng lãi suất bình quân {a}%.", { r: S.f(cut), a: S.f(cost / won, 4) });
    return [RP("Lãi suất trúng thầu (cao nhất)", cut / 100), RP("Lãi suất bình quân gia quyền", cost / won / 100, 4), R("Khối lượng cạnh tranh trúng", won, 2)];
  },
}, {
  id: "is-nav", tab: "issue", title: "NAV chứng chỉ quỹ, chiết khấu / thặng dư", kw: "nav ccq chung chi quy chiet khau thang du quy dong",
  fields: [FP.num("assets", "Tổng giá trị tài sản", 50e9), FP.num("liab", "Tổng nợ phải trả", 2e9), FP.num("units", "Số chứng chỉ quỹ lưu hành", 4e6), FP.num("mp", "Giá thị trường CCQ (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 12000, 1e-9]], src: ["CBTTCK", "QLQ", "CCHN-QLQ"],
  solve(v, S) {
    const nav = v.assets - v.liab, per = nav / v.units, out = [R("NAV / chứng chỉ quỹ", per, 2), R("NAV của quỹ", nav, 0)];
    S.raw(`NAV = ${S.f(v.assets)} − ${S.f(v.liab)} = ${S.f(nav)};  NAV/CCQ = ${S.f(nav)} / ${S.f(v.units)} = ${S.f(per, 2)}`);
    if (Number.isFinite(v.mp)) {
      const d = (v.mp - per) / per;
      S.step(d < 0 ? "Giá thị trường < NAV ⇒ chiết khấu {x}" : "Giá thị trường ≥ NAV ⇒ thặng dư {x}", { x: S.p(Math.abs(d)) });
      out.push(RP(d < 0 ? "Mức chiết khấu" : "Mức thặng dư", Math.abs(d)));
    }
    return out;
  },
}, {
  id: "is-nav-portfolio", tab: "issue", title: "NAV từ danh mục chứng khoán", kw: "nav danh muc quy dau tu tien mat no",
  fields: [FP.num("cash", "Tiền mặt", 3.3e6), FP.list("q", "Số cổ phiếu từng mã", [1000, 20500, 14000, 4200]), FP.list("p", "Giá từng mã", [35000, 34800, 44000, 31500]),
    FP.num("liab", "Các khoản nợ", 500e6), FP.num("units", "Số chứng chỉ quỹ", 2e6)],
  expect: [[0, 500, 1e-9], [1, 1e9, 1e-3]], src: ["CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.q.length !== v.p.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const sec = v.q.reduce((s, q, i) => s + q * v.p[i], 0), nav = v.cash + sec - v.liab;
    S.raw(v.q.map((q, i) => `${S.f(q)} × ${S.f(v.p[i])}`).join(" + ") + ` = ${S.f(sec)}`);
    S.raw(`NAV = ${S.f(v.cash)} + ${S.f(sec)} − ${S.f(v.liab)} = ${S.f(nav)};  NAV/CCQ = ${S.f(nav / v.units, 2)}`);
    return [R("NAV / chứng chỉ quỹ", nav / v.units, 2), R("NAV của quỹ", nav, 0)];
  },
}, {
  id: "is-expense", tab: "issue", title: "Tỷ lệ chi phí quỹ", kw: "expense ratio ty le chi phi quy",
  fields: [FP.num("cost", "Tổng chi phí hoạt động", 30), FP.num("aum", "Tổng tài sản quản lý", 1500)],
  expect: [[0, 0.02, 1e-9]], src: "CBTTCK",
  solve(v, S) { S.raw(`${S.f(v.cost)} / ${S.f(v.aum)} = ${S.p(v.cost / v.aum)}`); return [RP("Tỷ lệ chi phí", v.cost / v.aum)]; },
}, {
  id: "is-index", tab: "issue", title: "Chỉ số giá (vốn hoá / bình quân giá)", kw: "chi so gia vn-index binh quan gia quyen gia tri dow jones ngay goc",
  fields: [FP.list("q", "Số CP niêm yết (quyền số) từng mã", [10, 12]), FP.list("p0", "Giá kỳ gốc từng mã", [20, 21]), FP.list("p1", "Giá kỳ tính từng mã", [21, 25]), FP.num("base", "Chỉ số ngày gốc", 100)],
  expect: [[0, 112.8319, 0.0001]], src: ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.q.length !== v.p0.length || v.q.length !== v.p1.length) S.fail("Các danh sách phải cùng số phần tử.");
    const a = v.q.reduce((s, q, i) => s + q * v.p1[i], 0), b = v.q.reduce((s, q, i) => s + q * v.p0[i], 0), i1 = a / b * v.base;
    S.raw(`Σ q × P1 = ${S.f(a)};  Σ q × P0 = ${S.f(b)};  I = ${S.f(a)} / ${S.f(b)} × ${S.f(v.base)} = ${S.f(i1, 2)}`);
    const pw = v.p1.reduce((s, x) => s + x, 0) / v.p0.reduce((s, x) => s + x, 0) * v.base;
    S.step("Bình quân giá giản đơn (kiểu Dow): Σ P1 / Σ P0 × {b} = {x}", { b: S.f(v.base), x: S.f(pw, 2) });
    S.step("Mã mới niêm yết, giao dịch phiên đầu chưa đưa vào rổ tính chỉ số trong ngày đó.");
    return [R("Chỉ số (bình quân gia quyền giá trị)", i1, 2), R("Chỉ số bình quân giá giản đơn", pw, 2)];
  },
}, {
  id: "is-index-weights", tab: "issue", title: "Chỉ số giá Laspeyres, Paasche, Fisher", kw: "chi so gia laspeyres paasche fisher quyen so khoi luong ky goc ky bao cao",
  fields: [FP.list("q0", "Khối lượng kỳ gốc từng mã", [1, 2]), FP.list("q1", "Khối lượng kỳ báo cáo từng mã", [2, 3]), FP.list("p0", "Giá kỳ gốc từng mã", [10, 20]),
    FP.list("p1", "Giá kỳ báo cáo từng mã", [12, 22]), FP.num("base", "Chỉ số ngày gốc", 100)],
  expect: [[0, 112, 1e-9], [1, 112.5, 1e-9]], src: ["CBTTCK", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const n = v.p0.length;
    if (![v.q0, v.q1, v.p1].every(a => a.length === n)) S.fail("Các danh sách phải cùng số phần tử.");
    const dot = (q, p) => q.reduce((s, x, i) => s + x * p[i], 0);
    const l = dot(v.q0, v.p1) / dot(v.q0, v.p0) * v.base, p = dot(v.q1, v.p1) / dot(v.q1, v.p0) * v.base, f = Math.sqrt(l * p);
    S.raw(`Laspeyres = Σ q0 × P1 / Σ q0 × P0 × ${S.f(v.base)} = ${S.f(dot(v.q0, v.p1))} / ${S.f(dot(v.q0, v.p0))} × ${S.f(v.base)} = ${S.f(l, 2)}`);
    S.raw(`Paasche = Σ q1 × P1 / Σ q1 × P0 × ${S.f(v.base)} = ${S.f(dot(v.q1, v.p1))} / ${S.f(dot(v.q1, v.p0))} × ${S.f(v.base)} = ${S.f(p, 2)}`);
    S.raw(`Fisher = √(${S.f(l, 2)} × ${S.f(p, 2)}) = ${S.f(f, 2)}`);
    return [R("Chỉ số Laspeyres", l, 2), R("Chỉ số Paasche", p, 2), R("Chỉ số Fisher", f, 2)];
  },
}, {
  id: "is-index-divisor", tab: "issue", title: "Số chia mới khi thay đổi rổ chỉ số", kw: "so chia he so chia dieu chinh vn-index them bot co phieu niem yet moi ro chi so",
  fields: [FP.num("div", "Số chia hiện tại", 500), FP.num("mv", "Tổng giá trị thị trường của rổ hiện tại", 600), FP.num("chg", "Giá trị thị trường thêm vào (+) / loại ra (−)", 60)],
  expect: [[0, 550, 1e-9], [1, 120, 1e-9]], src: ["CBTTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.div > 0) || !(v.mv > 0) || !(v.mv + v.chg > 0)) S.fail("Số chia và giá trị thị trường phải dương.");
    const idx = v.mv / v.div * 100, nd = v.div * (v.mv + v.chg) / v.mv;
    S.raw(`${T("Chỉ số")} = ${S.f(v.mv)} / ${S.f(v.div)} × 100 = ${S.f(idx, 2)}`);
    S.raw(`${T("Số chia mới")} = ${S.f(v.div)} × (${S.f(v.mv)} + ${S.f(v.chg)}) / ${S.f(v.mv)} = ${S.f(nd, 4)}`);
    S.step("Kiểm tra: ({a}) / {d} × 100 = {i} — chỉ số không đổi do sự kiện thay đổi rổ.", { a: S.f(v.mv + v.chg), d: S.f(nd, 4), i: S.f(idx, 2) });
    return [R("Số chia mới", nd, 4), R("Chỉ số (không đổi)", idx, 2)];
  },
}, {
  id: "is-net-settlement", tab: "issue", title: "Bù trừ đa phương (nghĩa vụ ròng)", kw: "bu tru thanh toan nghia vu rong ctck",
  fields: [FP.num("qb", "Khối lượng mua", 50000), FP.num("vb", "Giá trị mua", 1000), FP.num("qs", "Khối lượng bán", 30000), FP.num("vs", "Giá trị bán", 630)],
  expect: [[0, 20000, 0], [1, 370, 1e-9]], src: ["MG-DT-CK", "CBTTCK"],
  solve(v, S) {
    const q = v.qb - v.qs, m = v.vb - v.vs;
    S.step("Chứng khoán: {a} − {b} = {q} ({d}); tiền: {c} − {e} = {m} ({k})", { a: S.f(v.qb), b: S.f(v.qs), q: S.f(Math.abs(q)), d: q >= 0 ? T("nhận") : T("giao"), c: S.f(v.vb), e: S.f(v.vs), m: S.f(Math.abs(m)), k: m >= 0 ? T("trả") : T("nhận") });
    return [R("Chứng khoán ròng (+ nhận / − giao)", q, 0), R("Tiền ròng (+ trả / − nhận)", m, 2)];
  },
});
