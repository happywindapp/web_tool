// Read-only folder watch: setTimeout loop (delay >= max(interval, 10x scanMs)), quiet reload preserving selection/scroll, new-msg badges, NAK/error alerts + title count, pause on edit.
const FinFolderWatch = (() => {
  const SEC_KEY = "watchSec", ALLOWED_SEC = [15, 30, 60], DEFAULT_SEC = 30;
  const SETTLE_MS = 2000, MAX_FAIL = 3;
  const esc = s => Dom.esc(s);
  const normEol = s => String(s ?? "").replace(/\r\n?/g, "\n");

  const clampInterval = v => { const n = Number(v); return ALLOWED_SEC.includes(n) ? n : DEFAULT_SEC; };
  const nextDelayMs = (intervalSec, lastScanMs) => Math.max(clampInterval(intervalSec) * 1000, Math.round(Math.max(0, Number(lastScanMs) || 0) * 10));
  const isEdited = (curText, lastFolderText) => lastFolderText !== null && lastFolderText !== undefined && normEol(curText) !== normEol(lastFolderText);
  const formatTitle = (baseTitle, count) => (count > 0 ? `(${count}) ${baseTitle}` : baseTitle);

  function rawOccurrence(msgs, idx) {
    const m = msgs && msgs[idx];
    if (!m) return { raw: null, occ: 0 };
    let occ = 0;
    for (let i = 0; i < idx; i++) if (msgs[i].raw === m.raw) occ++;
    return { raw: m.raw, occ };
  }

  function findSelectedIndex(msgs, prevRaw, prevOcc = 0) {
    if (!prevRaw || !Array.isArray(msgs)) return -1;
    let seen = 0, first = -1;
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i].raw !== prevRaw) continue;
      if (first < 0) first = i;
      if (seen === prevOcc) return i;
      seen++;
    }
    return first;
  }

  // Caret position after a background reload: text added or removed elsewhere must not move it to another message.
  function mapCaret(before, after, at) {
    const max = Math.min(before.length, after.length);
    let head = 0, tail = 0;
    while (head < max && before[head] === after[head]) head++;
    if (at <= head) return at;
    while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
    return before.length - at <= tail ? after.length - (before.length - at) : head;
  }

  function diffNewIndices(prevSet, msgs) {
    const out = [];
    if (!prevSet || !Array.isArray(msgs)) return out;
    for (let i = 0; i < msgs.length; i++) if (!prevSet.has(msgs[i].raw)) out.push(i);
    return out;
  }

  // Maps each message index to the nearest preceding "// <relPath>" divider line in joined folder text.
  function mapMsgFiles(text, msgs) {
    const out = [];
    if (!text || !Array.isArray(msgs) || !msgs.length) return out;
    const lines = text.split("\n");
    const fileAtLine = new Array(lines.length + 1);
    let cur = "";
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].replace(/\r$/, "");
      if (ln.startsWith("// ")) cur = ln.slice(3);
      fileAtLine[i + 1] = cur;
    }
    for (let i = 0; i < msgs.length; i++) {
      const line = msgs[i].pos ? msgs[i].pos.line : 1;
      out.push(fileAtLine[line] || "");
    }
    return out;
  }

  // Separates new NAK/error alerts into immediate vs deferred (file modified < settleMs ago, might still be mid-write).
  function classifyAlerts(newIndices, msgs, rows, msgFiles, fileTimes, nowMs, settleMs = SETTLE_MS) {
    const immediate = [], deferred = [];
    for (const i of newIndices) {
      const m = msgs[i], r = rows[i];
      if (!m || !r) continue;
      const isNak = m.kind === "ack" && m.ack && m.ack.status === "NAK";
      const isErr = r.e > 0;
      if (!isNak && !isErr) continue;
      const rel = msgFiles ? msgFiles[i] : "";
      const lm = fileTimes && rel ? (typeof fileTimes.get === "function" ? fileTimes.get(rel) : fileTimes[rel]) : undefined;
      if (typeof lm === "number" && lm > 0 && nowMs - lm < settleMs) deferred.push(i);
      else immediate.push(i);
    }
    return { immediate, deferred };
  }

  // Per-tab runtime state (enabled/disabled is intentionally NOT persisted across page reloads).
  let enabled = false, watchTab = "", pausedReason = "", fails = 0;
  let timer = null, scanning = false, baseTitle = "";
  let prevRawSet = null, newRaws = new Set(), alertRaws = new Set(), deferredRaws = new Map(), failedKey = "";
  let lastFolderText = null, lastFileTimes = null, titleAlertCount = 0, wasHidden = false;
  let app = null;

  const getSec = () => clampInterval(typeof FinStore !== "undefined" ? FinStore.get(SEC_KEY, DEFAULT_SEC) : DEFAULT_SEC);
  const setSec = v => { const s = clampInterval(v); if (typeof FinStore !== "undefined") FinStore.set(SEC_KEY, s); return s; };

  // Badges and alerts are kept by raw text: indices shift whenever a file is inserted before them.
  function indicesOf(raws) {
    const out = [];
    if (raws.size && app && app.tab() === watchTab) app.state().result.messages.forEach((m, i) => { if (raws.has(m.raw)) out.push(i); });
    return out;
  }
  const resetMarks = () => { newRaws = new Set(); alertRaws = new Set(); deferredRaws = new Map(); failedKey = ""; clearTitleAlerts(); };

  function clearTimer() { if (timer !== null) { clearTimeout(timer); timer = null; } }

  function syncTitle() {
    if (typeof document === "undefined") return;
    if (!baseTitle) baseTitle = document.title.replace(/^\(\d+\)\s+/, "");
    document.title = formatTitle(baseTitle, titleAlertCount);
  }

  function clearTitleAlerts() {
    if (titleAlertCount) { titleAlertCount = 0; syncTitle(); }
  }

  function renderBar() {
    const bar = typeof $ === "function" ? $("watchBar") : null;
    if (!bar) return;
    const sameTab = app && app.tab() === watchTab;
    const parts = [], alerts = indicesOf(alertRaws);
    if (sameTab && enabled && pausedReason === "edit") {
      parts.push(`<div class="watch-edit-warn">${esc(T("Tự quét đã tạm dừng vì bạn đang sửa ô dữ liệu."))}`
        + ` <button type="button" data-wa="resume">${esc(T("Tiếp tục"))}</button></div>`);
    }
    if (alerts.length) {
      const first = alerts[0];
      parts.push(`<div class="watch-alert-bad"><button type="button" class="watch-jump" data-wa="jump" data-i="${first}">${esc(T("Tự quét phát hiện {n} NAK / điện lỗi mới — bấm để nhảy tới điện #{first}.", { n: I18n.num(alerts.length), first: I18n.num(first + 1) }))}</button>`
        + ` <button type="button" data-wa="seen">${esc(T("Đã xem"))}</button></div>`);
    } else if (sameTab && deferredRaws.size) {
      parts.push(`<div class="watch-edit-warn">${esc(T("Tự quét phát hiện {n} điện lỗi trong file vừa đổi (< 2 giây) — chờ lần quét sau để xác nhận.", { n: I18n.num(deferredRaws.size) }))}</div>`);
    }
    bar.innerHTML = parts.join("");
    bar.hidden = !parts.length;
  }

  function syncUi() {
    if (typeof $ !== "function" || !app) return;
    const grp = $("watchGrp"), btn = $("watchBtn"), secEl = $("watchSec"), newWrap = $("watchNewWrap"), newCnt = $("watchNewCnt");
    const tab = app.tab();
    const st = typeof FinFolder !== "undefined" && FinFolder.getTabState ? FinFolder.getTabState(tab) : null;
    const canShow = typeof window !== "undefined" && typeof window.showDirectoryPicker === "function" && st && st.handle;
    if (grp) grp.hidden = !canShow;
    const active = enabled && watchTab === tab;
    if (btn) {
      btn.classList.toggle("on", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.textContent = active ? `👁 ${T("Đang tự quét")}` : T("👁 Tự quét");
    }
    if (secEl) secEl.value = String(getSec());
    if (newWrap && newCnt) {
      const n = indicesOf(newRaws).length;
      newWrap.hidden = !n;
      newCnt.textContent = n ? T("{n} mới", { n: I18n.num(n) }) : "";
    }
    renderBar();
  }

  // Deferred messages stay: their error has not been shown yet.
  function markSeen() {
    newRaws = new Set();
    alertRaws = new Set();
    clearTitleAlerts();
    if (app) app.relist();
    syncUi();
  }

  function scheduleNext(lastScanMs) {
    clearTimer();
    if (!enabled || pausedReason || !app || app.tab() !== watchTab) return;
    const delay = nextDelayMs(getSec(), lastScanMs);
    timer = setTimeout(() => { timer = null; scanOnce(); }, delay);
  }

  function stop(msg, cls = "muted") {
    enabled = false; pausedReason = ""; fails = 0;
    clearTimer();
    if (msg && app) app.note(msg, cls);
    syncUi();
  }

  function onFolderOpened(tab, joinedText, fileTimes, isRescan) {
    if (enabled && tab !== watchTab) { syncUi(); return; }
    if (!isRescan) {
      if (enabled && watchTab === tab) stop();
      prevRawSet = new Set(app ? app.state().result.messages.map(m => m.raw) : []);
      resetMarks();
    }
    lastFolderText = joinedText;
    lastFileTimes = fileTimes || null;
    if (isRescan && enabled && !scanning) {
      absorb(true, "");
      if (pausedReason === "edit") { pausedReason = ""; scheduleNext(0); }
    }
    syncUi();
  }

  function onTabChange(tab) {
    clearTimer();
    if (enabled && tab !== watchTab) {
      pausedReason = "tab";
      if (app) app.note(T("Tự quét tạm dừng khi chuyển tab — quay lại {tab} để chạy tiếp.", { tab: FinTabs.label(watchTab) }));
    } else if (enabled && tab === watchTab && pausedReason === "tab") {
      pausedReason = "";
      scheduleNext(0);
    }
    syncUi();
  }

  // Adds what the loaded messages bring to the unseen badges/alerts; only "Đã xem" (or the message leaving the folder) removes them.
  function absorb(changed, name) {
    if (!changed && !deferredRaws.size) return;
    const { text, rows, result: { messages: msgs } } = app.state();
    const found = diffNewIndices(prevRawSet, msgs), rawOf = i => msgs[i].raw;
    const now = Date.now(), cls = classifyAlerts(found, msgs, rows, found.length ? mapMsgFiles(text, msgs) : null, lastFileTimes, now, SETTLE_MS);
    // Unchanged for 2s by our own clock is settled too: a file server running ahead would otherwise hold the alert back.
    const waiting = cls.deferred.filter(i => !(now - deferredRaws.get(rawOf(i)) >= SETTLE_MS));
    const settled = [...cls.immediate, ...cls.deferred.filter(i => !waiting.includes(i))];
    const live = new Set(msgs.map(m => m.raw));
    for (const set of [newRaws, alertRaws]) for (const r of set) if (!live.has(r)) set.delete(r);
    if (titleAlertCount > alertRaws.size) { titleAlertCount = alertRaws.size; syncTitle(); }
    const freshNew = found.filter(i => !deferredRaws.has(rawOf(i)));
    const freshAlerts = settled.filter(i => !alertRaws.has(rawOf(i)));
    freshNew.forEach(i => newRaws.add(rawOf(i)));
    freshAlerts.forEach(i => alertRaws.add(rawOf(i)));
    // Kept out of prevRawSet so the next scan re-evaluates them once settled (> 2s).
    deferredRaws = new Map(waiting.map(i => [rawOf(i), deferredRaws.get(rawOf(i)) ?? now]));
    for (const r of deferredRaws.keys()) live.delete(r);
    prevRawSet = live;
    if (freshAlerts.length) {
      const all = indicesOf(alertRaws);
      titleAlertCount += freshAlerts.length;
      syncTitle();
      app.note(T("Tự quét phát hiện {n} NAK / điện lỗi mới — bấm để nhảy tới điện #{first}.", { n: I18n.num(all.length), first: I18n.num(all[0] + 1) }), "bad");
    } else if (name && freshNew.length) {
      app.note(T("Tự quét “{name}”: +{n} điện mới.", { name, n: I18n.num(freshNew.length) }), "good");
    }
    if (changed) app.relist();
  }

  function pauseForEdit() {
    pausedReason = "edit";
    clearTimer();
    app.note(T("Tự quét đã tạm dừng vì bạn đang sửa ô dữ liệu."), "warn");
    syncUi();
    return { paused: "edit" };
  }

  async function scanOnce(opts = {}) {
    if (!enabled || scanning || !app) return null;
    const tab = app.tab();
    if (tab !== watchTab) return null;
    const st = FinFolder.getTabState ? FinFolder.getTabState(tab) : null;
    if (!st || !st.handle) { stop(); return null; }

    // Pause before overwriting if the user edited the input box since the last folder load/rescan.
    const textAtStart = app.state().text;
    if (!opts.force && isEdited(textAtStart, lastFolderText)) return pauseForEdit();
    // Checked again after the read: the user may have typed, changed tab or switched the watch off meanwhile.
    const canApply = () => enabled && app.tab() === tab && app.state().text === textAtStart;

    scanning = true;
    const t0 = performance.now();
    try {
      if (!(await FinFolderReader.ensureReadPerm(st.handle))) {
        stop(T("Tự quét “{name}” đã dừng: mất quyền đọc thư mục.", { name: st.name }), "bad");
        return { stopped: "perm" };
      }
      const res = await FinFolder.openHandle(st.handle, { rescan: true, skipRecent: true, quiet: true, forceReload: !!opts.force, canApply });
      const scanMs = performance.now() - t0;
      // null: another folder read is still running, so this turn is skipped.
      if (!res) { scheduleNext(scanMs); return { busy: true }; }
      if (res.aborted) return enabled && app.tab() === tab ? pauseForEdit() : res;
      fails = 0;
      lastFolderText = res.joinedText ?? lastFolderText;
      lastFileTimes = res.fileTimes || lastFileTimes;

      absorb(res.added > 0 || res.changed > 0 || res.removed > 0, st.name);
      const failedNow = (res.failedNames || []).join("\n");
      if (failedNow && failedNow !== failedKey) app.note(T("✖ Không đọc được: {names}", { names: res.failedNames.slice(0, 3).join(", ") }), "bad");
      failedKey = failedNow;
      syncUi();
      scheduleNext(scanMs);
      return { ...res, scanMs, newCount: newRaws.size, alerts: alertRaws.size, deferred: deferredRaws.size };
    } catch {
      fails++;
      const scanMs = performance.now() - t0;
      if (fails >= MAX_FAIL) stop(T("Tự quét “{name}” đã dừng sau 3 lần lỗi liên tiếp.", { name: st.name }), "bad");
      else scheduleNext(scanMs);
      return { failed: true };
    } finally {
      scanning = false;
    }
  }

  function start() {
    const tab = app.tab();
    const st = FinFolder.getTabState ? FinFolder.getTabState(tab) : null;
    if (!st || !st.handle) return;
    enabled = true; watchTab = tab; pausedReason = ""; fails = 0;
    const msgs = app.state().result.messages;
    prevRawSet = new Set(msgs.map(m => m.raw));
    lastFolderText = st.lastText ?? app.state().text;
    lastFileTimes = st.fileTimes || null;
    resetMarks();
    baseTitle = document.title.replace(/^\(\d+\)\s+/, "");
    app.note(T("Đã bật tự quét “{name}” ({sec}s). Trình duyệt có thể giãn nhịp khi tab ẩn.", { name: st.name, sec: getSec() })
      + (st.cap === false ? " " + T("⚠ Chỉ theo dõi phần đã đọc vì thư mục vượt ngưỡng — bấm Quét lại để chọn đọc hết.") : ""), st.cap === false ? "warn" : undefined);
    syncUi();
    scheduleNext(0);
  }

  function toggle() {
    if (enabled && watchTab === app.tab()) stop(T("Đã tắt tự quét."));
    else start();
  }

  function resumeFromEdit() {
    if (!enabled || app.tab() !== watchTab) return;
    pausedReason = "";
    syncUi();
    scanOnce({ force: true });
  }

  function init(deps) {
    app = deps;
    if (typeof document === "undefined") return;
    baseTitle = document.title.replace(/^\(\d+\)\s+/, "");
    const btn = $("watchBtn"), secEl = $("watchSec"), seenBtn = $("watchSeenBtn"), bar = $("watchBar");
    if (btn) btn.onclick = toggle;
    if (secEl) {
      secEl.value = String(getSec());
      secEl.onchange = () => { setSec(secEl.value); if (enabled && !pausedReason) scheduleNext(0); };
    }
    if (seenBtn) seenBtn.onclick = markSeen;
    if (bar) bar.onclick = e => {
      const b = e.target.closest("button[data-wa]");
      if (!b) return;
      if (b.dataset.wa === "resume") resumeFromEdit();
      else if (b.dataset.wa === "seen") markSeen();
      else if (b.dataset.wa === "jump") {
        const idx = Number(b.dataset.i);
        FinApp.setMode("read");
        FinApp.select(idx);
        PhoneLayout.show(2);
        clearTitleAlerts();
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) wasHidden = true;
      else if (wasHidden) { wasHidden = false; clearTitleAlerts(); }
    });
    I18n.onChange(() => { baseTitle = document.title.replace(/^\(\d+\)\s+/, ""); syncTitle(); syncUi(); });
    syncUi();
  }

  const getNewSet = () => { const idx = indicesOf(newRaws); return idx.length ? new Set(idx) : null; };

  return {
    ALLOWED_SEC, DEFAULT_SEC, SETTLE_MS,
    clampInterval, nextDelayMs, isEdited, formatTitle,
    rawOccurrence, findSelectedIndex, mapCaret, diffNewIndices, mapMsgFiles, classifyAlerts,
    init, syncUi, onFolderOpened, onTabChange, toggle, start, stop, scanOnce, resumeFromEdit, markSeen,
    getNewSet,
    state: () => ({ enabled, watchTab, pausedReason, fails, newCount: newRaws.size, alertCount: alertRaws.size, deferredCount: deferredRaws.size, intervalSec: getSec() }),
  };
})();
