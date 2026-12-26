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
  let prevRawSet = null, newIndices = new Set(), alertIndices = [], deferredCount = 0;
  let lastFolderText = null, lastFileTimes = null, titleAlertCount = 0, wasHidden = false;
  let app = null;

  const getSec = () => clampInterval(typeof FinStore !== "undefined" ? FinStore.get(SEC_KEY, DEFAULT_SEC) : DEFAULT_SEC);
  const setSec = v => { const s = clampInterval(v); if (typeof FinStore !== "undefined") FinStore.set(SEC_KEY, s); return s; };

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
    const parts = [];
    if (sameTab && enabled && pausedReason === "edit") {
      parts.push(`<div class="watch-edit-warn">${esc(T("Tự quét đã tạm dừng vì bạn đang sửa ô dữ liệu."))}`
        + ` <button type="button" data-wa="resume">${esc(T("Tiếp tục"))}</button></div>`);
    }
    if (sameTab && alertIndices.length) {
      const first = alertIndices[0];
      parts.push(`<div class="watch-alert-bad"><button type="button" class="watch-jump" data-wa="jump" data-i="${first}">${esc(T("Tự quét phát hiện {n} NAK / điện lỗi mới — bấm để nhảy tới điện #{first}.", { n: I18n.num(alertIndices.length), first: I18n.num(first + 1) }))}</button>`
        + ` <button type="button" data-wa="seen">${esc(T("Đã xem"))}</button></div>`);
    } else if (sameTab && deferredCount > 0) {
      parts.push(`<div class="watch-edit-warn">${esc(T("Tự quét phát hiện {n} điện lỗi trong file vừa đổi (< 2 giây) — chờ lần quét sau để xác nhận.", { n: I18n.num(deferredCount) }))}</div>`);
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
      const showNew = newIndices.size > 0 && tab === watchTab;
      newWrap.hidden = !showNew;
      newCnt.textContent = showNew ? T("{n} mới", { n: I18n.num(newIndices.size) }) : "";
    }
    renderBar();
  }

  function markSeen() {
    newIndices = new Set();
    alertIndices = [];
    deferredCount = 0;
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
      newIndices = new Set();
      alertIndices = [];
      deferredCount = 0;
      clearTitleAlerts();
    }
    lastFolderText = joinedText;
    lastFileTimes = fileTimes || null;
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

  async function scanOnce(opts = {}) {
    if (!enabled || scanning || !app) return null;
    const tab = app.tab();
    if (tab !== watchTab) return null;
    const st = FinFolder.getTabState ? FinFolder.getTabState(tab) : null;
    if (!st || !st.handle) { stop(); return null; }

    // Pause before overwriting if the user edited the input box since the last folder load/rescan.
    if (!opts.force && isEdited(app.state().text, lastFolderText)) {
      pausedReason = "edit";
      clearTimer();
      app.note(T("Tự quét đã tạm dừng vì bạn đang sửa ô dữ liệu."), "warn");
      syncUi();
      return { paused: "edit" };
    }

    scanning = true;
    const t0 = performance.now();
    try {
      if (!(await FinFolderReader.ensureReadPerm(st.handle))) {
        stop(T("Tự quét “{name}” đã dừng: mất quyền đọc thư mục.", { name: st.name }), "bad");
        return { stopped: "perm" };
      }
      const res = await FinFolder.openHandle(st.handle, { rescan: true, skipRecent: true, quiet: true, forceReload: !!opts.force });
      const scanMs = performance.now() - t0;
      if (!res) {
        fails++;
        if (fails >= MAX_FAIL) stop(T("Tự quét “{name}” đã dừng sau 3 lần lỗi liên tiếp.", { name: st.name }), "bad");
        else scheduleNext(scanMs);
        return { failed: true };
      }
      fails = 0;
      lastFolderText = res.joinedText ?? lastFolderText;
      lastFileTimes = res.fileTimes || lastFileTimes;

      const changed = res.added > 0 || res.changed > 0 || res.removed > 0;
      const msgs = app.state().result.messages;
      const rows = app.state().rows;
      const foundNew = changed || deferredCount > 0 ? diffNewIndices(prevRawSet, msgs) : [];
      if (changed) {
        newIndices = new Set(foundNew);
      }
      const msgFiles = foundNew.length ? mapMsgFiles(app.state().text, msgs) : null;
      const cls = foundNew.length ? classifyAlerts(foundNew, msgs, rows, msgFiles, lastFileTimes, Date.now(), SETTLE_MS) : { immediate: [], deferred: [] };
      alertIndices = cls.immediate;
      deferredCount = cls.deferred.length;
      if (changed) {
        // Keep deferred messages out of prevRawSet so the next scan re-evaluates them once settled (> 2s).
        const nextSet = new Set(msgs.map(m => m.raw));
        for (const i of cls.deferred) nextSet.delete(msgs[i].raw);
        prevRawSet = nextSet;
        if (alertIndices.length) {
          titleAlertCount = alertIndices.length;
          syncTitle();
          app.note(T("Tự quét phát hiện {n} NAK / điện lỗi mới — bấm để nhảy tới điện #{first}.", { n: I18n.num(alertIndices.length), first: I18n.num(alertIndices[0] + 1) }), "bad");
        } else if (newIndices.size) {
          app.note(T("Tự quét “{name}”: +{n} điện mới.", { name: st.name, n: I18n.num(newIndices.size) }), "good");
        }
        app.relist();
      } else if (deferredCount === 0 && alertIndices.length) {
        titleAlertCount = alertIndices.length;
        syncTitle();
        app.note(T("Tự quét phát hiện {n} NAK / điện lỗi mới — bấm để nhảy tới điện #{first}.", { n: I18n.num(alertIndices.length), first: I18n.num(alertIndices[0] + 1) }), "bad");
        prevRawSet = new Set(msgs.map(m => m.raw));
      }
      syncUi();
      scheduleNext(scanMs);
      return { ...res, scanMs, newCount: newIndices.size, alerts: alertIndices.length, deferred: deferredCount };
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
    newIndices = new Set();
    alertIndices = [];
    deferredCount = 0;
    clearTitleAlerts();
    baseTitle = document.title.replace(/^\(\d+\)\s+/, "");
    app.note(T("Đã bật tự quét “{name}” ({sec}s). Trình duyệt có thể giãn nhịp khi tab ẩn.", { name: st.name, sec: getSec() }));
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

  const isNewIndex = i => newIndices.has(i) && app && app.tab() === watchTab;
  const getNewSet = () => (newIndices.size && app && app.tab() === watchTab ? newIndices : null);

  return {
    ALLOWED_SEC, DEFAULT_SEC, SETTLE_MS,
    clampInterval, nextDelayMs, isEdited, formatTitle,
    rawOccurrence, findSelectedIndex, diffNewIndices, mapMsgFiles, classifyAlerts,
    init, syncUi, onFolderOpened, onTabChange, toggle, start, stop, scanOnce, resumeFromEdit, markSeen,
    isNewIndex, getNewSet,
    state: () => ({ enabled, watchTab, pausedReason, fails, newCount: newIndices.size, alertCount: alertIndices.length, deferredCount, intervalSec: getSec() }),
  };
})();
