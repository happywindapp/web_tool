// Hộp thoại tìm kiếm/duyệt 5 kho Đọc mỗi ngày & ôn Flashcard từ vựng English (mặc định từ đã lưu ★, hoặc lọc theo CEFR).
const DailyReadsSearch = (() => {
  const esc = s => Dom.esc(s);
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();
  const TAB_LBL = { quote: "💬 Danh ngôn", book: "📚 Sách", movie: "🎬 Phim", english: "🔤 English", link: "💡 Kiến thức" };
  let o, kind = "quote", mode = "browse", fcDeck = [], fcIdx = 0, fcFlip = false, fcKnown = 0;

  const itemKey = (k, x) => k === "quote" ? x.text : k === "english" ? x.word : k === "link" ? x.url : x.title;
  const searchText = (k, x) => k === "quote" ? [x.text, T(x.text), x.by, T(x.by)]
    : k === "english" ? [x.word, x.meaning, T(x.meaning), x.example, x.level]
    : k === "link" ? [x.name, x.url, x.about, T(x.about)]
    : [x.title, T(x.title), x.author || x.director || "", x.about, T(x.about)];

  function syncMode() {
    $("drFcTab").hidden = kind !== "english";
    if (kind !== "english" && mode === "flash") mode = "browse";
    $("drBrowseTab").classList.toggle("on", mode === "browse");
    $("drFcTab").classList.toggle("on", mode === "flash");
    $("drBrowsePane").hidden = mode !== "browse";
    $("drFcPane").hidden = mode !== "flash";
  }

  function renderBrowse() {
    const q = norm($("drQuery").value), topic = $("drTopic").value;
    const all = DailyPick.LISTS[kind] || [];
    const matched = all.filter(x => {
      if (topic && x.topic !== topic) return false;
      if (!q) return true;
      return searchText(kind, x).some(s => norm(s).includes(q));
    });
    const shown = matched.slice(0, 60);
    $("drMeta").textContent = T("Hiện {shown}/{total} mục:", { shown: shown.length, total: matched.length });
    const rows = shown.map(x => {
      const k = itemKey(kind, x), fav = o.isFav(kind, k);
      const body = kind === "quote" ? `<b>“${esc(T(x.text))}”</b> <small class="muted">— ${esc(T(x.by))}</small>`
        : kind === "english" ? `<b lang="en">${esc(x.word)}</b> <small class="muted">${esc(x.ipa)} · ${esc(x.level)}</small> — ${esc(T(x.meaning))}`
        : kind === "link" ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(x.name)}</b></a> — <small>${esc(T(x.about))}</small>`
        : `<b>${esc(T(x.title))}</b> <small class="muted">— ${esc(x.author || x.director || "")} (${x.year})</small>`;
      const tip = T(fav ? "Bỏ khỏi yêu thích" : "Lưu vào yêu thích");
      return `<li class="dr-fav-item"><div class="dr-fav-body">${body}</div>`
        + `<button type="button" data-drs-star="${esc(k)}" class="${fav ? "starred" : ""}" title="${esc(tip)}">${fav ? "★" : "☆"}</button></li>`;
    }).join("");
    $("drList").innerHTML = rows || `<li class="muted">${esc(T("Không tìm thấy kết quả phù hợp."))}</li>`;
  }

  function buildDeck() {
    const src = $("drFcSource").value;
    const all = DailyPick.LISTS.english || [];
    if (src === "fav") {
      const favSet = new Set(o.getFavs("english"));
      fcDeck = all.filter(x => favSet.has(x.word));
    } else if (src === "all") fcDeck = all.slice(0, 60);
    else fcDeck = all.filter(x => x.level === src).slice(0, 60);
    fcIdx = 0; fcFlip = false; fcKnown = 0;
  }

  function renderFlash() {
    const box = $("drFcCard");
    if (!fcDeck.length) {
      $("drFcProg").textContent = "0/0";
      box.innerHTML = `<p class="muted">${esc(T("Chưa có từ nào trong bộ ôn — bấm ☆ lưu từ hoặc đổi sang cấp độ A2/B1/B2/C1."))}</p>`;
      $("drFcActions").hidden = true;
      return;
    }
    const w = fcDeck[fcIdx % fcDeck.length];
    $("drFcProg").textContent = T("Thẻ {i}/{n} · Đã thuộc {k}", { i: (fcIdx % fcDeck.length) + 1, n: fcDeck.length, k: fcKnown });
    $("drFcActions").hidden = false;
    const canSpeak = typeof speechSynthesis !== "undefined";
    const sayBtn = text => canSpeak ? ` <button type="button" class="say" data-say="${esc(text)}" title="${esc(T("Nghe phát âm"))}">🔊</button>` : "";
    box.innerHTML = `<div class="fc-front"><b lang="en" class="fc-word">${esc(w.word)}</b>${sayBtn(w.word)}<div class="muted">${esc(w.ipa)} · ${esc(w.pos)} · ${esc(w.level)}</div></div>`
      + (fcFlip
        ? `<div class="fc-back"><p><b>${esc(T(w.meaning))}</b></p><p lang="en"><i>${esc(w.example)}</i>${sayBtn(w.example)}</p><p class="muted">${esc(T(w.trans))}</p></div>`
        : `<p class="muted fc-hint">${esc(T("Bấm thẻ hoặc nhấn Space để xem nghĩa"))}</p>`);
  }

  function fillTopics() {
    const el = $("drTopic"), cur = el.value;
    el.innerHTML = `<option value="">${esc(T("Mọi chủ đề"))}</option>`
      + (DailyPick.TOPICS[kind] || []).map(([id, lbl]) => `<option value="${esc(id)}">${esc(T(lbl))}</option>`).join("");
    if ([...el.options].some(op => op.value === cur)) el.value = cur;
  }

  function open(k, initialMode = "browse") {
    kind = TAB_LBL[k] ? k : "quote";
    mode = k === "english" && initialMode === "flash" ? "flash" : "browse";
    $("drTitle").textContent = T("🔎 Duyệt & Tìm · {tab}", { tab: T(TAB_LBL[kind]) });
    $("drQuery").value = "";
    fillTopics();
    syncMode();
    $("drDlg").showModal();
    if (mode === "flash") { buildDeck(); renderFlash(); }
    else { renderBrowse(); $("drQuery").focus(); }
  }

  function init(opts) {
    o = opts;
    $("drClose").onclick = () => $("drDlg").close();
    $("drBrowseTab").onclick = () => { mode = "browse"; syncMode(); renderBrowse(); };
    $("drFcTab").onclick = () => { mode = "flash"; syncMode(); buildDeck(); renderFlash(); };
    $("drQuery").oninput = renderBrowse;
    $("drTopic").onchange = renderBrowse;
    $("drFcSource").onchange = () => { buildDeck(); renderFlash(); };
    $("drFcCard").onclick = e => {
      if (e.target.closest("[data-say]")) return o.speak(e.target.closest("[data-say]").dataset.say);
      if (fcDeck.length) { fcFlip = !fcFlip; renderFlash(); }
    };
    $("drFcAgain").onclick = () => { if (!fcDeck.length) return; fcIdx = (fcIdx + 1) % fcDeck.length; fcFlip = false; renderFlash(); };
    $("drFcKnow").onclick = () => { if (!fcDeck.length) return; fcKnown++; fcDeck.splice(fcIdx % fcDeck.length, 1); if (fcIdx >= fcDeck.length) fcIdx = 0; fcFlip = false; renderFlash(); };
    $("drList").onclick = e => {
      const b = e.target.closest("[data-drs-star]");
      if (b) { o.toggleFav(kind, b.dataset.drsStar); renderBrowse(); }
    };
    document.addEventListener("keydown", e => {
      if ($("drDlg").open && mode === "flash" && e.key === " " && !e.target.matches("button, input, select")) {
        e.preventDefault(); fcFlip = !fcFlip; renderFlash();
      }
    });
  }

  function relabel() { if ($("drDlg").open) { fillTopics(); if (mode === "flash") renderFlash(); else renderBrowse(); } }

  return { init, open, relabel };
})();
