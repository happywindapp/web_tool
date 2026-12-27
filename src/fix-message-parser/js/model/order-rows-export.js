const FixOrderExport = (() => {
  const labels = {
    pending: "Chưa có phản hồi", peer: "Chờ đối ứng", confirm: "Chờ ta xác nhận", working: "Đang chờ khớp",
    partial: "Khớp một phần", filled: "Đã khớp", cancelled: "Đã huỷ", rejected: "Bị từ chối",
    expired: "Hết hạn", done: "Xong trong ngày", missing: "Lệnh gốc ngoài log", approval: "Chờ duyệt",
  };
  const columns = {
    time: "Giờ gửi", id: "Mã lệnh", warnings: "⚠", type: "Loại", symbol: "Symbol", side: "Mua/Bán", account: "Tài khoản",
    peer: "Đối ứng", orderQty: "SL đặt", price: "Giá đặt", cumQty: "SL khớp", avgPx: "Giá khớp bình quân",
    leavesQty: "Còn lại", status: "Trạng thái", request: "Sửa/huỷ gần nhất", reason: "Lý do", venueId: "Số hiệu lệnh sàn",
    latency: "Độ trễ (ms)", peerMs: "Chờ đối ứng (ms)", amends: "Số lần sửa", count: "Số message", parent: "Lệnh cha",
  };
  const keys = rows => Object.keys(columns).filter(k => k !== "parent" || rows.some(r => r.parent));
  const label = status => T(labels[status]);
  function cell(r, k, tz) {
    if (k === "time") return FixTime.short(r.time, tz);
    if (k === "side") return r.side === "1" ? T("Mua") : r.side === "2" ? T("Bán") : r.side;
    if (k === "status") return label(r.status);
    if (k === "request") return r.request ? [r.action === "amend" ? T("Sửa") : T("Huỷ"), label(r.request)].join(" · ") : "";
    if (k === "id" && r.conflict) return r.id + " ⚠ " + T("Có thể gộp nhầm chuỗi");
    return r[k] ?? "";
  }
  function csvCell(value) {
    const s = String(value);
    if (TextUtil.excelExact(s)) return '"=""' + s + '"""';
    const safe = /^\s*[=+@-]|^[\t\r\n]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s;
    return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  }
  function serialize(rows, cols, tz, md) {
    const line = values => md ? "| " + values.map(v => String(v).replace(/([\\|])/g, "\\$1").replace(/[\r\n]+/g, " ")).join(" | ") + " |"
      : values.map(csvCell).join(",");
    const out = [line(cols.map(k => T(columns[k])))];
    if (md) out.push(line(cols.map(() => "---")));
    for (const r of rows) out.push(line(cols.map(k => cell(r, k, tz))));
    return (md ? "" : "\uFEFF") + out.join(md ? "\n" : "\r\n");
  }
  return { keys, label, cell, columns, serialize };
})();
