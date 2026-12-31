// UI hộp thoại "🙏 Văn khấn & Lễ cúng" + thẻ gợi ý nhỏ trong Chi tiết ngày (tự điền ngày âm/dương, can chi, tên người giỗ; chép / in / chỉnh cỡ chữ).
const RitualView = (() => {
  const esc = s => Dom.esc(s);
  let o, curId = "mung1", curJd = 0, fontPx = 15, presetName = "";

  function fillSelect() {
    const sel = $("rtPick");
    if (!sel) return;
    sel.innerHTML = RitualEngine.list().map(it => {
      const title = I18n.lang === "en" ? it.titleEn : it.title;
      return `<option value="${esc(it.id)}">${esc(title)}</option>`;
    }).join("");
    sel.value = curId;
  }

  function render() {
    if (!$("rtDlg").open) return;
    const { item, text } = RitualEngine.render(curId, {
      jd: curJd,
      tinChu: $("rtOwner").value,
      diaChi: $("rtAddr").value,
      nguoiGio: $("rtHonoree").value,
    });
    $("rtHonoreeWrap").hidden = curId !== "gio";
    $("rtTitleNote").textContent = I18n.lang === "en"
      ? item.summaryEn + " " + T("(Bản văn khấn truyền thống giữ nguyên tiếng Việt.)")
      : T("Tham khảo theo tập quán dân gian — hãy điều chỉnh lời khấn phù hợp truyền thống gia đình.");
    $("rtChecklist").innerHTML = item.checklist.map(c => `<li><label class="chk"><input type="checkbox">${esc(T(c))}</label></li>`).join("");
    const pre = $("rtText");
    pre.textContent = text;
    pre.style.fontSize = fontPx + "px";
  }

  function open(id, jd, honoree = "") {
    curJd = Number.isInteger(jd) ? jd : o.sel();
    if (id && RitualEngine.list().some(x => x.id === id)) curId = id;
    else {
      const hits = RitualEngine.matchForDay(curJd, AnnualEventsView.onJd(curJd));
      curId = hits.length ? hits[0].id : "mung1";
      if (!honoree && hits.length && hits[0].nguoiGio) honoree = hits[0].nguoiGio;
    }
    presetName = honoree || "";
    $("rtHonoree").value = presetName;
    fillSelect();
    $("rtDlg").showModal();
    render();
  }

  function section(jd) {
    const matches = RitualEngine.matchForDay(jd, AnnualEventsView.onJd(jd));
    if (!matches.length) return "";
    const btns = matches.map(m => {
      const it = RitualEngine.get(m.id);
      const lbl = m.label ? (T("Giỗ") + ": " + m.label) : (I18n.lang === "en" ? it.titleEn : it.title);
      return `<button type="button" class="rt-chip" data-rt-id="${esc(m.id)}" data-rt-name="${esc(m.nguoiGio || "")}">${esc(lbl)}</button>`;
    }).join(" ");
    return `<section class="rt-sec"><span class="rt-lbl">${esc(T("🙏 Văn khấn gợi ý:"))}</span> ${btns}</section>`;
  }

  function printPrayer() {
    document.body.classList.add("print-ritual");
    window.addEventListener("afterprint", () => document.body.classList.remove("print-ritual"), { once: true });
    window.print();
  }

  function init(opts) {
    o = opts;
    $("rtClose").onclick = () => $("rtDlg").close();
    $("rtPick").onchange = () => { curId = $("rtPick").value; render(); };
    for (const id of ["rtOwner", "rtAddr", "rtHonoree"]) $(id).oninput = render;
    $("rtFontDown").onclick = () => { fontPx = Math.max(12, fontPx - 2); render(); };
    $("rtFontUp").onclick = () => { fontPx = Math.min(26, fontPx + 2); render(); };
    $("rtCopy").onclick = async () => {
      const ok = await Dom.copy($("rtText").textContent);
      o.note(() => T(ok ? "✔ Đã chép bài văn khấn." : "✖ Không chép được văn khấn."), ok ? "good" : "bad");
    };
    $("rtPrint").onclick = printPrayer;
    $("detail").addEventListener("click", e => {
      const b = e.target.closest("[data-rt-id]");
      if (b) open(b.dataset.rtId, o.sel(), b.dataset.rtName);
    });
  }

  function relabel() { if ($("rtDlg").open) { fillSelect(); render(); } }

  return { init, open, section, relabel };
})();
