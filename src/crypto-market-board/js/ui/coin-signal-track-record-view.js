// Track-record section under OutlookView's signal table (on demand, cached 30 min per coin) + 1-line hint for the 🔔 alert dialog.
const CoinSignalTrackView = (() => {
  const TTL = 30 * 60e3, LIMIT = 2000;
  const cache = new Map();
  let seq = 0, curSym = "";
  const e = s => Dom.esc(s ?? "");
  const day = t => t ? new Date(t * 1000).toISOString().slice(0, 10).split("-").reverse().join("/") : "—";
  const spct = (v, d = 1) => v == null || !Number.isFinite(v) ? "—" : Fmt.signed(v, d) + "%";
  const tone = v => v > 0 ? "up" : v < 0 ? "down" : "";
  const getCached = sym => { const h = cache.get(String(sym || "").toUpperCase()); return h && Date.now() - h.at < TTL ? h.res : null; };

  function cell(s, h) {
    if (!s) return `<td class="muted">—</td>`;
    const ex = s.excess == null ? "—" : `Δ ${spct(s.excess)}`;
    const exCls = s.lowSample ? "" : tone(s.excess);
    const winCls = s.lowSample || s.win == null ? "" : s.win >= 60 ? "ok" : s.win <= 40 ? "no" : "";
    const winTxt = s.win == null ? T("không hướng") : T("đúng {p}%", { p: Fmt.en(s.win, 0) });
    const tip = T("{k} lần không chồng (cách nhau ≥ {h} ngày) / {n} lần", { k: s.nIndep, h, n: s.n });
    return `<td class="${s.lowSample ? "str-low" : ""}">`
      + `<div><b class="${exCls}">${e(ex)}</b>${s.lowSample ? ` <span class="str-tag">${e(T("ít mẫu"))}</span>` : ""}</div>`
      + `<div class="muted str-sub">${e(T("TB {a} · TV {m}", { a: spct(s.avg), m: spct(s.median) }))}</div>`
      + `<div class="muted str-sub"><span class="str-win ${winCls}">${e(winTxt)}</span> · <span title="${e(tip)}">${e(T("k.chồng {k}/{n}", { k: s.nIndep, n: s.n }))}</span></div>`
      + `</td>`;
  }

  function best(rows) {
    const scored = rows.filter(r => r.dir !== "none" && r.h[20] && !r.h[20].lowSample && r.h[20].win != null && r.h[20].excess != null)
      .map(r => ({ r, edge: r.dir === "up" ? r.h[20].excess : -r.h[20].excess }))
      .filter(x => x.edge > 0 && x.r.h[20].win >= 55)
      .sort((a, b) => b.edge - a.edge || b.r.h[20].win - a.r.h[20].win);
    return scored.length ? scored[0].r : null;
  }

  function resultsHtml(res) {
    const H = CoinSignalTrack.H, b = best(res.rows);
    const sum = b
      ? T("Nổi bật nhất (sau 20 ngày, đủ mẫu): “{s}” — TB {a} (mọi ngày {m}, Δ {d}), đúng hướng {w}% ({k} lần không chồng).", {
        s: T(CoinSignals.META[b.key][0]), a: spct(b.h[20].avg), m: spct(res.base[20].avg), d: spct(b.h[20].excess),
        w: Fmt.en(b.h[20].win, 0), k: b.h[20].nIndep,
      })
      : T("Chưa có tín hiệu nào đủ mẫu (≥ 5 lần không chồng) và vượt trội rõ so với mọi ngày sau 20 ngày.");
    const head = `<tr><th>${e(T("Tín hiệu"))}</th><th class="r">${e(T("Số lần"))}</th>${H.map(h => `<th>${e(T("Sau {n} ngày", { n: h }))}</th>`).join("")}<th>${e(T("Lần gần nhất"))}</th></tr>`;
    const body = res.rows.map(r => {
      const meta = CoinSignals.META[r.key] || [r.key, ""];
      const dot = r.dir === "up" ? "up" : r.dir === "down" ? "down" : "warn";
      return `<tr class="${r.n ? "" : "str-zero"}" title="${e(T(meta[1]))}">`
        + `<td><i class="str-dot ${dot}">●</i> ${e(T(meta[0]))}</td>`
        + `<td class="r">${r.n}</td>`
        + H.map(h => cell(r.h[h], h)).join("")
        + `<td class="muted">${e(day(r.last))}</td></tr>`;
    }).join("");
    const baseRow = `<tr class="str-base"><td>${e(T("Mọi ngày (tham chiếu)"))}</td><td class="r">${res.usedBars}</td>`
      + H.map(h => {
        const x = res.base[h];
        if (!x) return `<td>—</td>`;
        return `<td><div><b>${e(T("TB {a}", { a: spct(x.avg) }))}</b></div>`
          + `<div class="muted str-sub">${e(T("TV {m} · tăng {p}%", { m: spct(x.median), p: Fmt.en(x.up, 0) }))}</div></td>`;
      }).join("")
      + `<td></td></tr>`;
    const span = T("Dữ liệu ngày {a} – {b} ({n} nến đã đóng)", { a: day(res.from), b: day(res.to), n: res.usedBars });
    const note = T("Chỉ dùng nến ngày đã đóng, không nhìn trước tương lai. Δ = chênh lệch trung bình so với mọi ngày cùng kỳ (con số chính). Tín hiệu cách nhau < N ngày bị chồng; dưới 5 lần không chồng sẽ làm mờ và ghi “ít mẫu”, không tô màu. Chưa trừ phí, quá khứ không bảo đảm tương lai, không phải lời khuyên đầu tư.");
    return `<p class="str-sum">${e(sum)} <span class="muted">${e(span)}</span></p>`
      + `<div class="str-scroll"><table class="dtable str-t"><thead>${head}</thead><tbody>${body}${baseRow}</tbody></table></div>`
      + `<p class="sc-note">${e(note)}</p>`;
  }

  function show(box, res) {
    const btn = box.querySelector("button"), status = box.querySelector(".str-status"), out = box.querySelector(".str-out");
    if (!btn || !status || !out) return;
    btn.disabled = false;
    btn.textContent = T("▶ Chạy lại kiểm chứng");
    status.textContent = T("{n} nến ngày đã đóng ({a} – {b})", { n: res.usedBars, a: day(res.from), b: day(res.to) });
    out.innerHTML = resultsHtml(res);
  }

  async function run(box, tok, sym, pair) {
    const btn = box.querySelector("button"), status = box.querySelector(".str-status"), out = box.querySelector(".str-out");
    if (!btn || !status || !out) return;
    btn.disabled = true;
    status.textContent = T("Đang tải nến ngày lịch sử…");
    try {
      const raw = await Spot.klines(pair, "1d", LIMIT);
      if (tok !== seq || sym !== curSym || !box.isConnected) return;
      const res = CoinSignalTrack.run(raw, { tz: Spot.TZ, years: CoinSignalTrack.YEARS });
      if (!res) {
        btn.disabled = false;
        status.textContent = "";
        out.innerHTML = `<p class="muted pad">${e(T("Chưa đủ lịch sử giá (cần ≥ 260 nến ngày đã đóng)."))}</p>`;
        return;
      }
      cache.set(sym.toUpperCase(), { at: Date.now(), res });
      show(box, res);
    } catch (err) {
      if (tok !== seq || sym !== curSym || !box.isConnected) return;
      console.warn("CoinSignalTrackView.run - load klines fail", pair, err.message);
      btn.disabled = false;
      status.textContent = "";
      out.innerHTML = `<div class="errbox">${e(T("Không tải được nến để kiểm chứng tín hiệu."))} <button type="button" class="str-retry">${e(T("Thử lại"))}</button></div>`;
      const retry = out.querySelector(".str-retry");
      if (retry) retry.addEventListener("click", () => run(box, tok, sym, pair));
    }
  }

  function mount(el, sym, pair) {
    if (!el || !pair) return;
    const tok = ++seq, key = String(sym || "").toUpperCase();
    curSym = key;
    el.innerHTML = `<div class="dsec str-head"><b>${e(T("Kiểm chứng tín hiệu (tối đa 5 năm)"))}</b><span class="muted">${e(T("so với mọi ngày cùng kỳ"))}</span></div>`
      + `<div class="str-bar"><button type="button" class="main">${e(T("▶ Kiểm chứng tín hiệu"))}</button><span class="muted str-status"></span></div><div class="str-out"></div>`;
    const hit = getCached(key);
    if (hit) show(el, hit);
    el.querySelector("button").addEventListener("click", () => run(el, tok, key, pair));
  }

  function hint(sym, signal, interval) {
    if (interval !== "1d" || !CoinSignals.KEYS.includes(signal)) return "";
    const s = String(sym || "").toUpperCase(), res = getCached(s);
    if (!res) return "";
    const row = res.rows.find(r => r.key === signal);
    if (!row || !row.n) return T("Trên {s}: 0 lần trong kỳ đã kiểm chứng.", { s });
    const h20 = row.h[20], b20 = res.base[20];
    if (!h20 || !b20) return T("Trên {s}: {n} lần (chưa đủ 20 ngày để chốt).", { s, n: row.n });
    return h20.lowSample
      ? T("Trên {s}: {n} lần (ít mẫu), sau 20 ngày {a} (mọi ngày {b})", { s, n: h20.n, a: spct(h20.avg), b: spct(b20.avg) })
      : T("Trên {s}: {n} lần, sau 20 ngày {a} (mọi ngày {b})", { s, n: h20.n, a: spct(h20.avg), b: spct(b20.avg) });
  }

  return { mount, cancel: () => { seq++; }, getCached, hint };
})();
