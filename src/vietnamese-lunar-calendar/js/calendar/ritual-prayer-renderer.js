// Engine văn khấn offline: tự nhận diện bài phù hợp theo ngày đang chọn & tự điền ngày âm/dương, can chi năm-tháng-ngày, tên lễ/người giỗ.
const RitualEngine = (() => {
  const pad = n => String(n).padStart(2, "0");
  const dmy = s => `${pad(s.d)}/${pad(s.m)}/${s.y}`;
  const get = id => RitualData.ITEMS.find(x => x.id === id) || RitualData.ITEMS[0];

  function matchForDay(jd, annualHits = []) {
    const l = LunarCal.fromJd(jd), t = CanChi.solarTerm(jd), out = [];
    for (const h of annualHits) {
      if (h && h.ev && h.ev.kind === "memorial") {
        out.push({ id: "gio", nguoiGio: h.ev.title, label: h.ev.title });
      }
    }
    if (!l.leap) {
      if (l.m === 12 && l.d === l.monthLen) {
        out.push({ id: "giao-thua-ngoai" }, { id: "giao-thua-trong" });
      } else if (l.m === 12 && l.d === 23) out.push({ id: "tao-quan" });
      else if (l.m === 1 && l.d === 1) out.push({ id: "tet-m1" });
      else if (l.m === 1 && l.d === 3) out.push({ id: "hoa-vang" });
      else if (l.m === 1 && l.d === 15) out.push({ id: "ram-thang-gieng" });
      else if (l.m === 5 && l.d === 5) out.push({ id: "doan-ngo" });
      else if (l.m === 7 && l.d === 15) out.push({ id: "vu-lan" });
      else if (l.m === 8 && l.d === 15) out.push({ id: "trung-thu" });
      else if (l.d === 1) out.push({ id: "mung1" });
      else if (l.d === 15) out.push({ id: "ram" });
    }
    if (t.next && t.next.name === "Thanh minh") out.push({ id: "thanh-minh" });
    return out;
  }

  function render(id, opts = {}) {
    const item = get(id);
    const jd = Number.isInteger(opts.jd) ? opts.jd : LunarCal.jdFromDate(1, 1, 2026);
    const s = LunarCal.jdToDate(jd), l = LunarCal.fromJd(jd);
    const map = {
      namAm: String(l.y),
      canChiNam: CanChi.name(CanChi.year(l.y)),
      thangAm: l.m + (l.leap ? " (nhuận)" : ""),
      ngayAm: String(l.d),
      canChiNgay: CanChi.name(CanChi.day(jd)),
      ngayDuong: dmy(s),
      tinChu: String(opts.tinChu || "").trim() || "........................",
      diaChi: String(opts.diaChi || "").trim() || "........................",
      nguoiGio: String(opts.nguoiGio || "").trim() || "........................",
    };
    const text = item.body.replace(/\{(\w+)\}/g, (_, k) => map[k] !== undefined ? map[k] : `{${k}}`);
    return { item, text, map };
  }

  return { get, list: () => RitualData.ITEMS, matchForDay, render };
})();
