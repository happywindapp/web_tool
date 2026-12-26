const FixDoctorCard = (() => {
  const reset = "Khởi động lại không sửa được chênh lệch này. Hai bên cần thống nhất cách đặt lại số.";
  const labels = {
    silence: ["Im lặng", "Kiểm tra đường truyền và tiến trình bên gửi trong khoảng giờ này."],
    "logon-loop": ["Vòng lặp Logon", reset],
    "seq-too-low": ["Số thứ tự quá thấp", reset],
    "resend-open": ["ResendRequest chưa được đáp", "Kiểm tra message bị thiếu. Lệnh có thể treo dù phiên vẫn chạy."],
    "test-request-open": ["TestRequest chưa được đáp", "Bên kia không trả lời. Đây thường là dấu hiệu trước khi đứt phiên."],
    "logon-open": ["Logon chưa được đáp", "Kiểm tra CompID, địa chỉ và tường lửa."],
    "seq-reset": ["Đặt lại số thứ tự", "Kiểm tra kho số thứ tự vì dữ liệu có thể vừa bị xoá."],
    "peer-not-processing": ["Server Sàn chưa xử lý tiếp", "Kiểm tra message sau số cuối sàn đã xử lý, kể cả khi vẫn nhận heartbeat."],
    "clock-skew": ["Lệch đồng hồ", "Kiểm tra đồng bộ giờ. Chênh lệch quá 120 giây có thể khiến message bị từ chối."],
  };
  function rows({ findings, notChecked }) {
    const result = findings.map(({ code, direction, i, issues }) => {
      const [title, hint] = labels[code], first = issues[0];
      return { title: T(title), i, text: [direction, T("{n} lần, lần đầu ở #{i}", { n: issues.length, i: i + 1 }),
        T(first.key, first.params)].join(" · "), hint: T(hint) };
    });
    for (const x of notChecked) result.push({ i: x.i, text: [x.direction, T(x.key, x.params)].filter(Boolean).join(" · ") });
    return result;
  }
  function html(report) {
    const esc = Dom.esc;
    return '<div class="diagnosis"><b>' + esc(T("Khám phiên")) + '</b>' + rows(report).map(r =>
      '<div>' + (r.i == null ? "" : `<button data-jump="${r.i}">#${r.i + 1}</button> `) +
      (r.title ? `<b class="lv-warn">${esc(r.title)}</b> · ` : "") + esc(r.text) +
      (r.hint ? `<br><span class="muted">${esc(r.hint)}</span>` : "") + '</div>').join("") + '</div>';
  }
  function markdown(report) {
    return ["#### " + T("Khám phiên"), ...rows(report).map(r =>
      "- " + [r.title, r.text, r.hint].filter(Boolean).join(" · ").replace(/[<>\[\]\\*_\x60]/g, "\\$&").replace(/[\r\n]+/g, " "))];
  }
  return { html, markdown };
})();
