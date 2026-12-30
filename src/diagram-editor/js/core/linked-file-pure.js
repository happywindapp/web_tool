// Pure state and decision logic for linked local files (byte-exact round-trip, conflict checks, reload rules, .md block patching).
const LinkedFilePure = (() => {
  const enc = new TextEncoder();
  const dec = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

  const normalizeEol = s => String(s ?? "").replace(/\r\n?/g, "\n");
  const applyEol = (s, eol) => (!eol || eol === "\n") ? s : s.replace(/\n/g, eol);

  // Unchanged lines keep the line ending they have in a file that mixes CRLF and LF.
  function keepEol(oldRaw, text, eol) {
    const found = oldRaw.match(/\r\n|\r|\n/g) || [];
    if (new Set(found).size < 2) return applyEol(text, eol);
    const next = text.split("\n"), ends = next.map(() => eol);
    for (const o of SeqDiff.diff(normalizeEol(oldRaw).split("\n"), next) || []) if (o.op === "eq" && found[o.a]) ends[o.b] = found[o.a];
    return next.map((line, i) => i < next.length - 1 ? line + ends[i] : line).join("");
  }

  // Tab that owns a file name; "" when the extension says nothing (.md, .txt, .xml, .svg).
  function tabForName(name, engines, current) {
    const ext = /\.[^.\\/]+$/.exec(String(name || ""))?.[0].toLowerCase();
    if (!ext || /^\.(?:md|txt|xml|svg|png)$/.test(ext)) return "";
    const owns = e => e.accept.split(",").includes(ext);
    return engines[current] && owns(engines[current]) ? current : Object.keys(engines).find(id => owns(engines[id])) || "";
  }

  function hasUtf8Bom(bytes) {
    return bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  }

  function detectEol(text) {
    let crlf = 0, lf = 0, cr = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "\r") {
        if (text[i + 1] === "\n") { crlf++; i++; }
        else cr++;
      } else if (ch === "\n") {
        lf++;
      }
    }
    if (crlf > lf && crlf >= cr) return "\r\n";
    if (cr > lf && cr > crlf) return "\r";
    return "\n";
  }

  function decodeBytes(bytes) {
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const bom = hasUtf8Bom(view);
    const raw = dec.decode(bom ? view.subarray(3) : view);
    return { raw, bom, eol: detectEol(raw) };
  }

  function encodeText(raw, bom) {
    const body = enc.encode(raw);
    if (!bom) return body;
    const out = new Uint8Array(body.length + 3);
    out[0] = 0xef; out[1] = 0xbb; out[2] = 0xbf;
    out.set(body, 3);
    return out;
  }

  function bytesEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function detectEffectiveIndent(rawBody, fenceIndent) {
    if (!fenceIndent) return "";
    const lines = rawBody.split(/\r\n|\r|\n/);
    for (const line of lines) {
      if (line.length === 0) continue;
      if (!line.startsWith(fenceIndent)) return "";
    }
    return fenceIndent;
  }

  function stripIndent(text, indent) {
    if (!indent) return text;
    return text.split("\n").map(line => line.startsWith(indent) ? line.slice(indent.length) : line).join("\n");
  }

  function addIndent(text, indent) {
    if (!indent) return text;
    return text.split("\n").map(line => line.length > 0 ? indent + line : line).join("\n");
  }

  function blockEditorBase(block, effectiveIndent) {
    const trailingLen = block.trailingEols ? block.trailingEols.length : 0;
    const core = block.rawBody.slice(0, block.rawBody.length - trailingLen);
    return stripIndent(normalizeEol(core), effectiveIndent);
  }

  function createState({ name, handle = null, mtime = 0, size, bytes, block = null, blockIndex = 0 }) {
    const { raw, bom, eol } = decodeBytes(bytes);
    const len = size !== undefined ? size : (bytes instanceof Uint8Array ? bytes.length : bytes.byteLength);
    let blockState = null;
    let base;
    if (block) {
      const effectiveIndent = detectEffectiveIndent(block.rawBody, block.indent || "");
      base = blockEditorBase(block, effectiveIndent);
      blockState = {
        index: blockIndex,
        engine: block.engine,
        lang: block.lang,
        line: block.line,
        rawBody: block.rawBody,
        code: block.code,
        indent: block.indent || "",
        effectiveIndent,
        bodyEol: block.bodyEol || eol,
        trailingEols: block.trailingEols ?? "",
        bodyStart: block.bodyStart,
        bodyEnd: block.bodyEnd,
      };
    } else {
      base = normalizeEol(raw);
    }
    return {
      name,
      handle,
      mtime,
      size: len,
      raw,
      base,
      eol,
      bom,
      block: blockState,
      detached: false,
    };
  }

  function createDetached(meta) {
    return {
      name: meta.name,
      handle: null,
      mtime: 0,
      size: 0,
      raw: "",
      base: "",
      eol: "\n",
      bom: false,
      block: meta.isMd ? { index: 0, line: meta.line || 1, engine: meta.engine || "", rawBody: "", code: "", indent: "", effectiveIndent: "", bodyEol: "\n", trailingEols: "", bodyStart: 0, bodyEnd: 0 } : null,
      detached: true,
    };
  }

  const isDirty = (state, editorText) => !!state && !state.detached && normalizeEol(editorText) !== state.base;

  function locateBlock(diskRaw, blockRef, mdApi) {
    const blocks = mdApi.extract(diskRaw);
    const matches = [];
    for (let i = 0; i < blocks.length; i++) {
      if (blocks[i].rawBody === blockRef.rawBody) matches.push({ index: i, block: blocks[i] });
    }
    if (matches.length === 1) return { status: "ok", match: matches[0], matches };
    if (matches.length > 1) return { status: "ambiguous", matches };
    return { status: "missing", matches: [] };
  }

  function patchMdRaw(diskRaw, target, editorText, base, stateBlock, fallbackEol) {
    const norm = normalizeEol(editorText);
    if (norm === base) {
      return { nextRaw: diskRaw, nextBlockRawBody: target.rawBody, bodyStart: target.bodyStart };
    }
    const bodyEol = target.bodyEol || stateBlock.bodyEol || fallbackEol || "\n";
    const indented = addIndent(norm, stateBlock.effectiveIndent);
    const trailing = target.trailingEols != null ? target.trailingEols : stateBlock.trailingEols;
    const withEol = keepEol(target.rawBody.slice(0, target.rawBody.length - trailing.length), indented, bodyEol);
    const nextBlockRawBody = withEol + trailing;
    // A line of the diagram that looks like the closing fence would end the block early, so both fences grow.
    const clash = norm.split("\n").map(l => l.trim()).filter(l => l.length >= target.fenceLen && l === target.fence.repeat(l.length));
    const fence = target.fence.repeat(Math.max(target.fenceLen, ...clash.map(l => l.length + 1)));
    const grow = s => clash.length ? s.replace(/`{3,}|~{3,}/, fence) : s;
    const head = diskRaw.slice(0, target.openStart) + grow(diskRaw.slice(target.openStart, target.bodyStart));
    return { nextRaw: head + nextBlockRawBody + grow(diskRaw.slice(target.bodyEnd)), nextBlockRawBody, bodyStart: head.length };
  }

  function planSave(state, editorText, diskBytes, mdApi, opts = {}) {
    const disk = decodeBytes(diskBytes);
    const norm = normalizeEol(editorText);
    const force = !!opts.forceOverwrite;

    if (state.block) {
      const loc = locateBlock(disk.raw, state.block, mdApi), picked = opts.explicitIndex !== undefined;
      if (loc.status === "missing") return { action: "missing", disk };
      // A picked block counts only in the very text the user picked it from.
      const match = !picked ? loc.match : opts.pickedFrom === disk.raw ? loc.matches.find(m => m.index === opts.explicitIndex) : null;
      if (!match) return { action: "ambiguous", matches: loc.matches, disk, again: picked };
      const target = match.block, targetIndex = match.index;
      const { nextRaw, nextBlockRawBody, bodyStart } = patchMdRaw(disk.raw, target, norm, state.base, state.block, disk.eol);
      const nextBytes = encodeText(nextRaw, disk.bom);
      const nextCode = norm.replace(/\n+$/, "");
      return {
        action: "write",
        nextBytes,
        nextRaw,
        nextBom: disk.bom,
        nextEol: disk.eol,
        nextBase: norm,
        nextBlock: {
          ...state.block,
          index: targetIndex,
          line: target.line,
          rawBody: nextBlockRawBody,
          code: nextCode,
          bodyEol: target.bodyEol || state.block.bodyEol,
          trailingEols: target.trailingEols != null ? target.trailingEols : state.block.trailingEols,
          bodyStart,
          bodyEnd: bodyStart + nextBlockRawBody.length,
        },
      };
    }

    const sameDisk = disk.bom === state.bom && disk.raw === state.raw;
    if (!sameDisk && !force) {
      return { action: "conflict", disk, diskEditorText: normalizeEol(disk.raw) };
    }
    const nextRaw = norm === state.base ? state.raw : keepEol(state.raw, norm, state.eol);
    const nextBytes = encodeText(nextRaw, state.bom);
    return {
      action: "write",
      nextBytes,
      nextRaw,
      nextBom: state.bom,
      nextEol: state.eol,
      nextBase: norm,
      nextBlock: null,
    };
  }

  function applySaveResult(state, plan, confirmStat) {
    return {
      ...state,
      raw: plan.nextRaw,
      bom: plan.nextBom,
      eol: plan.nextEol,
      base: plan.nextBase,
      block: plan.nextBlock,
      mtime: confirmStat.mtime,
      size: confirmStat.size,
      detached: false,
    };
  }

  function shouldReadDisk(state, stat) {
    if (!state || state.detached || !state.handle) return false;
    return stat.mtime !== state.mtime || stat.size !== state.size;
  }

  function planReload(state, editorText, stat, diskBytes, mdApi) {
    const disk = decodeBytes(diskBytes);
    if (disk.bom === state.bom && disk.raw === state.raw) {
      return { action: "touch", mtime: stat.mtime, size: stat.size };
    }
    const dirty = isDirty(state, editorText);
    if (state.block) {
      const loc = locateBlock(disk.raw, state.block, mdApi);
      if (loc.status === "ok") {
        return {
          action: "rebase-md",
          raw: disk.raw,
          bom: disk.bom,
          eol: disk.eol,
          mtime: stat.mtime,
          size: stat.size,
          block: {
            ...state.block,
            index: loc.match.index,
            line: loc.match.block.line,
            bodyStart: loc.match.block.bodyStart,
            bodyEnd: loc.match.block.bodyEnd,
            bodyEol: loc.match.block.bodyEol,
            trailingEols: loc.match.block.trailingEols,
          },
        };
      }
      return { action: dirty ? "warn-dirty" : "warn-md", reason: loc.status, mtime: stat.mtime, size: stat.size, disk };
    }
    if (dirty) {
      return { action: "warn-dirty", reason: "changed", mtime: stat.mtime, size: stat.size, disk, diskEditorText: normalizeEol(disk.raw) };
    }
    return {
      action: "reload",
      raw: disk.raw,
      bom: disk.bom,
      eol: disk.eol,
      mtime: stat.mtime,
      size: stat.size,
      editorText: normalizeEol(disk.raw),
    };
  }

  return {
    normalizeEol,
    applyEol,
    tabForName,
    decodeBytes,
    encodeText,
    bytesEqual,
    createState,
    createDetached,
    isDirty,
    locateBlock,
    planSave,
    applySaveResult,
    shouldReadDisk,
    planReload,
  };
})();
if (typeof module !== "undefined") module.exports = { LinkedFilePure };
