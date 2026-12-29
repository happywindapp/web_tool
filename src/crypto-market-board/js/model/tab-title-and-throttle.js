// Pure helpers for tab title price formatting, Date.now()-based throttling (no setTimeout), and staleness check.
const TitleFmt = (() => {
  const num = (n, d) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

  function defaultPrice(last) {
    const a = Math.abs(last);
    if (a >= 1000) return num(last, 0);
    if (a >= 1) return num(last, 2);
    if (a === 0) return "0";
    const dec = Math.min(8, Math.max(4, 3 - Math.floor(Math.log10(a))));
    return last.toFixed(dec).replace(/(\.\d*?[1-9])0+$/, "$1");
  }

  function formatTitle(info, baseTitle) {
    const base = baseTitle || (info && info.baseTitle) || "";
    if (!info || !info.sym || !Number.isFinite(info.last) || info.last <= 0) return base;
    const price = info.priceText ? String(info.priceText) : defaultPrice(info.last);
    const parts = [price];
    if (Number.isFinite(info.pct)) {
      const arrow = info.pct > 0 ? "▲" : info.pct < 0 ? "▼" : "•";
      parts.push(`${arrow}${Math.abs(info.pct).toFixed(1)}%`);
    }
    parts.push(String(info.sym));
    return parts.join(" ");
  }

  function createThrottle(intervalMs = 1000, nowFn = () => Date.now()) {
    let lastAt = 0;
    return {
      shouldRun(force = false) {
        const now = nowFn();
        if (force || !lastAt || now - lastAt >= intervalMs) { lastAt = now; return true; }
        return false;
      },
      reset() { lastAt = 0; },
    };
  }

  const isStale = (lastAt, now = Date.now(), maxAgeMs = 90000) => Number.isFinite(lastAt) && lastAt > 0 && (now - lastAt) > maxAgeMs;

  return { formatTitle, createThrottle, isStale, defaultPrice };
})();
