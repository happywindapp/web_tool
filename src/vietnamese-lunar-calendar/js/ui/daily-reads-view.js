// Khung tab Danh ngôn · Sách · Phim · English · Kiến thức trong Chi tiết ngày: 🔄 đổi mục khác, ☆ lưu yêu thích, ⚙ chọn chủ đề (localStorage).
const DailyReads = (() => {
  const esc = s => Dom.esc(s);
  const KINDS = ["quote", "book", "movie", "english", "link"];
  const TAB = { quote: "💬 Danh ngôn", book: "📚 Sách", movie: "🎬 Phim", english: "🔤 English", link: "💡 Kiến thức" };
  const NEXT = { quote: "Đổi danh ngôn khác", book: "Đổi sách khác", movie: "Đổi phim khác", english: "Đổi từ khác", link: "Đổi trang kiến thức khác" };
  const SET = { quote: "Chọn chủ đề danh ngôn", book: "Chọn chủ đề sách", movie: "Chọn thể loại phim", english: "Chọn chủ đề từ vựng", link: "Chọn chủ đề kiến thức" };
  const canSpeak = typeof speechSynthesis !== "undefined";
  const say = text => canSpeak ? `<button type="button" class="say" data-say="${esc(text)}" title="${esc(T("Nghe phát âm"))}">🔊</button>` : "";
  const extra = { jd: null, quote: 0, book: 0, movie: 0, english: 0, link: 0 };
  let o, tab = "quote", open = false, showFavs = false;
  let allowed = { quote: [], book: [], movie: [], english: [], link: [] };
  let favs = { quote: [], book: [], movie: [], english: [], link: [] };

  const topicName = (kind, id) => { const t = DailyPick.TOPICS[kind].find(x => x[0] === id); return t ? T(t[1]) : id; };
  const itemKey = (kind, x) => kind === "quote" ? x.text : kind === "english" ? x.word : kind === "link" ? x.url : x.title;
  const findItem = (kind, key) => DailyPick.LISTS[kind].find(x => itemKey(kind, x) === key) || null;
  const isFav = (kind, x) => !!x && favs[kind].includes(itemKey(kind, x));

  function loadStorage() {
    const raw = o.store.get("topics", {});
    for (const k of KINDS) { const ids = DailyPick.TOPICS[k].map(t => t[0]); allowed[k] = Array.isArray(raw && raw[k]) ? raw[k].filter(id => ids.includes(id)) : []; }
    const rawF = o.store.get("favorites", {});
    for (const k of KINDS) favs[k] = Array.isArray(rawF && rawF[k]) ? rawF[k].filter(s => typeof s === "string").slice(0, 200) : [];
    const t0 = o.store.get("readsTab", "quote");
    if (KINDS.includes(t0)) tab = t0;
  }

  function panel() {
    if (!open) return "";
    const on = allowed[tab];
    const isOn = id => !on.length || on.includes(id);
    const box = ([id, name]) => `<label class="chk"><input type="checkbox" data-dr-topic="${tab}" value="${id}"${isOn(id) ? " checked" : ""}>${esc(T(name))}</label>`;
    const groups = DailyPick.GROUPS[tab];
    const list = groups ? groups.map(([name, ids], gi) => `<div class="dr-group"><label class="chk dr-group-head"><input type="checkbox" data-dr-group="${gi}"${ids.every(isOn) ? " checked" : ""}>${esc(T(name))}</label>`
      + `<div class="dr-topics">${DailyPick.TOPICS[tab].filter(t => ids.includes(t[0])).map(box).join("")}</div></div>`).join("") : `<div class="dr-topics">${DailyPick.TOPICS[tab].map(box).join("")}</div>`;
    return `<div class="dr-set"><b>${esc(T("Chủ đề được hiện"))}</b>${list}`
      + `<div class="nb-row"><small class="muted">${esc(T("Bỏ chọn hết = hiện tất cả"))}</small><button type="button" data-dr-all>${esc(T("Chọn tất cả"))}</button>`
      + `<button type="button" class="main" data-dr-close>${esc(T("Xong"))}</button></div></div>`;
  }

  function renderItem(kind, x) {
    const topic = `<span class="tag">${esc(topicName(kind, x.topic))}</span>`;
    if (kind === "quote") return `<blockquote class="quote">${esc(T(x.text))}<cite>— ${esc(T(x.by))} ${topic}</cite></blockquote>`;
    if (kind === "book") {
      const year = x.year < 0 ? T("{y} TCN", { y: -x.year }) : String(x.year);
      return `<p><b>${esc(T(x.title))}</b> — ${esc(x.author)} (${esc(year)}) ${topic}</p><p>${esc(T(x.about))}</p>`;
    }
    if (kind === "movie") return `<p><b>${esc(T(x.title))}</b> — ${esc(x.director)} (${x.year}) · ${esc(T(x.country))} ${topic}</p><p>${esc(T(x.about))}</p>`;
    if (kind === "english") {
      const trans = T(x.trans);
      return `<p class="en-word"><b lang="en">${esc(x.word)}</b>${say(x.word)} <span class="muted">${esc(x.ipa)}</span> <small class="muted">${esc(x.pos)} · ${esc(x.level)}</small> ${topic}</p>`
        + `<p>${esc(T(x.meaning))}</p><p lang="en"><i>${esc(x.example)}</i>${say(x.example)}</p>` + (trans !== x.example ? `<p class="muted">${esc(trans)}</p>` : "");
    }
    let host = x.url;
    try { host = new URL(x.url).hostname.replace(/^www\./, ""); } catch { /* keep url */ }
    return `<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(x.name)}</b></a> <small class="muted">${esc(host)} · ${x.lang === "vi" ? "VI" : "EN"}</small> ${topic}</p><p>${esc(T(x.about))}</p>`;
  }

  function favsPanel() {
    if (!showFavs) return "";
    const keys = favs[tab];
    if (!keys.length) return `<div class="dr-set"><p class="muted">${esc(T("Chưa lưu mục yêu thích nào ở tab này — bấm ☆ để lưu."))}</p></div>`;
    const rows = keys.map(k => {
      const it = findItem(tab, k);
      if (!it) return "";
      return `<li class="dr-fav-item"><div class="dr-fav-body">${renderItem(tab, it)}</div>`
        + `<button type="button" data-dr-unfav="${esc(k)}" title="${esc(T("Bỏ khỏi yêu thích"))}">✕</button></li>`;
    }).filter(Boolean).join("");
    return `<div class="dr-set"><div class="wx-head"><b>${esc(T("★ Đã lưu ({n})", { n: keys.length }))}</b>`
      + `<button type="button" data-dr-fav-close>${esc(T("Đóng"))}</button></div><ul class="dr-fav-list">${rows}</ul></div>`;
  }

  function html(jd) {
    if (extra.jd !== jd) Object.assign(extra, { jd, quote: 0, book: 0, movie: 0, english: 0, link: 0 });
    const cur = DailyPick.of(tab, jd, extra[tab], allowed[tab]);
    const starred = isFav(tab, cur), cnt = favs[tab].length;
    const starTip = starred ? T("Bỏ khỏi yêu thích") : T("Lưu vào yêu thích");
    const tabs = KINDS.map(k => `<button type="button" role="tab" data-dr-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? "on" : ""}">${esc(T(TAB[k]))}</button>`).join("");
    const fcBtn = tab === "english" ? `<button type="button" data-dr-flash title="${esc(T("Ôn từ vựng English bằng flashcard"))}">🃏</button>` : "";
    return `<section class="reads"><div class="reads-bar"><div class="seg reads-tabs" role="tablist">${tabs}<a class="btn study-link" href="../study.html" target="_blank" rel="noopener" title="${esc(T("Mở trang bài thi trắc nghiệm ôn tập"))}">🎓 Study</a></div><span class="dr-act">`
      + `<button type="button" data-dr-search title="${esc(T("Tìm kiếm trong tab này"))}">🔎</button>${fcBtn}`
      + `<button type="button" data-dr-star="${cur ? esc(itemKey(tab, cur)) : ""}" class="${starred ? "starred" : ""}" title="${esc(starTip)}">${starred ? "★" : "☆"}</button>`
      + `<button type="button" data-dr-favs aria-expanded="${showFavs}" title="${esc(T("Xem danh sách đã lưu"))}">📑${cnt ? ` <small>${cnt}</small>` : ""}</button>`
      + `<button type="button" data-dr-set title="${esc(T(SET[tab]))}" aria-expanded="${open}">⚙</button><button type="button" data-dr-next title="${esc(T(NEXT[tab]))}">🔄</button></span></div>`
      + panel() + favsPanel() + `<div class="reads-body">${cur ? renderItem(tab, cur) : `<p class="muted">${esc(T("Đang cập nhật dữ liệu."))}</p>`}</div></section>`;
  }

  // Browser text-to-speech (offline, no network): English voice if the system has one.
  function speak(text) {
    if (!canSpeak) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices().find(x => /^en(-|_)US/i.test(x.lang)) || speechSynthesis.getVoices().find(x => /^en/i.test(x.lang));
    u.lang = "en-US"; u.rate = 0.9; if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  function save() { o.store.set("topics", allowed); extra[tab] = 0; o.onChange(); }
  function saveFavs() { o.store.set("favorites", favs); o.onChange(); }

  // opts: { store, onChange: re-render the day pane }
  function init(opts) {
    o = opts;
    loadStorage();
    $("detail").addEventListener("click", e => {
      const sp = e.target.closest("[data-say]");
      if (sp) return speak(sp.dataset.say);
      const t = e.target.closest("[data-dr-tab],[data-dr-next],[data-dr-set],[data-dr-all],[data-dr-close],[data-dr-star],[data-dr-favs],[data-dr-fav-close],[data-dr-unfav],[data-dr-search],[data-dr-flash]");
      if (!t) return;
      if (t.hasAttribute("data-dr-search")) return DailyReadsSearch.open(tab, "browse");
      if (t.hasAttribute("data-dr-flash")) return DailyReadsSearch.open("english", "flash");
      if (t.dataset.drTab) { tab = t.dataset.drTab; open = false; showFavs = false; o.store.set("readsTab", tab); }
      else if (t.hasAttribute("data-dr-next")) extra[tab]++;
      else if (t.hasAttribute("data-dr-set")) { open = !open; if (open) showFavs = false; }
      else if (t.hasAttribute("data-dr-favs")) { showFavs = !showFavs; if (showFavs) open = false; }
      else if (t.hasAttribute("data-dr-fav-close")) showFavs = false;
      else if (t.hasAttribute("data-dr-star")) {
        const k = t.dataset.drStar;
        if (!k) return;
        favs[tab] = favs[tab].includes(k) ? favs[tab].filter(x => x !== k) : [k, ...favs[tab]].slice(0, 200);
        return saveFavs();
      } else if (t.hasAttribute("data-dr-unfav")) {
        favs[tab] = favs[tab].filter(x => x !== t.dataset.drUnfav);
        return saveFavs();
      } else if (t.hasAttribute("data-dr-all")) { allowed[tab] = []; return save(); }
      else open = false;
      o.onChange();
      if (t.dataset.drTab) $("detail").querySelector(".reads-tabs .on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    $("detail").addEventListener("change", e => {
      if (e.target.dataset.drGroup) {
        const ids = DailyPick.GROUPS[tab][+e.target.dataset.drGroup][1];
        $("detail").querySelectorAll("[data-dr-topic]").forEach(x => { if (ids.includes(x.value)) x.checked = e.target.checked; });
      } else if (!e.target.dataset.drTopic) return;
      const ids = [...$("detail").querySelectorAll("[data-dr-topic]")].filter(x => x.checked).map(x => x.value);
      allowed[tab] = ids.length === DailyPick.TOPICS[tab].length ? [] : ids;
      save();
    });
  }

  function toggleFav(k, key) {
    if (!KINDS.includes(k) || !key) return;
    favs[k] = favs[k].includes(key) ? favs[k].filter(x => x !== key) : [key, ...favs[k]].slice(0, 200);
    saveFavs();
  }

  return { init, html, speak, isFav: (k, key) => (favs[k] || []).includes(key), getFavs: k => favs[k] || [], toggleFav, reload: loadStorage };
})();
