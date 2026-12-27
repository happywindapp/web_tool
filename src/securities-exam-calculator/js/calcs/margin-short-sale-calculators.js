// Margin trading (actual ratio, call top-up & call price, shares to sell, buying power, CB/PV/DB ratio) + short sale P/L & short-sale margin.
Calc.add({
  id: "mg-ratio", tab: "margin", title: "Tỷ lệ ký quỹ sau khi giá thay đổi", kw: "ty le ky quy thuc te margin vay",
  fields: [FP.num("q", "Số cổ phiếu", 2000), FP.num("p0", "Giá mua", 50000), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50), FP.num("p1", "Giá hiện tại", 40000), { ...FP.rate("mm", "Tỷ lệ ký quỹ duy trì (tuỳ chọn)", 0), opt: true }],
  expect: [[0, 0.375, 1e-9]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const loan = v.q * v.p0 * (1 - v.im), mv = v.q * v.p1, eq = mv - loan, out = [RP("Tỷ lệ ký quỹ thực tế", eq / mv), R("Tài sản thực có", eq, 0), R("Dư nợ vay", loan, 0)];
    S.step("Giá trị mua = {a}; vay = {a} × (1 − {im}) = {l}", { a: S.f(v.q * v.p0), im: S.p(v.im), l: S.f(loan) });
    S.raw(`MV = ${S.f(v.q)} × ${S.f(v.p1)} = ${S.f(mv)};  ${T("Tài sản thực có")} = ${S.f(mv)} − ${S.f(loan)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.f(eq)} / ${S.f(mv)} = ${S.p(eq / mv)}`);
    if (v.mm > 0) {
      const pc = loan / (v.q * (1 - v.mm));
      S.step("Giá bị gọi ký quỹ: (q × P − vay) / (q × P) = {mm} ⇒ P = vay / [q × (1 − {mm})] = {p}", { mm: S.p(v.mm), p: S.f(pc, 2) });
      out.push(R("Giá bị call margin", pc, 0));
      if (eq / mv < v.mm) { const need = v.mm * mv - eq; S.step("Tỷ lệ < duy trì ⇒ nộp thêm tiền tối thiểu {x}", { x: S.f(need) }); out.push(R("Tiền phải nộp thêm", need, 0)); }
    }
    return out;
  },
}, {
  id: "mg-call", tab: "margin", title: "Số tiền nộp thêm khi bị call", kw: "call margin nop them ky quy duy tri",
  fields: [FP.num("mv", "Giá trị chứng khoán theo thị giá", 80), FP.num("debt", "Dư nợ CTCK", 50), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 40),
    FP.sel("how", "Cách bổ sung", "cash", [["cash", "Nộp tiền (tài sản thực có tăng, thị giá giữ nguyên)"], ["sell", "Bán chứng khoán trả nợ"]])],
  expect: [[0, 2, 1e-9]], src: ["MG-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const eq = v.mv - v.debt, r = eq / v.mv;
    S.raw(`${T("Tài sản thực có")} = ${S.f(v.mv)} − ${S.f(v.debt)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.p(r)}`);
    if (r >= v.mm) { S.step("Tỷ lệ ≥ duy trì {mm} ⇒ chưa bị call.", { mm: S.p(v.mm) }); return [R("Tiền phải nộp thêm", 0, 2), RP("Tỷ lệ ký quỹ hiện tại", r)]; }
    if (v.how === "cash") {
      const x = v.mm * v.mv - eq;
      S.raw(`(${S.f(eq)} + x) / ${S.f(v.mv)} ≥ ${S.p(v.mm)} ⇒ x ≥ ${S.f(v.mm * v.mv)} − ${S.f(eq)} = ${S.f(x, 4)}`);
      return [R("Tiền phải nộp thêm", x, 4), RP("Tỷ lệ ký quỹ hiện tại", r)];
    }
    const s = (v.mm * v.mv - eq) / v.mm;
    S.raw(`${S.f(eq)} / (${S.f(v.mv)} − y) ≥ ${S.p(v.mm)} ⇒ y ≥ ${S.f(v.mv)} − ${S.f(eq)} / ${S.p(v.mm)} = ${S.f(s, 4)}`);
    return [R("Giá trị chứng khoán phải bán", s, 4), RP("Tỷ lệ ký quỹ hiện tại", r)];
  },
}, {
  id: "mg-buying-power", tab: "margin", title: "Sức mua tài khoản ký quỹ", kw: "suc mua du ky quy buying power",
  fields: [FP.num("eq", "Tài sản thực có", 300), FP.num("mv", "Giá trị chứng khoán", 400), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50)],
  expect: [[0, 200, 1e-9]], src: ["MG-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    const req = v.mv * v.im, ex = v.eq - req;
    S.raw(`${T("Ký quỹ yêu cầu")} = ${S.f(v.mv)} × ${S.p(v.im)} = ${S.f(req)};  ${T("Dư ký quỹ")} = ${S.f(v.eq)} − ${S.f(req)} = ${S.f(ex)}`);
    S.raw(`${T("Sức mua")} = ${S.f(ex)} / ${S.p(v.im)} = ${S.f(ex / v.im)}`);
    return [R("Sức mua", ex / v.im, 2), R("Giá trị dư ký quỹ", ex, 2)];
  },
}, {
  id: "mg-cb-pv-db", tab: "margin", title: "Tỷ lệ ký quỹ theo CB, PV, DB", kw: "eb ab cb pv db ty le ky quy hien tai",
  fields: [FP.num("cb", "Tiền + tiền bán chờ về (CB)", 30), FP.num("pv", "Giá trị CK được ký quỹ (PV)", 170), FP.num("db", "Dư nợ ký quỹ (DB)", 80)],
  expect: [[0, 0.6, 1e-9]], src: "MG-DT-CK",
  solve(v, S) {
    const eb = v.cb + v.pv, ab = eb - v.db;
    S.raw(`EB = CB + PV = ${S.f(eb)};  AB = EB − DB = ${S.f(ab)};  ${T("Tỷ lệ")} = AB / EB = ${S.p(ab / eb)}`);
    return [RP("Tỷ lệ ký quỹ", ab / eb), R("EB", eb, 2), R("AB", ab, 2)];
  },
}, {
  id: "mg-short", tab: "margin", title: "Lãi / lỗ bán khống", kw: "ban khong short sale co tuc phai tra",
  fields: [FP.num("q", "Số cổ phiếu vay bán", 10000), FP.num("ps", "Giá bán khống", 50000), FP.num("pb", "Giá mua lại", 45000), FP.num("d", "Cổ tức phải trả bên cho vay / cp", 1000), FP.num("fee", "Phí / lãi vay chứng khoán", 0)],
  expect: [[0, 40e6, 1e-6]], src: ["MG-DT-CK", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const pl = (v.ps - v.pb) * v.q - v.d * v.q - v.fee;
    S.raw(`(${S.f(v.ps)} − ${S.f(v.pb)}) × ${S.f(v.q)} − ${S.f(v.d)} × ${S.f(v.q)} − ${S.f(v.fee)} = ${S.f(pl)}`);
    S.step(pl >= 0 ? "Bán khống lãi khi giá giảm." : "Bán khống lỗ khi giá mua lại cao hơn giá bán.");
    S.step("Lệnh dừng chặn lỗ cho người bán khống là lệnh dừng để MUA, đặt cao hơn giá bán.");
    return [R("Lãi / lỗ", pl, 0)];
  },
}, {
  id: "mg-sell-restore", tab: "margin", title: "Số cổ phiếu phải bán để về tỷ lệ duy trì", kw: "thanh ly ban giai chap call margin so co phieu phai ban nop tien ket hop",
  fields: [FP.num("q", "Số cổ phiếu đang nắm giữ", 1000), FP.num("p", "Giá hiện tại", 18000), FP.num("debt", "Dư nợ vay", 12e6), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 40), FP.num("c", "Tiền nộp thêm trước khi bán (trả nợ)", 0)],
  expect: [[0, 167, 0]], src: "MG-DT-CK",
  solve(v, S) {
    if (!(v.q > 0 && v.p > 0 && v.mm > 0)) S.fail("Số cổ phiếu, giá và tỷ lệ duy trì phải lớn hơn 0.");
    const mv = v.q * v.p, debt = v.debt - v.c, eq = mv - debt, r = eq / mv;
    S.raw(`MV = ${S.f(v.q)} × ${S.f(v.p)} = ${S.f(mv)};  ${T("Dư nợ vay")} = ${S.f(v.debt)} − ${S.f(v.c)} = ${S.f(debt)};  ${T("Tài sản thực có")} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.p(r)}`);
    if (r >= v.mm) { S.step("Tỷ lệ ≥ duy trì {mm} ⇒ chưa bị call.", { mm: S.p(v.mm) }); return [R("Số cổ phiếu phải bán", 0, 0), RP("Tỷ lệ ký quỹ hiện tại", r)]; }
    const y = mv - eq / v.mm, n = Math.ceil(y / v.p - 1e-9);
    S.step("Tiền bán dùng trả nợ nên tài sản thực có không đổi: {eq} / (MV − y) ≥ {mm} ⇒ y ≥ MV − {eq} / {mm} = {y}", { eq: S.f(eq), mm: S.p(v.mm), y: S.f(y, 2) });
    S.raw(`${S.f(y, 2)} / ${S.f(v.p)} = ${S.f(y / v.p, 4)} → ${T("làm tròn lên")} ${S.f(n)}`);
    return [R("Số cổ phiếu phải bán", n, 0), R("Giá trị chứng khoán phải bán", y, 2), RP("Tỷ lệ ký quỹ hiện tại", r)];
  },
}, {
  id: "mg-short-margin", tab: "margin", title: "Ký quỹ bán khống: số dư có, giá bị gọi ký quỹ, tiền nộp thêm", kw: "ban khong ty le bao chung so du co credit balance goi ky quy",
  fields: [FP.num("q", "Số cổ phiếu vay bán", 1000), FP.num("ps", "Giá bán khống", 50000), FP.rate("im", "Tỷ lệ bảo chứng (ký quỹ ban đầu)", 50), FP.rate("mm", "Tỷ lệ ký quỹ duy trì", 30), FP.num("p1", "Giá hiện tại", 60000)],
  expect: [[0, 75e6, 1e-6], [1, 57692.3077, 1e-3], [3, 3e6, 1e-6]], src: ["MG-DT-CK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(v.q > 0 && v.ps > 0 && v.p1 > 0)) S.fail("Số cổ phiếu, giá bán và giá hiện tại phải lớn hơn 0.");
    const sale = v.q * v.ps, cr = sale * (1 + v.im), pmax = cr / (v.q * (1 + v.mm)), mv = v.q * v.p1, eq = cr - mv, r = eq / mv, top = Math.max(0, v.mm * mv - eq);
    S.raw(`CR = ${S.f(sale)} + ${S.f(sale)} × ${S.p(v.im)} = ${S.f(cr)}`);
    S.raw(`(CR − q × P) / (q × P) = ${S.p(v.mm)} ⇒ P = CR / [q × (1 + ${S.p(v.mm)})] = ${S.f(pmax, 2)}`);
    S.raw(`${T("Tài sản thực có")} = ${S.f(cr)} − ${S.f(mv)} = ${S.f(eq)};  ${T("Tỷ lệ")} = ${S.f(eq)} / ${S.f(mv)} = ${S.p(r)}`);
    if (top > 0) S.step("Tỷ lệ < duy trì ⇒ nộp thêm tiền tối thiểu {x}", { x: S.f(top) });
    return [R("Số dư có (CR)", cr, 0), R("Giá tối đa trước khi bị gọi ký quỹ", pmax, 2), RP("Tỷ lệ ký quỹ tại giá hiện tại", r), R("Tiền phải nộp thêm", top, 0)];
  },
});
