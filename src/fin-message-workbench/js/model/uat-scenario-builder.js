// Pure UAT scenario generator (no DOM): builds a coherent multi-message flow reusing FinReply.buildReply, FinComposeForm.composeOpts, and FinCompose.compose.
const FinScenario = (() => {
  const FLOW_KEYS = { PREV: "20C::PREV", RELA: "20C::RELA", TRRF: "20C::TRRF", CORP: "20C::CORP", PCTI: "20C::PCTI", SEME: "20C::SEME", 21: "21", 20: "20" };
  const COPY_IF_MATCH = ["20C::TRRF", "98C::TRAD", "98A::SETT", "90B::DEAL", "19A::SETT", "22H::BUSE", "22H::PAYM", "36B::CONF", "35B", "20C::PROC", "70D::REGI"];

  const pad2 = n => String(n).padStart(2, "0");
  const parseOne = raw => { const r = FinBlocks.parse(raw); return r.messages.length ? r.messages[0] : null; };
  const ownRefOf = msg => {
    const f = FinReply.readFields(msg).find(x => x.key === "20" || x.key === "20C::SEME");
    return f ? f.value.trim() : "";
  };

  function startTimeOf(msg, nowMs) {
    const ms = FinFlow.timestampMs(msg);
    if (ms !== null) return ms;
    const f = FinReply.readFields(msg).find(x => /^(98A::PREP|98A::SETT|32A)$/.test(x.key));
    const v = f ? f.value.trim() : "";
    if (/^\d{8}/.test(v)) return Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), 10, 15, 0);
    if (/^\d{6}/.test(v)) return Date.UTC(2000 + +v.slice(0, 2), +v.slice(2, 4) - 1, +v.slice(4, 6), 10, 15, 0);
    return Number.isFinite(nowMs) ? nowMs : Date.UTC(2026, 0, 5, 10, 15, 0);
  }

  function stampParts(ms) {
    const d = new Date(ms);
    const y = d.getUTCFullYear(), mo = pad2(d.getUTCMonth() + 1), da = pad2(d.getUTCDate());
    const hh = pad2(d.getUTCHours()), mm = pad2(d.getUTCMinutes()), ss = pad2(d.getUTCSeconds());
    return { date: String(y).slice(2) + mo + da, time: hh + mm, ack177: `${y}${mo}${da} ${hh}:${mm}:${ss}` };
  }

  function allocateUniqueRef(dstFields, state, usedRefs) {
    const idx = dstFields.findIndex(f => f.key === "20" || f.key === "20C::SEME");
    if (idx < 0) return;
    let cur = String(state.values[idx] ?? dstFields[idx].value).trim();
    for (let k = 0; k < 500 && (!cur || usedRefs.has(cur)); k++) cur = FinCompose.nextRef(cur || "DEM0000000001");
    if (cur !== dstFields[idx].value) state.values[idx] = cur;
    else delete state.values[idx];
  }

  // Fallback mapping when catalog has no `reply.map` (e.g. 598.000, Bond 518 CANC): follow `flow.by` + copy matching trade fields.
  function buildByFlow(srcMsg, targetId, opts) {
    const target = FinCatalog.type(targetId);
    if (!target) return null;
    const srcItems = FinReply.readFields(srcMsg);
    const dstFields = FinCatalog.fields(target);
    const values = {};
    const flow = target.flow || {};
    const byParts = String(flow.by || "").split("|").filter(Boolean);
    const pairMap = { TRRF: "20C::TRRF", PREV: "20C::SEME", RELA: "20C::TRRF", 21: "20" };

    for (const part of byParts) {
      const dstKey = FLOW_KEYS[part], srcKey = pairMap[part];
      const src = srcKey && srcItems.find(it => it.key === srcKey && it.value.trim());
      const dstIdx = dstKey ? dstFields.findIndex(f => f.key === dstKey) : -1;
      if (src && dstIdx >= 0 && src.value !== dstFields[dstIdx].value) values[dstIdx] = src.value;
    }

    if (target.mt === "518") {
      for (const k of COPY_IF_MATCH) {
        const src = srcItems.find(it => it.key === k && it.value.trim());
        const dstIdx = dstFields.findIndex(f => f.key === k);
        if (src && dstIdx >= 0 && !(dstIdx in values) && src.value !== dstFields[dstIdx].value) values[dstIdx] = src.value;
      }
    }

    const state = { values, off: [], head: {}, nak: false };
    allocateUniqueRef(dstFields, state, opts.usedRefs);
    return { type: target.id, state };
  }

  function mismatchQtyValue(val) {
    const m = /^([A-Z]+)\/([\d,]+)$/.exec(String(val || "").trim());
    if (!m) return val;
    const num = Number(m[2].replace(",", "."));
    if (!Number.isFinite(num) || num <= 0) return `${m[1]}/1`;
    const next = num === 1 ? 2 : Math.max(1, Math.floor(num / 2));
    return `${m[1]}/${next === num ? num + 1 : next}`;
  }

  function applyStepOverrides(step, dstFields, state) {
    if (step.set) {
      for (const [key, val] of Object.entries(step.set)) {
        const idx = dstFields.findIndex(f => f.key === key);
        if (idx >= 0) state.values[idx] = val;
      }
    }
    if (step.tweak === "mismatch-qty") {
      const idx = dstFields.findIndex(f => f.key === "36B::ESTT" || f.key === "36B::SETT");
      if (idx >= 0) {
        const cur = state.values[idx] ?? dstFields[idx].value;
        state.values[idx] = mismatchQtyValue(cur);
      }
    }
  }

  function resolveStepType(step, startMsg, profileId) {
    if (step.type) return step.type;
    if (!Array.isArray(step.types) || !step.types.length) return null;
    const opts = FinReply.options(startMsg, profileId);
    const hit = step.types.find(id => opts.some(o => o.to === id));
    return hit || step.types[0];
  }

  function uniqueFileName(dir, name, usedNames) {
    let out = `${dir}/${name}`;
    if (!usedNames.has(out)) { usedNames.add(out); return name; }
    const m = /^(.*?)(\.[^.]+)$/.exec(name);
    const stem = m ? m[1] : name, ext = m ? m[2] : "";
    for (let k = 2; k < 1000; k++) {
      const cand = `${stem}_${k}${ext}`;
      if (!usedNames.has(`${dir}/${cand}`)) { usedNames.add(`${dir}/${cand}`); return cand; }
    }
    return name;
  }

  // Returns [{ typeId, mt, name, sampled, dir:"out"|"in", folder:"Send"|"Receive", role, text, fileName }].
  function build(opts = {}) {
    const scenario = FinScenarioData.byId(opts.scenarioId);
    if (!scenario) throw new Error("Unknown scenario: " + opts.scenarioId);
    const startType = FinCatalog.type(scenario.start);
    const profileId = startType.profile;
    const memberBic = FinComposeForm.bicOk(opts.memberBic) ? opts.memberBic : "";
    const nowMs = Number.isFinite(opts.now) ? opts.now : Date.now();
    const startText = opts.startText ? String(opts.startText) : FinCompose.compose(startType.id, { memberBic });
    const startMsg = parseOne(startText);
    if (!startMsg) throw new Error("Invalid start message text");

    const usedRefs = new Set();
    const startRef = ownRefOf(startMsg);
    if (startRef) usedRefs.add(startRef);
    const usedNames = new Set();
    const baseMs = startTimeOf(startMsg, nowMs);
    const out = [];

    const pushItem = (t, role, text, i) => {
      const folder = t.dir === "out" ? "Send" : "Receive";
      const fileName = uniqueFileName(folder, FinCompose.fileName(t.id, text, nowMs + i), usedNames);
      out.push({ typeId: t.id, mt: t.ack ? "F21" : t.mt + (t.sub ? "." + t.sub : ""), name: t.name, sampled: !!t.sampled, dir: t.dir, folder, role, text, fileName });
    };

    pushItem(startType, "start", startText, 0);
    let lastSentText = startType.dir === "out" ? startText : "";
    let tick = 0;

    for (const step of scenario.steps) {
      tick++;
      const stepMs = baseMs + tick * 60000;
      const sp = stampParts(stepMs);

      if (step.ack || step.nak) {
        const ackType = FinCatalog.type(`${profileId}.ack`);
        const isNak = !!step.nak;
        const ackTime = stampParts(baseMs + (tick - 1) * 60000 + 20000).ack177;
        const values = isNak ? { 0: ackTime, 2: step.nak } : { 0: ackTime };
        const state = { values, off: [], head: {}, nak: isNak, echo: lastSentText };
        const text = FinCompose.compose(ackType.id, FinComposeForm.composeOpts(state, memberBic));
        pushItem(ackType, step.role || (isNak ? "nak" : "ack"), text, tick);
        continue;
      }

      const targetId = resolveStepType(step, startMsg, profileId);
      const target = FinCatalog.type(targetId);
      if (!target) throw new Error("Unknown target type: " + targetId);
      const hasReply = (startType.reply || []).some(r => r.to === targetId);
      const built = hasReply
        ? FinReply.buildReply(startMsg, targetId, { profileId, memberBic, usedRefs })
        : buildByFlow(startMsg, targetId, { usedRefs });
      if (!built) throw new Error(`Cannot build step ${targetId} from ${startType.id}`);

      const dstFields = FinCatalog.fields(target);
      const state = { values: { ...built.state.values }, off: [], head: {}, nak: false };
      applyStepOverrides(step, dstFields, state);
      allocateUniqueRef(dstFields, state, usedRefs);
      if (target.dir === "in" && FinComposeForm.header(target).some(h => h.id === "date")) {
        state.head = { date: sp.date, time: sp.time };
      }

      const text = FinCompose.compose(targetId, FinComposeForm.composeOpts(state, memberBic));
      const msg = parseOne(text);
      const newRef = msg ? ownRefOf(msg) : "";
      if (newRef) usedRefs.add(newRef);
      if (target.dir === "out") lastSentText = text;
      pushItem(target, step.role || (target.dir === "out" ? "confirm" : "step"), text, tick);
    }

    return out;
  }

  // Convert scenario items into Zip entries split into Send/ and Receive/.
  function zipEntries(items, date) {
    const enc = new TextEncoder();
    const d = date || new Date();
    return items.map(it => ({ name: `${it.folder}/${it.fileName}`, data: enc.encode(it.text), date: d }));
  }

  return { build, zipEntries, forStart: FinScenarioData.forStart, forProfile: FinScenarioData.forProfile, startsForProfile: FinScenarioData.startsForProfile, byId: FinScenarioData.byId };
})();
