// Paste box: coloured <pre> under a transparent <textarea> (messages, tags, "// file" dividers), selection mark/reveal, 📂 open + drag-drop of many files read as UTF-8 untouched.
const FinInput = (() => {
  const LIMIT = 300000;
  let ta = null, pre = null, box = null, showInv = false, lastMsgs = [], lastRaw = "", lastSel = -1;
  const esc = s => Dom.esc(s);

  const enabled = () => ta.value.length <= LIMIT;
  const sync = () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; };
  const markInv = s => showInv ? s.replace(/ /g, '<span class="hl-sp"> </span>').replace(/\t/g, '<span class="hl-tab">\t</span>').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '<span class="hl-zw">$&</span>') : s;
  const joinLines = parts => parts.join(showInv ? '<span class="hl-eol"></span>\n' : "\n");

  function plain() {
    box.classList.toggle("hl-on", enabled());
    if (!enabled()) return;
    if (showInv) pre.innerHTML = joinLines(ta.value.split("\n").map(l => markInv(esc(l)))) + "\n";
    else pre.textContent = ta.value + "\n";
    sync();
  }

  const isDivider = line => line.startsWith("// ");
  const outside = s => joinLines(s.split("\n").map(l => { const x = markInv(esc(l)); return isDivider(l) ? `<span class="hl-c">${x}</span>` : x; }));
  function insideLine(l) {
    const m = /^(:\d\d[A-Za-z]?:)(:?[A-Z0-9]{4}\/[A-Z0-9]*\/)?(.*)$/.exec(l);
    const rest = s => esc(s).split(/(\{[1-5]:)/).map((p, i) => i % 2 ? `<span class="hl-b">${p}</span>` : markInv(p)).join("");
    return m ? `<span class="hl-t">${esc(m[1])}</span>${m[2] ? `<span class="hl-q">${esc(m[2])}</span>` : ""}${rest(m[3])}` : rest(l);
  }
  const inside = s => joinLines(s.split("\n").map(insideLine));

  // Parser positions are on the original text (CRLF kept); the textarea turns CRLF and lone CR into LF, so view offset = raw offset − CRLFs before it.
  function mapper(raw) {
    const starts = [0], crlf = [];
    for (let k = raw.indexOf("\n"); k >= 0; k = raw.indexOf("\n", k + 1)) { starts.push(k + 1); if (raw[k - 1] === "\r") crlf.push(k - 1); }
    const below = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; };
    return p => { const r = (p.line - 1 < starts.length ? starts[p.line - 1] : raw.length) + p.col - 1; return Math.max(0, Math.min(ta.value.length, r - below(crlf, r))); };
  }
  let view = () => 0;
  const viewOffset = p => view(p);

  // raw: the text the parser saw (msgs positions refer to it).
  function paint(msgs, raw) {
    lastMsgs = msgs; lastRaw = raw;
    view = mapper(raw);
    box.classList.toggle("hl-on", enabled());
    if (!enabled()) { pre.textContent = ""; return; }
    const text = ta.value;
    let html = "", at = 0;
    msgs.forEach((m, i) => {
      const a = Math.max(at, view(m.pos)), b = Math.max(a, view(m.endPos));
      html += outside(text.slice(at, a)) + `<span class="hl-m" data-m="${i}">${inside(text.slice(a, b))}</span>`;
      at = b;
    });
    pre.innerHTML = html + outside(text.slice(at)) + "\n";
    sync();
  }

  function mark(i) {
    lastSel = i;
    pre.querySelectorAll(".hl-sel").forEach(e => e.classList.remove("hl-sel"));
    const hit = i >= 0 ? pre.querySelector(`.hl-m[data-m="${i}"]`) : null;
    if (hit) hit.classList.add("hl-sel");
  }

  function syncInvBtn() {
    const b = $("invBtn");
    if (!b) return;
    b.classList.toggle("on", showInv);
    b.setAttribute("aria-pressed", String(showInv));
  }

  function setInvisible(on) {
    showInv = !!on;
    FinStore.set("showInvisible", showInv);
    syncInvBtn();
    paint(lastMsgs, lastRaw);
    mark(lastSel);
  }

  // Moves the caret to the message start and scrolls there without focusing (the phone carousel stays put).
  function reveal(i, pos) {
    mark(i);
    const at = view(pos);
    ta.setSelectionRange(at, at);
    const hit = pre.querySelector(`.hl-m[data-m="${i}"]`);
    const y = hit ? hit.offsetTop : (ta.value.slice(0, at).split("\n").length - 1) * (parseFloat(getComputedStyle(ta).lineHeight) || 19);
    ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
    sync();
  }

  const caretOffset = () => ta.selectionStart;

  // One "// <name>" line before each file, ending like the file itself; remembers whether every file kept one EOL style on its own.
  let joined = null;
  function join(files) {
    const mixed = t => t.includes("\r\n") && /(^|[^\r])\n/.test(t);
    const text = files.map(f => {
      const eol = f.text.includes("\r\n") ? "\r\n" : "\n", tail = f.text === "" || f.text.endsWith("\n") ? "" : eol;
      return `// ${f.name.replace(/[{}\r\n]/g, "_")}${eol}${f.text}${tail}`;
    }).join("");
    joined = { text, eolOk: files.length > 1 && !files.some(f => mixed(f.text)) };
    return text;
  }

  // Divider lines are ours: text-hygiene issues on them, and the mixed-EOL warning of files that are each consistent, are dropped (the parser is not touched).
  const HYGIENE = new Set(["fin.stray-text", "fin.raw-unicode", "fin.nfd", "fin.zero-width", "fin.trailing-tab", "fin.mojibake", "fin.lone-cr"]);
  function dropDividers(result, text) {
    const eolOk = joined && joined.text === text && joined.eolOk;
    const lines = text.split("\n");
    const keep = x => !(HYGIENE.has(x.ruleId) && isDivider(lines[x.line - 1] || "")) && !(eolOk && x.ruleId === "fin.mixed-eol");
    result.issues = result.issues.filter(keep);
    result.messages.forEach(m => { m.issues = m.issues.filter(keep); });
    return result;
  }

  const decodeUtf8 = buf => new TextDecoder("utf-8", { ignoreBOM: true }).decode(buf);

  // TextDecoder keeps a BOM (readAsText would drop it) so the parser can report it; .zip archives are unpacked read-only in memory.
  const readOne = (f, includeCsv) => new Promise(res => {
    const r = new FileReader();
    r.onload = async () => {
      if (typeof FinZip !== "undefined" && (/\.zip$/i.test(f.name) || FinZip.isZip(r.result))) {
        try {
          const z = await FinZip.extract(r.result, { includeCsv });
          const items = z.files.map(e => ({ name: `${f.name}/${e.name}`, text: decodeUtf8(e.bytes) }));
          return res({ zip: f.name, items, errors: z.errors, truncated: z.truncated });
        } catch {
          return res({ name: f.name, text: null });
        }
      }
      res({ name: f.name, text: decodeUtf8(r.result) });
    };
    r.onerror = () => res({ name: f.name, text: null });
    r.readAsArrayBuffer(f);
  });

  // onFiles(joinedText, okNames, failedNames, csvMeta) — .csv is split only on the CCP tab so Bond/Carbon behave unchanged.
  async function readAll(list, onFiles, tab = "") {
    const includeCsv = tab === "ccp";
    const got = await Promise.all([...list].map(f => readOne(f, includeCsv)));
    const ok = [], bad = [];
    for (const g of got) {
      if (g.items) {
        ok.push(...g.items);
        if (!g.items.length && !g.errors.length) bad.push(g.zip);
        bad.push(...g.errors.map(e => `${g.zip}/${e}`));
      } else if (g.text !== null) ok.push(g);
      else bad.push(g.name);
    }
    const split = typeof FinAttach !== "undefined"
      ? FinAttach.splitEntries(ok, tab)
      : { finEntries: ok, csvItems: [], ignoredCsv: 0, oversizedCsv: [] };
    onFiles(split.finEntries.length ? join(split.finEntries) : "", split.finEntries.map(f => f.name), bad, split);
  }

  function init(deps) {
    ta = $("src"); pre = $("srcHl"); box = ta.parentElement;
    showInv = FinStore.get("showInvisible", false) === true;
    syncInvBtn();
    if ($("invBtn")) $("invBtn").onclick = () => setInvisible(!showInv);
    const getTab = () => (deps.tab ? deps.tab() : "");
    ta.addEventListener("scroll", sync);
    ta.addEventListener("input", plain);
    $("file").onchange = e => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) readAll(fs, deps.onFiles, getTab()); };
    const body = document.body;
    const files = e => e.dataTransfer && e.dataTransfer.types.includes("Files");
    body.addEventListener("dragover", e => { if (!files(e)) return; e.preventDefault(); body.classList.add("drop"); });
    body.addEventListener("dragleave", e => { if (!e.relatedTarget) body.classList.remove("drop"); });
    body.addEventListener("drop", e => { if (!files(e)) return; e.preventDefault(); body.classList.remove("drop"); if (e.dataTransfer.files.length) readAll(e.dataTransfer.files, deps.onFiles, getTab()); });
  }

  return { init, paint, mark, reveal, caretOffset, viewOffset, join, dropDividers, decodeUtf8, setInvisible, showInvisible: () => showInv };
})();
