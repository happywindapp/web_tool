function LogMergeDialog(text, apply) {
  if (new Blob([text]).size > 20 * 1024 * 1024 && !confirm(T("Log lớn hơn 20 MB. Gộp có thể làm tab tạm ngừng phản hồi. Tiếp tục?"))) return;
  const data = LogSources.prepare(text), dlg = $("dlg"), esc = Dom.esc;
  const summary = s => (s.name || T("Dữ liệu")) + " · " + T("{n} dòng", { n: s.lines.length }) + " · " +
    (s.timed ? s.fmt : T("Không đọc được giờ, xếp cuối"));
  const rows = data.sources.map((s, i) => {
    let info = "";
    if (s.hasLog) {
      const hint = s.zone === null ? T("Chưa đủ 5 message, hãy chọn múi giờ") :
        data.zones.has(s.id) ? T("Đã chỉnh tay") : T("Tự nhận");
      info = '<br><label>' + esc(hint) + ' · UTC <input required type="number" min="-14" max="14" step="0.25" data-zone="' +
        i + '" value="' + (s.zone ?? "") + '"></label>';
      if (s.skew !== null) info += " · " + esc(T("Lệch {ms} ms", { ms: Math.round(s.skew) }));
      if (s.assumed) info += "<br>" + esc(T("Không có ngày ở tag 52, giả định cùng ngày."));
    }
    return '<div class="log-source"><b>' + esc(summary(s)) + "</b>" + info + "</div>";
  });
  dlg.innerHTML = "<form><h3>" + esc(T("Gộp log theo giờ")) + "</h3>" + rows.join("") +
    '<div class="row"><button class="main" type="submit">' + esc(T("Gộp")) +
    '</button><button type="button">' + esc(T("Huỷ")) + "</button></div></form>";
  dlg.querySelector("button[type=button]").onclick = () => dlg.close();
  const form = dlg.querySelector("form");
  dlg.addEventListener("close", () => form.remove(), { once: true });
  form.onsubmit = e => {
    e.preventDefault();
    for (const input of dlg.querySelectorAll("[data-zone]")) data.sources[input.dataset.zone].zone = input.valueAsNumber;
    const result = LogSources.merge(data);
    dlg.close();
    if (result !== text) apply(result);
    LinkIO.note(data.sources.map(s => summary(s) + (s.hasLog ? " UTC" + LogLabels.offset(s.zone) : "")).join(" · "), "good");
  };
  dlg.showModal();
}
