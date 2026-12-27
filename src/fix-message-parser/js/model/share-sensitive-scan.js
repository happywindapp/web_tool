const ShareScan = (() => {
  const masked = value => !value || /^\*+$|X{2,}\d+$/.test(value);

  function scan(payload, dict = {}) {
    const { items } = FixLog.extract(payload.text);
    const dialect = payload.opts?.dialect || dict.dialect || "auto";
    const venue = dialect === "auto" ? items.some(FixVenue.isVenue) : dialect === "venue";
    const { acct, cred } = FixMask.CATEGORIES;
    const accounts = new Set([...acct.tags, ...(venue ? acct.venue : [])]);
    const custom = new Set(dict.sensitiveTags);
    const values = new Map(), passwords = new Map();
    let login = 0, account = 0, other = 0;
    for (const item of items) {
      for (const { tag, value } of FixCodec.split(item.raw, item.delim)) {
        if (masked(value)) continue;
        const secret = cred.tags.includes(tag);
        if (secret) login++;
        else if (accounts.has(tag)) account++;
        else if (custom.has(tag)) other++;
        else continue;
        values.set(value, secret || !!values.get(value));
        if (tag === "554" || tag === "925") passwords.set(value, true);
      }
    }
    return { items, tags: new Set([...accounts, ...cred.tags, ...custom]), values, passwords, login, account, other };
  }

  function maskPayload(payload, result, saving = false) {
    const sharing = saving ? { values: result.passwords, tags: new Set(["554", "925"]) } : result;
    const { text, aliases } = FixMask.apply(payload.text, result.items, null, [], [], sharing);
    const only = keep => FixMask.replacer(new Map([...aliases].filter(([value]) => value.length >= 4 || keep(value))));
    const replace = FixMask.replacer(aliases), long = only(() => false), words = only(value => /\D/.test(value));
    // A short number, or a short value the shared log still shows in that column, is the column's own, e.g. 39 = A.
    const shown = (col, v) => v && v.length < 4 && result.items.some(it => FixCodec.split(it.raw, it.delim).some(f => f.tag === col && f.value === v));
    const value = (col, v) => sharing.tags.has(col) || col === "58" ? aliases.get(v) ?? replace(v) : shown(col, v) ? v : words(v);
    const copy = { ...payload, text };
    if (payload.opts) copy.opts = { ...payload.opts, q: replace(payload.opts.q), cols: long(payload.opts.cols) };
    if (payload.filters) copy.filters = payload.filters.map(f => ({ ...f, col: long(f.col), v: value(f.col, f.v), v2: value(f.col, f.v2) }));
    if (payload.layout) copy.layout = payload.layout.map(long);
    if (payload.notes) copy.notes = Object.fromEntries(Object.entries(payload.notes).map(([k, v]) => [k, replace(v)]));
    if (typeof payload.chain === "string" && payload.chain.startsWith("f:v:")) {
      const id = payload.chain.slice(4);
      copy.chain = "f:v:" + (aliases.get(id) ?? replace(id));
    }
    return copy;
  }

  return { scan, maskPayload };
})();
