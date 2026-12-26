// Breadth part of the "Sức mạnh" tab: on demand, load two years of candles of the VN100 tickers and keep only the daily percentages.
const BreadthView = (() => {
  const NAMES = BreadthHistory.MAS.map(n => "MA" + n), YEAR = 365 * 864e5, listeners = [], changed = () => listeners.forEach(f => f());
  const e = s => Dom.esc(s ?? ""), dmy = TradeInput.dmy, pc = v => v === null ? "–" : Fmt.en(v, 1) + "%";
  let result = saved(), progress = null, error = false, seq = 0, open = false;

  function saved() {
    const c = Prefs.get("breadth", null), num = v => typeof v === "number" && Number.isFinite(v);
    return c && Array.isArray(c.rows) && c.rows.length > 1 && num(c.n) && num(c.total) && c.rows.every(r => Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && num(r[1]) && r.length === 5 && r.slice(2).every(v => v === null || num(v))) ? c : null;
  }

  async function run() {
    const my = ++seq, alive = () => my === seq;
    error = false; progress = { done: 0, total: 0 }; changed();
    try {
      const to = RelStrength.lastDay(Date.now()), now = Math.floor(Date.now() / 1000), acc = new Map();
      const [syms, index] = await Promise.all([Feed.list("VN100"), History.load("VNINDEX", "D", now - 400 * 86400, now)]);
      if (!alive()) return;
      if (!syms.length || !index.length) throw new Error("empty basket or index");
      progress.total = syms.length; changed();
      let n = 0;
      await DailyBars.each(syms, { alive, onBars: (s, bars) => { if (bars.length) { n++; BreadthHistory.add(acc, bars); } }, onStep: done => { progress.done = done; if (done % 10 === 0) changed(); } });
      if (!alive()) return;
      if (n < syms.length / 2) throw new Error(`only ${n}/${syms.length} tickers loaded`);
      result = { rows: BreadthHistory.rows(acc, index, n, new Date(Date.parse(to) - YEAR).toISOString().slice(0, 10), to), n, total: syms.length };
      Prefs.set("breadth", result);
    } catch (err) { console.warn("BreadthView.run - fail", err); if (alive()) error = true; }
    if (alive()) { progress = null; changed(); }
  }

  function html(width) {
    const state = progress ? T("Đang tải nến {d}/{n} mã…", { d: progress.done, n: progress.total || "…" }) : error ? T("Phân tích lỗi — thử lại sau.") : "";
    const head = `<div class="dsec rs-bar">${progress ? `<button data-rs="breadth" data-v="stop">✕ ${e(T("Huỷ"))}</button>` : `<button data-rs="breadth" data-v="run">🔍 ${e(result ? T("Phân tích lại") : T("Phân tích"))}</button>`}<span class="${error ? "bad" : "muted"}">${e(state)}</span></div>`;
    if (!result) return head + `<p class="muted pad">${e(T("Bấm “Phân tích” để tính mỗi phiên có bao nhiêu % mã VN100 nằm trên MA20, MA50 và MA200 trong 1 năm qua (tải lịch sử giá 2 năm của 100 mã, khoảng 10–40 giây)."))}</p>`;
    const list = result.rows, last = list[list.length - 1], ago = list[Math.max(0, list.length - 21)];
    const cards = NAMES.map((n, k) => {
      const v = last[k + 2], was = ago[k + 2], diff = v === null || was === null ? null : v - was;
      return `<span><i class="sw s${k + 1}"></i>${e(T("Trên {n}", { n }))} <b>${pc(v)}</b> ${diff === null ? "" : `<span class="${diff > 0 ? "up" : diff < 0 ? "down" : ""}" title="${e(T("So với 20 phiên trước (điểm %)"))}">${Fmt.signed(diff, 1)}</span>`}</span>`;
    }).join("");
    const svg = StrengthSvg.breadth(list, { names: NAMES, indexName: "VNINDEX", name: T("Biểu đồ độ rộng VN100; số liệu có trong bảng bên dưới"), dateText: d => `${d.slice(5, 7)}/${d.slice(2, 4)}` }, width);
    const th = [T("Ngày giao dịch"), ...NAMES, "VNINDEX"].map(h => `<th>${e(h)}</th>`).join("");
    const table = `<details class="er-sectors" data-rs-box${open ? " open" : ""}><summary data-rs="box">${e(T("Bảng số liệu ({n} phiên)", { n: list.length }))}</summary>`
      + (open ? `<div class="rs-table"><table class="dtable num"><thead><tr>${th}</tr></thead><tbody>${list.slice().reverse().map(r => `<tr><td>${dmy(r[0])}</td><td>${pc(r[2])}</td><td>${pc(r[3])}</td><td>${pc(r[4])}</td><td>${Fmt.en(r[1], 2)}</td></tr>`).join("")}</tbody></table></div>` : "") + "</details>";
    const miss = result.n < result.total ? `<p class="bad pad">${e(T("Không tải được {n} mã, tỷ lệ tính trên {m} mã còn lại.", { n: result.total - result.n, m: result.n }))}</p>` : "";
    return head + miss + `<div class="legend pad rs-cards">${cards}<span>${e(T("phiên {d}", { d: dmy(last[0]) }))}</span></div><div class="rs-chart">${svg}<div class="rs-tip" hidden></div></div>${table}`
      + `<p class="muted pad">${e(T("Tỷ lệ cao nghĩa là nhiều mã cùng tăng, không chỉ vài mã vốn hoá lớn kéo chỉ số. Dùng danh sách VN100 hiện tại cho cả quá khứ nên số liệu cũ có thể đẹp hơn thực tế (survivorship bias)."))}</p>`;
  }

  // Tooltip text at a horizontal position (0–1) of the chart; also moves the crosshair.
  function at(svg, share) {
    const [l, r, w] = svg.dataset.rsLines.split(",").map(Number), list = result?.rows;
    if (!list) return "";
    const i = Math.max(0, Math.min(list.length - 1, Math.round((share * w - l) / (w - l - r) * (list.length - 1)))), x = l + i / (list.length - 1) * (w - l - r), row = list[i], line = svg.querySelector(".cross");
    line.setAttribute("x1", x); line.setAttribute("x2", x);
    return [dmy(row[0]), ...NAMES.map((n, k) => `${n}: ${pc(row[k + 2])}`), `VNINDEX: ${Fmt.en(row[1], 2)}`].join("\n");
  }

  function act(v) {
    if (v === "run" && !progress) run();
    else if (v === "stop") { seq++; progress = null; changed(); }
  }

  return { html, act, at, setOpen: v => { if (v === open) return; open = v; changed(); }, onChange: f => listeners.push(f) };
})();
