// ★ watchlist + board options in localStorage (prefixed per tool); every access survives blocked storage.
const Prefs = (() => {
  const P = "web_tool.vn-stock-price-board.";
  const get = (k, d) => { try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
  const has = k => { try { return localStorage.getItem(P + k) != null; } catch { return false; } };
  if (!SampleLedger.on) return { get, set, has };
  const mem = SampleLedger.prefs();
  return { get: (k, d) => mem.has(k) ? structuredClone(mem.get(k)) : k === "theme" ? get(k, d) : d, set: (k, v) => { mem.set(k, structuredClone(v)); return true; }, has: k => mem.has(k) };
})();

const Watch = (() => {
  const DEFAULT = ["VNM", "FPT", "HPG", "VCB", "MWG", "SSI"];
  let list = WatchParse.clean(Prefs.get("watch", DEFAULT));
  let backup = Prefs.get("watchBackup", null);
  const listeners = [];
  let saved = true;
  const changed = () => { saved = Prefs.set("watch", list); listeners.forEach(f => f()); };
  // Another tab may have changed the saved list → re-read before every write; after a failed save the copy in memory is the newer one.
  function sync() {
    if (!saved) return;
    list = WatchParse.clean(Prefs.get("watch", list));
    backup = Prefs.get("watchBackup", null);
  }
  addEventListener("storage", e => {
    if (!e.key || !/\.vn-stock-price-board\.watch(Backup)?$/.test(e.key)) return;
    const old = list.join();
    sync();
    if (list.join() !== old) listeners.forEach(f => f());
  });

  const all = () => [...list];
  const has = s => list.includes(s);
  function add(symbols) { sync(); const fresh = symbols.filter(s => !list.includes(s)); list = list.concat(fresh); if (fresh.length) changed(); return fresh; }
  function remove(symbols) { sync(); const n = list.length; list = list.filter(s => !symbols.includes(s)); if (list.length !== n) changed(); }
  const toggle = s => has(s) ? (remove([s]), false) : (add([s]), true);

  // Demo / share link replace the list but keep the previous one for "↶ Khôi phục danh mục trước".
  function replace(symbols) {
    sync();
    const next = WatchParse.clean(symbols);
    if (next.join() === list.join()) return false;
    // Keep the user's own list across several samples / links and across reloads.
    if (!backup) { backup = list; Prefs.set("watchBackup", backup); }
    list = next; changed();
    return true;
  }
  function undo() { sync(); if (!backup) return; list = WatchParse.clean(backup); backup = null; Prefs.set("watchBackup", null); changed(); }

  function move(fromSym, toSym) {
    sync();
    const i = list.indexOf(fromSym), j = list.indexOf(toSym);
    if (i < 0 || j < 0 || i === j) return false;
    const next = list.slice();
    const [item] = next.splice(i, 1);
    next.splice(j, 0, item);
    list = next; changed();
    return true;
  }

  return { all, has, add, remove, toggle, move, replace, undo, hasBackup: () => !!backup, saved: () => saved, onChange: f => listeners.push(f) };
})();
