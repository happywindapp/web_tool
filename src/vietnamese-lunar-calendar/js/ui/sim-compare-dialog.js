// So sánh nhiều số SIM song song (dán nhiều số hoặc thêm từ số đang chấm), xếp hạng theo điểm/10 và xuất CSV.
const SimCompare = (() => {
  const esc = s => Dom.esc(s);
  const MAX_ITEMS = 50;
  let o, items = [], lastOwner = null;

  function sanitize(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(), out = [];
    for (const s of raw) {
      if (typeof s !== "string") continue;
      const p = SimNumber.parse(s);
      if (!p.error && !seen.has(p.text) && out.length < MAX_ITEMS) { seen.add(p.text); out.push(p.text); }
    }
    return out;
  }
  function load() { items = o && o.store ? sanitize(o.store.get("simCompare", [])) : []; }
  function save() { if (o && o.store) o.store.set("simCompare", items); }

  const parseMany = text => {
    const seen = new Set(items), added = [], bad = [];
    for (const raw of String(text || "").split(/[\r\n,;]+/)) {
      const s = raw.trim();
      if (!s) continue;
      const p = SimNumber.parse(s);
      if (p.error) { bad.push(s); continue; }
      if (!seen.has(p.text) && items.length + added.length < MAX_ITEMS) { seen.add(p.text); added.push(p.text); }
    }
    return { added, bad };
  };

  function ownerContext() {
    const snap = o.snapshot();
    if (!snap.birth) return { male: snap.male, chart: null, pillars: null, label: T("Chưa nhập ngày sinh — so sánh riêng dãy số") };
    const b = DateText.parse(snap.birth, { lunar: snap.lunar });
    if (b.error || b.jd > o.today) return { male: snap.male, chart: null, pillars: null, label: T("Ngày sinh ở tab SIM chưa hợp lệ — so sánh riêng dãy số") };
    const t = HoroApp.parseTime(snap.time);
    const s = LunarCal.jdToDate(b.jd);
    const chart = BirthChart.compute({ male: snap.male, d: s.d, m: s.m, y: s.y, hour: t && !t.error ? t.hour : undefined, minute: t && !t.error ? t.minute : undefined });
    const pillars = BaziUseful.solarPillars(chart, t && !t.error ? t : null);
    const cc = T(CanChi.CAN[chart.pillars.year.can]) + " " + T(CanChi.CHI[chart.pillars.year.chi]);
    return { male: snap.male, chart, pillars, label: T("Chủ SIM: {sex} · {date} · tuổi {cc} · mệnh {na}", { sex: T(snap.male ? "Nam giới" : "Nữ giới"), date: snap.birth, cc, na: T(chart.napAm) }) };
  }

  function ranked() {
    const own = ownerContext(), year = LunarCal.jdToDate(o.today).y;
    lastOwner = own;
    const rows = items.map(sim => {
      const num = SimNumber.parse(sim);
      const res = SimScore.evaluate({ ...num, chart: own.chart, pillars: own.pillars, year });
      return { sim, pretty: SimNumber.pretty(sim), carrier: SimNumber.carrier(sim) || "—", res };
    });
    rows.sort((a, b) => b.res.score - a.res.score || b.res.raw - a.res.raw);
    return { own, rows };
  }

  function render() {
    if (!$("scDlg").open) return;
    const { own, rows } = ranked();
    $("scOwner").textContent = own.label;
    const box = $("scTable");
    if (!rows.length) {
      box.innerHTML = `<p class="muted">${esc(T("Dán danh sách số SIM (mỗi dòng 1 số) rồi bấm “Thêm & So sánh”."))}</p>`;
      return;
    }
    const el = i => T(CanChi.ELEMENTS[i]);
    const vCls = v => v === "Rất tốt" || v === "Tốt" ? "good" : v === "Chưa hợp" ? "bad" : "";
    const trs = rows.map((r, idx) => {
      const yy = r.res.criteria.find(c => c.id === "yinyang").yy;
      const role = r.res.bazi ? " · " + T(r.res.bazi.role[r.res.el]) : "";
      const hex = SimScoreView.hexName(r.res.hex.main) + " (" + T(r.res.hex.main.rating) + ")";
      return `<tr><td>${idx + 1}</td><td><button type="button" class="lnk" data-sc-pick="${esc(r.sim)}"><b>${esc(r.pretty)}</b></button><br><small class="muted">${esc(r.carrier)}</small></td>`
        + `<td><b>${esc(I18n.num(r.res.score))}</b>/10 <span class="tag ${vCls(r.res.verdict)}">${esc(T(r.res.verdict))}</span>${r.res.capped ? ` <span class="tag bad">${esc(T("Quẻ Hung"))}</span>` : ""}</td>`
        + `<td>${esc(hex)}</td><td>${esc(el(r.res.el) + role)}</td>`
        + `<td>${yy.even}:${yy.odd}</td><td>${r.res.nut} · ${r.res.goodPairs}/${r.res.pairs.length}</td>`
        + `<td><button type="button" data-sc-del="${esc(r.sim)}" title="${esc(T("Xóa"))}">✕</button></td></tr>`;
    }).join("");
    box.innerHTML = `<div class="wx-table"><table class="hours"><thead><tr><th>#</th><th>${esc(T("Số SIM"))}</th><th>${esc(T("Điểm"))}</th><th>${esc(T("Quẻ chủ"))}</th><th>${esc(T("Ngũ hành"))}</th><th>${esc(T("Âm:Dương"))}</th><th>${esc(T("Nút · Cát"))}</th><th></th></tr></thead><tbody>${trs}</tbody></table></div>`;
  }

  function addText() {
    const { added, bad } = parseMany($("scInput").value);
    items = [...items, ...added];
    save();
    $("scInput").value = "";
    $("scErr").textContent = bad.length ? "✖ " + T("Bỏ qua {n} số không hợp lệ: {list}", { n: bad.length, list: bad.slice(0, 5).join(", ") }) : "";
    render();
  }

  function exportCsv() {
    const { rows } = ranked();
    if (!rows.length) return;
    const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Rank", "SIM", "Carrier", "Score", "Verdict", "MainHexagram", "Element", "Nut", "GoodPairs"];
    const body = rows.map((r, i) => [i + 1, r.sim, r.carrier, r.res.score, r.res.verdict, r.res.hex.main.name, CanChi.ELEMENTS[r.res.el], r.res.nut, `${r.res.goodPairs}/${r.res.pairs.length}`]);
    const csv = "\uFEFF" + [head, ...body].map(r => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "so-sanh-sim.csv"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pinCurrent(sim) {
    const p = SimNumber.parse(sim);
    if (p.error) return false;
    if (!items.includes(p.text) && items.length < MAX_ITEMS) { items.push(p.text); save(); }
    return true;
  }

  function open() {
    const cur = o.snapshot().sim;
    if (cur) pinCurrent(cur);
    $("scErr").textContent = "";
    $("scDlg").showModal();
    render();
  }

  // opts: { store, today, snapshot, onPick: sim => void }
  function init(opts) {
    o = opts;
    load();
    $("scClose").onclick = () => $("scDlg").close();
    $("scAdd").onclick = addText;
    $("scClear").onclick = () => { items = []; save(); $("scErr").textContent = ""; render(); };
    $("scCsv").onclick = exportCsv;
    $("scDlg").addEventListener("click", e => {
      const del = e.target.closest("[data-sc-del]");
      if (del) { items = items.filter(x => x !== del.dataset.scDel); save(); return render(); }
      const pick = e.target.closest("[data-sc-pick]");
      if (pick) { $("scDlg").close(); o.onPick(pick.dataset.scPick); }
    });
  }

  function reload() { load(); render(); }
  function relabel() { if ($("scDlg").open) render(); }

  return { init, open, pinCurrent, reload, relabel, sanitize };
})();
