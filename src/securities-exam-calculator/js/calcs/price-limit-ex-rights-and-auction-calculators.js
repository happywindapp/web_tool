// Price rules & corporate actions: ceiling/floor/tick, ex-rights reference price + value of a right, share auction allocation, entitlements.
const EXCH = [["HOSE", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCoM"]];

Calc.add({
  id: "px-limits", tab: "price", title: "Giá trần, sàn, bước giá", kw: "tran san bien do buoc gia tham chieu hose hnx upcom",
  fields: [FP.sel("exch", "Sàn", "HOSE", EXCH), FP.num("ref", "Giá tham chiếu (đồng)", 78800), FP.sel("day", "Phiên", "normal", [["normal", "Thường"], ["first", "Ngày GD đầu tiên / nghỉ > 25 phiên"]])],
  expect: [[0, 84300, 0], [1, 73300, 0]], src: ["MG-DT-CK", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const l = PriceRule.limits(v.ref, v.exch, v.day === "first");
    S.step("Biên độ {ex}: ±{b}", { ex: v.exch, b: S.p(l.b, 0) });
    S.raw(`${S.f(v.ref)} × (1 + ${S.p(l.b, 0)}) = ${S.f(l.rawC, 2)} → ${T("làm tròn xuống bước")} ${S.f(PriceRule.tick(l.rawC, v.exch))} = ${S.f(l.ceil)}`);
    S.raw(`${S.f(v.ref)} × (1 − ${S.p(l.b, 0)}) = ${S.f(l.rawF, 2)} → ${T("làm tròn lên bước")} ${S.f(PriceRule.tick(l.rawF, v.exch))} = ${S.f(l.floor)}`);
    S.step("Trần/sàn làm tròn về phía giá tham chiếu. HOSE: bước 10đ (< 10.000), 50đ (10.000–49.950), 100đ (≥ 50.000); HNX/UPCoM 100đ. Lô chẵn 100 cổ phiếu.");
    return [R("Giá trần", l.ceil, 0), R("Giá sàn", l.floor, 0), R("Bước giá tại giá tham chiếu", PriceRule.tick(v.ref, v.exch), 0)];
  },
}, {
  id: "px-ex-rights", tab: "price", title: "Giá tham chiếu ngày GDKHQ & giá trị quyền", kw: "gdkhq khong huong quyen co tuc co phieu thuong quyen mua dieu chinh gia",
  fields: [FP.num("p", "Giá đóng cửa phiên trước", 81000), FP.num("cash", "Cổ tức tiền / cp (đồng)", 1000), FP.num("s", "Tỷ lệ cổ tức CP + thưởng (CP mới / CP cũ)", 0.2, { hint: "a:b (sở hữu a được b) ⇒ nhập b/a; ví dụ 10:2 = 0,2; 2:1 = 0,5; cổ tức 7,5% mệnh giá = 750đ" }),
    FP.num("r", "Tỷ lệ quyền mua (CP mới / CP cũ)", 0.8), FP.num("pr", "Giá phát hành cho cổ đông hiện hữu", 30000)],
  expect: [[0, 52000, 1e-9], [1, 22000, 1e-9]], src: ["MG-DT-CK", "CBTTCK", "PL-CK-TTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const adj = (v.p - v.cash + v.pr * v.r) / (1 + v.s + v.r);
    S.raw(T("P_adj = (P − D_tiền + P_R × r) / (1 + s + r)"));
    S.raw(`P_adj = (${S.f(v.p)} − ${S.f(v.cash)} + ${S.f(v.pr)} × ${S.f(v.r)}) / (1 + ${S.f(v.s)} + ${S.f(v.r)}) = ${S.f(adj, 2)}`);
    const out = [R("Giá tham chiếu điều chỉnh", adj, 2)];
    if (v.r > 0) {
      S.step("Giá trị 1 quyền (tính cho 1 cổ phiếu mới) = P_adj − P_R = {x}; tính trên 1 cổ phiếu cũ = × r = {y}; cần {k} quyền để mua 1 cổ phiếu mới.", { x: S.f(adj - v.pr, 2), y: S.f((adj - v.pr) * v.r, 2), k: S.f(1 / v.r, 4) });
      out.push(R("Giá trị quyền (theo CP mới)", adj - v.pr, 2), R("Giá trị quyền (theo CP cũ)", (adj - v.pr) * v.r, 2));
    }
    S.step("Đề thi có thể yêu cầu làm tròn theo bước giá rồi mới tính trần/sàn.");
    return out;
  },
}, {
  id: "px-settle-dates", tab: "price", title: "Ngày thanh toán T+n & ngày GDKHQ", kw: "ngay thanh toan t+2 t+3 ngay dang ky cuoi cung gdkhq khong huong quyen ngay giao dich cuoi cung huong quyen",
  fields: [FP.sel("mode", "Ngày đã cho là", "record", [["trade", "Ngày giao dịch T → ngày thanh toán"], ["record", "Ngày đăng ký cuối cùng → ngày GDKHQ"]]),
    { k: "d", label: "Ngày đã cho", type: "date", def: "30/06/2022" }, FP.num("n", "Chu kỳ thanh toán T+n", 2)],
  expect: [[2, 2, 0]], src: ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "CCHN-QLQ"],
  solve(v, S) {
    if (!(Number.isInteger(v.n) && v.n >= 0 && v.n <= 10)) S.fail("Chu kỳ thanh toán n phải là số nguyên từ 0 đến 10.");
    const WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
    const wd = d => new Date(d * 864e5).getUTCDay(), z = x => String(x).padStart(2, "0");
    const show = d => { const t = new Date(d * 864e5); return `${T(WD[wd(d)])} ${z(t.getUTCDate())}/${z(t.getUTCMonth() + 1)}/${t.getUTCFullYear()}`; };
    const move = (d, k) => { for (let s = Math.sign(k), left = Math.abs(k); left > 0;) { d += s; if (wd(d) % 6) left--; } return d; };
    if (!(wd(v.d) % 6)) S.fail("Ngày đã cho rơi vào cuối tuần — chọn một ngày làm việc.");
    S.step("Đếm theo ngày làm việc, bỏ thứ Bảy, Chủ nhật; có ngày nghỉ lễ thì bỏ thêm ngày đó.");
    if (v.mode === "trade") {
      const t = move(v.d, v.n);
      S.step("Giao dịch ngày {d} ⇒ tiền/chứng khoán về tài khoản ngày T+{n} = {t}.", { d: show(v.d), n: v.n, t: show(t) });
      return [RT("Ngày thanh toán", show(t)), RT("Ngày giao dịch", show(v.d)), R("Số ngày lịch từ T đến ngày thanh toán", t - v.d, 0)];
    }
    const last = move(v.d, -v.n), ex = move(last, 1);
    S.step("Mua ngày {l} ⇒ thanh toán T+{n} đúng ngày đăng ký cuối cùng {d} ⇒ có tên, được hưởng quyền.", { l: show(last), n: v.n, d: show(v.d) });
    S.step("Ngày GDKHQ = ngày làm việc kế tiếp {e}: mua từ ngày này thì thanh toán sau ngày đăng ký cuối cùng ⇒ không được hưởng quyền.", { e: show(ex) });
    return [RT("Ngày giao dịch không hưởng quyền (GDKHQ)", show(ex)), RT("Ngày giao dịch cuối cùng còn hưởng quyền", show(last)), R("Số ngày lịch từ ngày mua cuối cùng đến ngày đăng ký", v.d - last, 0)];
  },
}, {
  id: "is-share-auction", tab: "issue", title: "Đấu giá cổ phần (giá đặt riêng lẻ)", kw: "dau gia co phan ipo gia khoi diem buoc gia phan bo ty le",
  fields: [FP.num("total", "Số cổ phần chào bán", 50000), FP.num("start", "Giá khởi điểm", 105), FP.num("step", "Bước giá", 1),
    FP.list("q", "Khối lượng đặt mua từng NĐT", [10000, 3000, 8000, 14000, 20000, 10000, 2000, 4000, 5000]), FP.list("p", "Giá đặt tương ứng", [145, 107, 110, 138, 107, 125, 108.5, 106, 104])],
  expect: [[0, 50000, 1e-9]], src: "CBTTCK",
  solve(v, S) {
    if (v.q.length !== v.p.length) S.fail("Hai danh sách phải cùng số phần tử.");
    if (!(v.step > 0)) S.fail("Bước giá phải lớn hơn 0.");
    const bids = v.q.map((q, i) => ({ i: i + 1, q, p: v.p[i] }));
    for (const b of bids) {
      if (b.p < v.start) S.step("NĐT #{i}: giá {p} < giá khởi điểm ⇒ loại", { i: b.i, p: S.f(b.p) });
      else if (Math.abs((b.p - v.start) / v.step - Math.round((b.p - v.start) / v.step)) > 1e-9) S.step("NĐT #{i}: giá {p} sai bước giá ⇒ loại", { i: b.i, p: S.f(b.p) });
    }
    const ok = bids.filter(b => b.p >= v.start && Math.abs((b.p - v.start) / v.step - Math.round((b.p - v.start) / v.step)) < 1e-9).sort((a, b) => b.p - a.p);
    let left = v.total, sold = 0, money = 0, cut = null;
    for (const p of [...new Set(ok.map(b => b.p))]) {
      if (left <= 0) break;
      const g = ok.filter(b => b.p === p), want = g.reduce((s, b) => s + b.q, 0), give = Math.min(want, left);
      for (const b of g) {
        const got = want <= left ? b.q : left * b.q / want;
        S.step("NĐT #{i}: giá {p} — nhận {g}{pr}", { i: b.i, p: S.f(p), g: S.f(got, 2), pr: want > left ? T(" (chia theo tỷ lệ đăng ký)") : "" });
        money += got * p;
      }
      left -= give; sold += give; cut = p;
    }
    if (!sold) S.fail("Không có đặt mua hợp lệ.");
    S.step("Mỗi NĐT thanh toán theo giá mình đặt.");
    return [R("Số cổ phần bán được", sold, 2), RT("Giá trúng thấp nhất", cut == null ? "—" : Num.fmt(cut, 2)), R("Giá đấu thành công bình quân", money / sold, 4), R("Tổng tiền thu", money, 2)];
  },
}, {
  id: "mg-initial", tab: "margin", title: "Tiền ký quỹ ban đầu phải nộp", kw: "ky quy ban dau toi thieu nop vay them",
  fields: [FP.num("val", "Giá trị mua", 50), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 50), FP.num("min", "Mức tài sản thực có tối thiểu", 20)],
  expect: [[0, 25, 1e-9]], src: ["MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const need = Math.max(v.val * v.im, v.min);
    S.raw(`max(${S.f(v.val)} × ${S.p(v.im)}; ${S.f(v.min)}) = ${S.f(need)}`);
    return [R("Tiền phải nộp", need, 2), R("Được vay", v.val - need, 2)];
  },
}, {
  id: "px-entitlements", tab: "price", title: "Thực hiện quyền: cổ tức tiền, cổ phiếu thưởng, quyền mua", kw: "thuc hien quyen co tuc tien co phieu thuong co phieu le quyen mua thue tncn ty le a:b",
  fields: [FP.num("q", "Số cổ phiếu sở hữu tại ngày ĐKCC", 1250), FP.num("par", "Mệnh giá", 10000), FP.rate("cash", "Cổ tức tiền (% mệnh giá)", 15), FP.rate("tax", "Thuế TNCN khấu trừ trên cổ tức", 5),
    FP.num("sa", "Cổ phiếu thưởng / cổ tức CP: sở hữu a", 100), FP.num("sb", "… được nhận b cổ phiếu", 15), FP.num("ra", "Quyền mua: a quyền (1 CP = 1 quyền)", 5), FP.num("rb", "… được mua b cổ phiếu", 2), FP.num("pr", "Giá mua cổ phiếu phát hành thêm", 10000)],
  expect: [[0, 1781250, 1e-6], [1, 187, 0], [3, 500, 0], [4, 5e6, 1e-6]], src: "MG-DT-CK",
  solve(v, S) {
    const gross = v.q * v.par * v.cash, net = gross * (1 - v.tax);
    S.raw(`${S.f(v.q)} × ${S.f(v.par)} × ${S.p(v.cash)} = ${S.f(gross)};  × (1 − ${S.p(v.tax)}) = ${S.f(net)}`);
    const sx = v.sa > 0 ? v.q * v.sb / v.sa : 0, s = Math.floor(sx + 1e-9), rx = v.ra > 0 ? v.q * v.rb / v.ra : 0, r = Math.floor(rx + 1e-9);
    S.raw(`${S.f(v.q)} × ${S.f(v.sb)} / ${S.f(v.sa)} = ${S.f(sx, 4)} → ${S.f(s)}`);
    S.step("Phần cổ phiếu lẻ do làm tròn xuống được thanh toán bằng tiền (theo phương án phát hành).");
    S.raw(`${S.f(v.q)} × ${S.f(v.rb)} / ${S.f(v.ra)} = ${S.f(rx, 4)} → ${S.f(r)};  ${S.f(r)} × ${S.f(v.pr)} = ${S.f(r * v.pr)}`);
    return [R("Cổ tức tiền thực nhận", net, 0), R("Cổ phiếu thưởng / cổ tức nhận được", s, 0), R("Phần cổ phiếu lẻ (trả tiền)", sx - s, 4), R("Số cổ phiếu được mua thêm", r, 0), R("Tiền phải nộp khi mua", r * v.pr, 0)];
  },
});
