// Pure: one backup file for every tool. Values stay the exact strings found in localStorage; they are never parsed here.
// Plain:     { app: "web_tool.hub", version: 1, exportedAt, origin, tools: { <group>: { <key>: "<string>" } }, oneEditor? }
// Encrypted: { app: "web_tool.hub", version: 1, encrypted: true, kdf: "pbkdf2-sha256", iter, salt, iv, ct }
const HubBackup = (() => {
  const APP = "web_tool.hub", VERSION = 1, STUDY = "web_tool.study", MAX_BYTES = 200 * 1024 * 1024, MAX_KEY = 300;
  const DAY = 86400000, BACKUP_DAYS = 14, SNOOZE_DAYS = 7, LS_QUOTA = 5 * 1024 * 1024, MIN_ITER = 100000, MAX_ITER = 2000000;
  const fail = code => Object.assign(new Error(code), { code });
  const isBackup = head => /^\ufeff?\s*\{\s*"app"\s*:\s*"(?:web_tool\.(?:hub|study)|one-editor-(?:profile|library))"/.test(head);
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const PREFIXES = STORAGE_GROUPS.flatMap(g => g.prefixes.map(p => [p, g])).sort((a, b) => b[0].length - a[0].length);
  const PERSONAL_IDS = new Set(STORAGE_GROUPS.filter(g => g.own || g.id === "study").map(g => g.id));

  // → the group a key belongs to, or null for a key of something else (or a cache).
  function groupOf(key) {
    const g = PREFIXES.find(([p]) => key.startsWith(p))?.[1];
    return !g || g.skip?.test(key) ? null : g;
  }

  // Storage-like → { group: { key: string } }; One Editor's own keys go through its profile file instead.
  function collect(store) {
    const out = {};
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i), g = groupOf(k), v = g && !g.idb ? store.getItem(k) : null;
      if (v !== null) (out[g.id] ??= {})[k] = v;
    }
    return out;
  }

  // Character count (UTF-16 code units, matching Chrome's ~5.2M-char localStorage quota) across all keys.
  function storageUsage(store) {
    let backupChars = 0, cacheChars = 0, otherChars = 0;
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i), v = store.getItem(k);
      if (typeof k !== "string" || typeof v !== "string") continue;
      const n = k.length + v.length;
      const owner = PREFIXES.find(([p]) => k.startsWith(p))?.[1];
      if (!owner) otherChars += n;
      else if (owner.skip?.test(k)) cacheChars += n;
      else backupChars += n;
    }
    const totalChars = backupChars + cacheChars + otherChars;
    const pct = Math.min(100, Math.round((totalChars / LS_QUOTA) * 1000) / 10);
    return { backupChars, cacheChars, otherChars, totalChars, quotaChars: LS_QUOTA, pct };
  }

  const isEmptyValue = raw => {
    if (typeof raw !== "string") return true;
    const s = raw.trim();
    return !s || s === "null" || s === '""' || s === "[]" || s === "{}";
  };

  // One Editor counts as having personal data only when something beyond prefs exists (notes, library, unsaved, pending unload).
  const hasEditorData = editor => !!editor && (!!editor.left || !!editor.unsaved || Object.entries(editor.counts || {}).some(([k, v]) => k !== "prefs" && v > 0));

  function personalGroupIds({ tools = {}, hasEditor = false }) {
    const ids = new Set();
    if (hasEditor) ids.add("one-editor");
    for (const g of STORAGE_GROUPS) {
      if (!PERSONAL_IDS.has(g.id) || g.idb) continue;
      const items = tools[g.id];
      if (!items) continue;
      if (Object.entries(items).some(([k, v]) => !g.prefs?.test(k) && !isEmptyValue(v))) ids.add(g.id);
    }
    return ids;
  }

  // Should we gently remind the user to back up? Only when real personal / study data exists.
  function reminder({ tools = {}, hasEditor = false, backupAt = 0, snoozeUntil = 0, now = Date.now() }) {
    const hasPersonal = personalGroupIds({ tools, hasEditor }).size > 0;
    const days = backupAt > 0 && now >= backupAt ? Math.floor((now - backupAt) / DAY) : null;
    if (!hasPersonal) return { due: false, hasPersonal: false, days };
    if (snoozeUntil > 0 && now < snoozeUntil) return { due: false, hasPersonal: true, days };
    const due = !backupAt || now - backupAt >= BACKUP_DAYS * DAY;
    return { due, hasPersonal: true, days };
  }

  // True only when every group holding real personal data is selected (history is optional).
  function isCompleteBackup({ tools = {}, hasEditor = false, selected = new Set() }) {
    const need = personalGroupIds({ tools, hasEditor });
    for (const id of need) if (!selected.has(id)) return false;
    return need.size > 0;
  }

  const build = ({ tools, oneEditor, origin = "", now = new Date() }) => ({ app: APP, version: VERSION, exportedAt: now.toISOString(), origin, tools, ...(oneEditor ? { oneEditor } : {}) });
  const size = items => Object.entries(items).reduce((n, [k, v]) => n + k.length + v.length, 0);

  // Untrusted text → { exportedAt, tools, oneEditor, ignored }; keys are grouped again here, the file's own grouping is not trusted.
  // Throws .code "big" | "json" | "format" | "newer" | "profile" | "empty" | "encrypted".
  function parse(text) {
    if (text.length > MAX_BYTES) throw fail("big");
    let o;
    try { o = JSON.parse(TextUtil.stripBom(text)); } catch { throw fail("json"); }
    if (o?.app === "one-editor-profile" || o?.app === "one-editor-library") throw fail("profile");
    if (o?.app !== APP && o?.app !== STUDY) throw fail("format");
    if (!Number.isInteger(o.version) || o.version < 1) throw fail("format");
    if (o.version > VERSION) throw fail("newer");
    if (o.app === APP && o.encrypted === true) {
      if (o.kdf !== "pbkdf2-sha256" || !Number.isInteger(o.iter) || o.iter < MIN_ITER || o.iter > MAX_ITER
        || typeof o.salt !== "string" || !o.salt || typeof o.iv !== "string" || !o.iv || typeof o.ct !== "string" || !o.ct) throw fail("format");
      throw Object.assign(fail("encrypted"), { envelope: { salt: o.salt, iv: o.iv, ct: o.ct, iter: o.iter } });
    }
    const sources = o.app === STUDY ? [o.data] : isObj(o.tools) ? Object.values(o.tools) : [];
    const tools = {};
    let ignored = 0;
    for (const [k, v] of sources.filter(isObj).flatMap(Object.entries)) {
      const g = groupOf(k);
      if (!g || g.idb || typeof v !== "string" || k.length > MAX_KEY || (o.app === STUDY && g.id !== "study")) { ignored++; continue; }
      (tools[g.id] ??= {})[k] = v;
    }
    const oneEditor = isObj(o.oneEditor) && o.oneEditor.app === "one-editor-profile" ? o.oneEditor : null;
    if (!Object.keys(tools).length && !oneEditor) throw fail("empty");
    return { exportedAt: typeof o.exportedAt === "string" ? o.exportedAt.slice(0, 40) : "", tools, oneEditor, ignored };
  }

  async function encrypt(payload, pw, crypt = Crypt) {
    const salt = crypt.salt(), k = await crypt.key(pw, salt, crypt.ITER), sealed = await crypt.seal(JSON.stringify(payload), k);
    return { app: APP, version: VERSION, encrypted: true, kdf: "pbkdf2-sha256", iter: crypt.ITER, salt: crypt.b64u(salt), iv: sealed.iv, ct: sealed.ct };
  }

  async function decrypt(envelope, pw, crypt = Crypt) {
    const k = await crypt.key(pw, crypt.unb64u(envelope.salt), envelope.iter);
    const plain = await crypt.unseal(envelope, k);
    return parse(plain);
  }

  // Items of one group against this browser → { fresh, same, diff } counts.
  function compare(items, store) {
    const out = { fresh: 0, same: 0, diff: 0 };
    for (const [k, v] of Object.entries(items)) { const now = store.getItem(k); out[now === null ? "fresh" : now === v ? "same" : "diff"]++; }
    return out;
  }

  // Frees every key before writing any, else an old large value may not fit beside a new large one. Values another tab left no room for come with .code "partial" in .lost.
  function putBack(changes, store) {
    const lost = {};
    for (const c of changes) store.removeItem(c.key);
    for (const c of changes) if (c.old !== null) try { store.setItem(c.key, c.old); } catch { lost[c.key] = c.old; }
    if (Object.keys(lost).length) throw Object.assign(fail("partial"), { lost });
  }

  // Writes all or nothing → [{ key, old, now }] for undo; a full storage puts everything back and throws .code "full".
  function apply(items, overwrite, store) {
    const done = [];
    for (const [key, now] of Object.entries(items)) {
      const old = store.getItem(key);
      if (old === now || (old !== null && !overwrite)) continue;
      try { store.setItem(key, now); done.push({ key, old, now }); }
      catch (e) { putBack(done, store); throw Object.assign(fail("full"), { cause: e }); }
    }
    return done;
  }

  // Keys changed by a tool since the import keep their newer value → number of keys left alone.
  function undo(changes, store) {
    const mine = changes.filter(c => store.getItem(c.key) === c.now);
    putBack(mine, store);
    return changes.length - mine.length;
  }

  // Values that could not be put back → a backup file the user can import again.
  const rescue = (lost, origin) => build({ tools: Object.entries(lost).reduce((o, [k, v]) => { (o[groupOf(k).id] ??= {})[k] = v; return o; }, {}), origin });

  return { APP, VERSION, MAX_BYTES, BACKUP_DAYS, SNOOZE_DAYS, LS_QUOTA, isBackup, rescue, groupOf, collect, storageUsage, hasEditorData, personalGroupIds, isCompleteBackup, reminder, build, size, parse, encrypt, decrypt, compare, apply, undo };
})();
