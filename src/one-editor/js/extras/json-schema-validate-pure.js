// Pure (node test): JSON Schema check with @cfworker/json-schema (interprets, no code generation): draft from $schema, errors reduced to the real causes, JSON pointer → offset in the tolerant JSON AST (JsonTool) → line:col.
const SchemaCheck = (() => {
  const DRAFTS = ["4", "7", "2019-09", "2020-12"];
  // Wrapper keywords whose error only says "a sub-schema failed": dropped when a deeper error explains it.
  const WRAP = new Set(["$ref", "$recursiveRef", "$dynamicRef", "properties", "patternProperties", "additionalProperties", "items", "prefixItems", "additionalItems", "unevaluatedProperties", "unevaluatedItems", "allOf", "then", "else", "dependentSchemas", "propertyNames", "contains"]);

  function draftOf(schema) {
    const s = schema && typeof schema === "object" && typeof schema.$schema === "string" ? schema.$schema : "";
    if (/draft-0[34]\b/.test(s)) return "4";
    if (/draft-0[67]\b/.test(s)) return "7";
    if (/2019-09/.test(s)) return "2019-09";
    return "2020-12";
  }

  // "#/a/0/b~1c" (URI-encoded) → ["a", "0", "b/c"].
  function tokens(ptr) {
    const p = String(ptr || "").replace(/^#/, "");
    if (!p) return [];
    return p.slice(1).split("/").map(t => { let s = t; try { s = decodeURIComponent(t); } catch { /* keep raw */ } return s.replace(/~1/g, "/").replace(/~0/g, "~"); });
  }
  const pointerText = ptr => { const t = tokens(ptr); return t.length ? "/" + t.map(x => x.replace(/~/g, "~0").replace(/\//g, "~1")).join("/") : "/"; };

  function reduce(errors) {
    const parentOf = loc => loc.slice(0, loc.lastIndexOf("/"));
    // "false" under additionalProperties: false = a property that is not allowed (the message names it).
    let list = errors.map(e => {
      const a = e.keyword === "false" && errors.find(f => (f.keyword === "additionalProperties" || f.keyword === "unevaluatedProperties") && f.instanceLocation === parentOf(e.instanceLocation));
      return a ? { ...e, keyword: "notAllowed", keywordLocation: a.keywordLocation, error: "Property \"" + tokens(e.instanceLocation).pop() + "\" is not allowed." } : e;
    });
    list = list.filter(e => !WRAP.has(e.keyword) || !list.some(f => f !== e && !WRAP.has(f.keyword) && f.keyword !== "false" && (f.instanceLocation === e.instanceLocation || f.instanceLocation.startsWith(e.instanceLocation + "/"))));
    const seen = new Set();
    return list.filter(e => { const k = e.instanceLocation + " " + e.keywordLocation + " " + e.error; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  // lib = OEWorkerLibs.cfworkerJsonSchema(); others = schemas of other tabs with $id ($ref by URL to them). → { draft, errors: [{ ptr, keyword, msg, schemaPath }], valid }.
  function validate(lib, schema, instance, draft = "", others = []) {
    const d = DRAFTS.includes(draft) ? draft : draftOf(schema);
    const v = new lib.Validator(schema, d, false);
    for (const o of others) if (o && typeof o === "object" && typeof o.$id === "string") { try { v.addSchema(o); } catch { /* bad $id: skip that tab */ } }
    const r = v.validate(instance);
    const errors = reduce(r.errors || []).map(e => ({ ptr: pointerText(e.instanceLocation), keyword: e.keyword, msg: e.error, schemaPath: e.keywordLocation }));
    return { draft: d, valid: !!r.valid, errors };
  }

  // Tolerant AST (JsonTool.parse(text).ast: { t, items, at }) + pointer → offset of that node (deepest existing node when a step is missing).
  function offsetOf(ast, ptr) {
    let n = ast;
    for (const k of tokens(ptr)) {
      if (!n) break;
      const next = n.t === "obj" ? [...n.items].reverse().find(it => String(it.k) === k)?.v : n.t === "arr" && /^\d+$/.test(k) ? n.items[+k] : null;
      if (!next) break;
      n = next;
    }
    return n && typeof n.at === "number" ? n.at : 0;
  }

  function lineCol(text, at) {
    let line = 1, last = -1;
    for (let i = text.indexOf("\n"); i >= 0 && i < at; i = text.indexOf("\n", i + 1)) { line++; last = i; }
    return { line, col: at - last };
  }

  // errors + JSON text → each with line / col (AST offsets skip a BOM).
  function place(errors, text, ast) {
    const bom = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    return errors.map(e => { if (!ast) return { ...e, line: 0, col: 0, at: -1 }; const at = offsetOf(ast, e.ptr) + bom; return { ...e, ...lineCol(text, at), at }; });
  }

  // A tab holds a schema when it is an object with $schema, or with type / properties / $defs at the top and no data-looking content.
  const looksSchema = o => !!o && typeof o === "object" && !Array.isArray(o) && (typeof o.$schema === "string" || (("properties" in o || "$defs" in o || "definitions" in o) && ("type" in o || "$id" in o || "required" in o)));

  return { DRAFTS, draftOf, tokens, pointerText, reduce, validate, offsetOf, lineCol, place, looksSchema };
})();
