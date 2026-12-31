// Báo thức / đếm ngược: đặt theo ngày + giờ AM/PM hoặc đếm ngược, chọn kiểu chuông, Snooze +5/+10p, opt-in Notification API; lưu localStorage.
const Alarms = (() => {
  const MAX_NOTE = 200;
  const TONES = {
    standard: { type: "sine", notes: [[880, 0, 0.18], [880, 0.3, 0.18], [880, 0.6, 0.18]], vol: 0.2 },
    gentle: { type: "triangle", notes: [[523.25, 0, 0.28], [659.25, 0.25, 0.28], [783.99, 0.5, 0.36]], vol: 0.16 },
    urgent: { type: "square", notes: [[1046, 0, 0.12], [880, 0.16, 0.12], [1046, 0.32, 0.12], [880, 0.48, 0.12]], vol: 0.12 },
  };
  let o, list = [], ringTimer = 0, lastFired = [], opts = { tone: "standard", notify: false };
  const esc = s => Dom.esc(s);
  const pad = n => String(n).padStart(2, "0");
  const jdOf = ms => { const d = new Date(ms); return LunarCal.jdFromDate(d.getDate(), d.getMonth() + 1, d.getFullYear()); };
  const when = ms => { const d = new Date(ms), h = d.getHours(); return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() + " " + pad(h % 12 || 12) + ":" + pad(d.getMinutes()) + " " + (h < 12 ? "AM" : "PM"); };
  const save = () => { list.sort((a, b) => a.at - b.at); o.store.set("alarms", list); o.onChange(); renderList(); };
  const saveOpts = () => o.store.set("alarmOpts", opts);

  const REPEATS = new Set(["once", "daily", "weekdays"]);
  function nextOccurrence(atMs, repeat, nowMs = Date.now()) {
    if (!REPEATS.has(repeat) || repeat === "once") return null;
    const d = new Date(atMs);
    let guard = 0;
    while (d.getTime() <= nowMs && guard < 4000) {
      d.setDate(d.getDate() + 1);
      guard++;
      if (repeat === "weekdays") {
        const wd = d.getDay();
        if (wd === 0 || wd === 6) continue;
      }
      if (d.getTime() > nowMs) return d.getTime();
    }
    if (repeat === "weekdays") {
      while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    }
    return d.getTime() > nowMs ? d.getTime() : null;
  }

  function loadStorage() {
    const raw = o.store.get("alarms", []);
    list = Array.isArray(raw) ? raw.filter(a => a && typeof a.id === "string" && Number.isFinite(a.at)).map(a => ({ id: a.id, at: a.at, note: String(a.note || "").slice(0, MAX_NOTE), repeat: REPEATS.has(a.repeat) ? a.repeat : "once" })) : [];
    list.sort((a, b) => a.at - b.at);
    const ro = o.store.get("alarmOpts", null);
    opts = { tone: ro && TONES[ro.tone] ? ro.tone : "standard", notify: !!(ro && ro.notify) };
  }

  // Countdown text: "1n 02:03:04" when a day or more is left.
  function left(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(t / 86400), r = t % 86400;
    return (d ? T("{n}n", { n: d }) + " " : "") + pad(Math.floor(r / 3600)) + ":" + pad(Math.floor(r / 60) % 60) + ":" + pad(r % 60);
  }

  function renderList() {
    $("alList").innerHTML = list.length ? list.map(a => {
      const rep = a.repeat === "daily" ? " · 🔁 " + T("Hằng ngày") : a.repeat === "weekdays" ? " · 🔁 " + T("T2–T6") : "";
      return `<li><span><b>${esc(when(a.at))}</b>${esc(rep)} ${esc(a.note || T("(không ghi chú)"))}</span><button type="button" data-al-del="${esc(a.id)}" title="${esc(T("Xóa báo thức"))}">✕</button></li>`;
    }).join("")
      : `<li class="muted">${esc(T("Chưa có báo thức nào."))}</li>`;
  }

  function syncOptControls() {
    const tSel = $("alTone"), nChk = $("alNotify"), nWrap = $("alNotifyWrap");
    if (tSel) tSel.value = opts.tone;
    const canNotif = typeof Notification !== "undefined";
    if (nWrap) nWrap.hidden = !canNotif;
    if (nChk) nChk.checked = canNotif && opts.notify && Notification.permission === "granted";
  }

  function open() {
    const s = LunarCal.jdToDate(o.sel());
    $("alDay").textContent = T("Ngày {d}", { d: pad(s.d) + "/" + pad(s.m) + "/" + s.y });
    $("alNote").value = ""; $("alErr").textContent = "";
    syncOptControls();
    renderList();
    $("alDlg").showModal();
  }

  function add() {
    const countdown = $("alModeCd").checked, now = Date.now();
    let at;
    if (countdown) {
      const ms = ((+$("alCdH").value || 0) * 3600 + (+$("alCdM").value || 0) * 60 + (+$("alCdS").value || 0)) * 1000;
      if (ms <= 0) { $("alErr").textContent = T("Nhập thời gian đếm ngược lớn hơn 0."); return; }
      at = now + ms;
    } else {
      const s = LunarCal.jdToDate(o.sel()), h12 = +$("alH").value, pm = $("alAmPm").value === "PM";
      at = new Date(s.y, s.m - 1, s.d, (h12 % 12) + (pm ? 12 : 0), +$("alM").value).getTime();
      if (at <= now) { $("alErr").textContent = T("Giờ này đã qua — chọn giờ khác hoặc ngày khác trên lịch."); return; }
    }
    const repeat = countdown ? "once" : (REPEATS.has($("alRepeat")?.value) ? $("alRepeat").value : "once");
    list.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 5), at, note: $("alNote").value.trim().slice(0, MAX_NOTE), repeat });
    $("alNote").value = ""; $("alErr").textContent = "";
    save();
  }

  function beep(toneName) {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const cfg = TONES[toneName || opts.tone] || TONES.standard;
      cfg.notes.forEach(([freq, t, dur]) => {
        const g = ac.createGain(), x = ac.createOscillator();
        x.type = cfg.type; x.frequency.value = freq; g.gain.value = cfg.vol;
        x.connect(g); g.connect(ac.destination); x.start(ac.currentTime + t); x.stop(ac.currentTime + t + dur);
      });
    } catch { /* audio blocked */ }
  }

  function notifyDesktop(due) {
    if (!opts.notify || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    try {
      const body = due.map(a => a.note || when(a.at)).join(" · ");
      new Notification(T("⏰ Lịch vạn niên — Tới giờ!"), { body });
    } catch { /* blocked */ }
  }

  function ring(due) {
    lastFired = due;
    $("alFireText").innerHTML = due.map(a => `<p><b>⏰ ${esc(when(a.at))}</b><br>${esc(a.note || T("(không ghi chú)"))}</p>`).join("");
    if (!$("alFire").open) $("alFire").showModal();
    notifyDesktop(due);
    clearInterval(ringTimer);
    let n = 0;
    beep();
    ringTimer = setInterval(() => { if (++n >= 40 || !$("alFire").open) clearInterval(ringTimer); else beep(); }, 1500);
  }

  function snooze(mins) {
    clearInterval(ringTimer);
    const now = Date.now(), target = now + mins * 60000;
    const note = lastFired.map(a => a.note).filter(Boolean).join(" · ") || T("Báo lại ({n} phút)", { n: mins });
    list.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 5), at: target, note: note.slice(0, MAX_NOTE) });
    $("alFire").close();
    save();
  }

  // Called every second: fires due alarms; returns the clock label (countdown to the nearest alarm) or null.
  function tick() {
    const now = Date.now(), due = list.filter(a => a.at <= now);
    if (due.length) {
      const kept = list.filter(a => a.at > now);
      for (const a of due) {
        if (a.repeat && a.repeat !== "once") {
          const next = nextOccurrence(a.at, a.repeat, now);
          if (next) kept.push({ ...a, at: next });
        }
      }
      list = kept;
      save(); ring(due);
    }
    return list.length ? { text: "⏰ " + left(list[0].at - now), title: when(list[0].at) + (list[0].note ? " · " + list[0].note : "") } : null;
  }

  // opts: { store, sel: () => selected jd, onChange: re-render the month (⏰ marks) }
  function init(config) {
    o = config;
    loadStorage();
    const h = $("alH"), m = $("alM");
    h.innerHTML = Array.from({ length: 12 }, (_, i) => `<option>${i + 1}</option>`).join("");
    m.innerHTML = Array.from({ length: 60 }, (_, i) => `<option value="${i}">${pad(i)}</option>`).join("");
    const d = new Date(); h.value = String(d.getHours() % 12 || 12); m.value = String(d.getMinutes()); $("alAmPm").value = d.getHours() < 12 ? "AM" : "PM";
    $("detail").addEventListener("click", e => { if (e.target.closest(".aclock")) open(); });
    $("alAdd").onclick = add;
    $("alClose").onclick = () => $("alDlg").close();
    $("alList").addEventListener("click", e => { const b = e.target.closest("[data-al-del]"); if (b) { list = list.filter(a => a.id !== b.dataset.alDel); save(); } });
    document.querySelectorAll("[name=alMode]").forEach(r => { r.onchange = () => { $("alAlarmBox").hidden = $("alModeCd").checked; $("alCdBox").hidden = !$("alModeCd").checked; }; });
    $("alCdBox").addEventListener("click", e => {
      const pre = e.target.closest("[data-al-pre]");
      if (!pre) return;
      const mins = +pre.dataset.alPre;
      $("alCdH").value = String(Math.floor(mins / 60));
      $("alCdM").value = String(mins % 60);
      $("alCdS").value = "0";
    });
    $("alTone").onchange = () => { opts.tone = $("alTone").value; saveOpts(); };
    $("alToneTest").onclick = () => beep($("alTone").value);
    $("alNotify").onchange = async () => {
      if (!$("alNotify").checked) { opts.notify = false; saveOpts(); return; }
      if (typeof Notification === "undefined") { $("alNotify").checked = false; return; }
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      opts.notify = perm === "granted";
      $("alNotify").checked = opts.notify;
      if (!opts.notify) $("alErr").textContent = T("Trình duyệt chưa cấp quyền thông báo.");
      saveOpts();
    };
    $("alStop").onclick = () => { clearInterval(ringTimer); $("alFire").close(); };
    $("alFire").addEventListener("click", e => { const s = e.target.closest("[data-al-snooze]"); if (s) snooze(+s.dataset.alSnooze); });
  }

  return { init, open, tick, nextOccurrence, days: () => new Set(list.map(a => jdOf(a.at))), reload: loadStorage };
})();
