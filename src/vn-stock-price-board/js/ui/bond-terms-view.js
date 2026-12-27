// Bond part of the detail pane: terms from VNDirect + how to read them.
const BondView = (() => {
  const e = s => Dom.esc(s ?? "");
  const STATE = { none: "VNDirect không có lãi suất, ngày đáo hạn của mã này.", loading: "Đang tải lãi suất, ngày đáo hạn…", error: "Không tải được lãi suất, ngày đáo hạn từ VNDirect. Tool sẽ tự thử lại." };

  function html(q) {
    const t = q.bond.terms, c = q.bondCalc, note = s => `<p class="muted pad">${e(s)}</p>`;
    const about = note(T("Giá trái phiếu là giá đã gồm lãi dồn tích, không có trần / sàn; KL là số trái phiếu. Lãi suất / giá = lãi coupon một năm chia giá hiện tại, chưa tính phần lời / lỗ khi đáo hạn."));
    if (!t) return note(T(STATE[BondInfo.state(q.sym)] || STATE.none)) + about;
    const stat = (label, v) => `<div><span>${e(label)}</span><b>${e(v || "—")}</b></div>`;
    const kind = [t.kind === "fixed" ? T("Cố định") : t.kind === "float" ? T("Thả nổi") : "", t.convert ? T("Chuyển đổi") : ""].filter(Boolean).join(" · ");
    return `<div class="dsec"><b>${e(T("Trái phiếu"))}</b><span class="muted">${e(kind)}</span></div><div class="stats">`
      + stat(T("Lãi suất coupon"), t.coupon && Fmt.en(t.coupon, 3) + "%") + stat(T("Lãi suất / giá"), c.curYield && Fmt.en(c.curYield, 2) + "%") + stat(T("Trả lãi"), t.freq && T("{n} lần/năm", { n: t.freq }))
      + stat(T("Ngày phát hành"), BondMath.dmy(t.issue)) + stat(T("Ngày đáo hạn"), BondMath.dmy(t.mature)) + stat(T("Còn lại"), Number.isFinite(c.years) && T("{n} năm", { n: Fmt.en(Math.max(0, c.years), 1) }))
      + stat(T("Mệnh giá"), t.face && Fmt.en(t.face) + " đ") + stat(T("KL phát hành"), t.vol && Fmt.en(t.vol)) + `</div>`
      + (t.issuer ? `<p class="pad">${e(T("Tổ chức phát hành: {s}", { s: t.issuer }))}</p>` : "")
      + (t.kind === "float" ? note(T("Lãi suất thả nổi: số đang hiện là của kỳ VNDirect ghi nhận, kỳ sau có thể khác.")) : "") + about;
  }

  return { html };
})();
