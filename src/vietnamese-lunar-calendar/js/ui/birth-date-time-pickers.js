// Ngày sinh: nút 📅 mở bộ chọn ngày của trình duyệt, ghi lại theo radio dương/âm; giờ sinh: datalist 24 mốc giờ kèm canh giờ. Ô gõ tay vẫn giữ nguyên.
const BirthPickers = (() => {
  const pad = n => String(n).padStart(2, "0");
  const iso = jd => { const s = LunarCal.jdToDate(jd); return `${s.y}-${pad(s.m)}-${pad(s.d)}`; };
  const lunarText = jd => { const l = LunarCal.fromJd(jd); return `${pad(l.d)}/${pad(l.m)}${l.leap ? "n" : ""}/${l.y}`; };

  function fillHours() {
    $("birthHours").innerHTML = Array.from({ length: 24 }, (_, h) =>
      `<option value="${pad(h)}:00">${Dom.esc(T("giờ {chi}", { chi: T(CanChi.CHI[Math.floor((h + 1) / 2) % 12]) }))}</option>`).join("");
  }

  // ids: { text, pick, lunar? } (element ids); maxJd: optional jd ceiling; onPick(): called after the text box is filled.
  function attach({ text, pick, lunar }, maxJd, onPick) {
    const box = $(text), picker = $(pick);
    if (!box || !picker) return;
    fillHours();
    const isLunar = () => !!(lunar && $(lunar)?.checked);
    const maxLim = Number.isInteger(maxJd) ? maxJd : LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
    picker.min = `${LunarCal.MIN_YEAR}-01-01`;
    picker.max = iso(maxLim);
    // Opens on the date already typed (read with the selected calendar), else empty.
    const sync = () => { const r = DateText.parse(box.value, { lunar: isLunar() }); picker.value = r.jd && r.jd <= maxLim ? iso(r.jd) : ""; };
    picker.addEventListener("pointerdown", sync);
    picker.addEventListener("click", () => { try { picker.showPicker(); } catch { /* the native tap already opens it */ } });
    picker.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { sync(); try { picker.showPicker(); } catch { /* unsupported */ } } });
    picker.addEventListener("change", () => {
      if (!picker.value) return;
      const [y, m, d] = picker.value.split("-").map(Number), jd = LunarCal.jdFromDate(d, m, y);
      box.value = isLunar() ? lunarText(jd) : `${pad(d)}/${pad(m)}/${y}`;
      box.classList.remove("bad");
      if (onPick) onPick();
    });
  }

  I18n.onChange(fillHours);
  return { attach, fillHours };
})();
