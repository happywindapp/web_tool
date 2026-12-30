// Format tab extras: redact sensitive fields (JSON/XML/HTML), unescape JSON string payloads, and lightweight JSON Schema validation.
const FormatExtras = (() => {
  const DEFAULT_REDACT = "password,passwd,pwd,secret,token,accessToken,refreshToken,apiKey,authorization,auth,phone,mobile,email,idCard,cccd,cmnd,ssn,accountNo,accountNumber,cardNumber,cvv,pin,passphrase,privateKey,private_key,matkhau,cookie";

  const parseKeys = raw => String(raw || "").split(/[,;\n]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  const keyHits = (k, list) => { const low = String(k || "").toLowerCase(); return list.some(p => low === p || low.includes(p)); };
  // "pass" is matched whole: as a part it would also hit "passenger".
  const hitter = spec => { const list = parseKeys(spec); return k => keyHits(k, list) || (spec === DEFAULT_REDACT && /(?:^|[_-])pass$/i.test(k)); };
  const maskText = s => {
    const t = String(s ?? "");
    if (!t) return "***";
    if (/^[^\s@]+@(?:[\w-]+\.)+[A-Za-z]{2,}$/.test(t)) { const [u, d] = t.split("@"); return (u.slice(0, 2) || "*") + "***@" + d; }
    return t.length <= 8 ? "***" : t.slice(0, 2) + "***" + t.slice(-2);
  };

  function redactJson(root, keySpec = DEFAULT_REDACT) {
    const hits = hitter(keySpec);
    let count = 0;
    const maskNode = n => {
      if (n.t === "str") { count++; return { t: "str", v: maskText(n.v) }; }
      if (n.t === "num") { count++; return { t: "str", v: maskText(n.raw) }; }
      if (n.t === "lit" && n.v !== "null") { count++; return { t: "str", v: "***" }; }
      if (n.t === "arr") return { t: "arr", items: n.items.map(maskNode) };
      if (n.t === "obj") return { t: "obj", items: n.items.map(it => ({ k: it.k, v: maskNode(it.v) })) };
      return n;
    };
    const walk = n => {
      if (n.t === "obj") return { t: "obj", items: n.items.map(it => ({ k: it.k, v: hits(it.k) ? maskNode(it.v) : walk(it.v) })) };
      if (n.t === "arr") return { t: "arr", items: n.items.map(walk) };
      return n;
    };
    return { ast: walk(root), count };
  }

  function redactMarkup(root, keySpec = DEFAULT_REDACT) {
    const hits = hitter(keySpec);
    let count = 0;
    const walk = n => {
      if (n.text !== undefined || n.comment || n.cdata || n.pi || n.doctype) return { ...n };
      const attrs = (n.attrs || []).map(a => a.v !== null && hits(a.n) ? (count++, { n: a.n, v: maskText(a.v) }) : { ...a });
      const hitTag = hits(n.name);
      const children = (n.children || []).map(c => hitTag && c.text !== undefined && c.text.trim() ? (count++, { text: maskText(c.text.trim()) }) : walk(c));
      return { ...n, attrs, children };
    };
    return { root: walk(root), count };
  }

  // Unescapes either a full JSON string literal ("{\"a\":1}") or a bare backslash-escaped snippet ({\"a\":1}).
  function unescapeJson(text) {
    const t = TextUtil.stripBom(text).trim();
    if (!t) throw new Error(T("Chưa có nội dung để giải thoát."));
    if (t.startsWith('"') && t.endsWith('"')) {
      const v = JSON.parse(t);
      if (typeof v === "string") return v;
      throw new Error(T("Nội dung không phải chuỗi JSON thoát."));
    }
    if (!/\\[\\"nrtbfu/]/.test(t)) throw new Error(T("Không thấy ký tự thoát (\\\", \\n, \\\\) trong nội dung."));
    return JSON.parse('"' + t.replace(/(?<!\\)"/g, '\\"').replace(/\r?\n/g, "\\n") + '"');
  }

  const FORMAT_RE = {
    "date-time": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i,
    date: /^\d{4}-\d{2}-\d{2}$/,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    uri: /^https?:\/\/\S+$/i,
  };

  function resolveRef(root, ref) {
    if (!ref.startsWith("#/")) return null;
    return ref.slice(2).split("/").reduce((o, k) => o && o[k.replace(/~1/g, "/").replace(/~0/g, "~")], root);
  }

  function jsType(v) {
    if (v === null) return "null";
    if (Array.isArray(v)) return "array";
    if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
    return typeof v;
  }

  // Keywords that would change the verdict but are not checked here; they are listed to the user instead of passing silently.
  const UNCHECKED = ["patternProperties", "propertyNames", "prefixItems", "contains", "dependentRequired", "dependentSchemas", "dependencies", "unevaluatedProperties", "unevaluatedItems", "$dynamicRef", "$recursiveRef"];

  // Lightweight offline JSON Schema validator (allOf/anyOf/oneOf/not/if, type, required, properties, additionalProperties, items, enum, const, numeric/string/array bounds, format, local $ref).
  function validateSchema(value, schemaText, maxErrors = 200) {
    let schema;
    try { schema = JSON.parse(TextUtil.stripBom(schemaText)); }
    catch (e) { throw new Error(T("JSON Schema không hợp lệ: {msg}", { msg: e.message })); }
    if (!schema || typeof schema !== "object" || Array.isArray(schema)) throw new Error(T("JSON Schema phải là một object."));
    let errors = [];
    const unchecked = new Set();
    const add = (path, msg) => { if (errors.length < maxErrors) errors.push({ path: path || "$", msg }); };

    // Runs a sub-schema without reporting: its errors decide the combinator.
    function probe(v, s, path, depth) {
      const keep = errors;
      errors = [];
      check(v, s, path, depth);
      const own = errors;
      errors = keep;
      return own;
    }

    function combine(v, s, path, depth) {
      if (Array.isArray(s.allOf)) s.allOf.forEach(sub => check(v, sub, path, depth));
      for (const key of ["anyOf", "oneOf"]) {
        if (!Array.isArray(s[key])) continue;
        const tried = s[key].map(sub => probe(v, sub, path, depth)), hits = tried.filter(e => !e.length).length;
        if (!hits) {
          const near = tried.reduce((a, b) => b.length < a.length ? b : a, tried[0] || []);
          add(path, T("Không khớp nhánh nào của {k} (gần nhất: {msg})", { k: key, msg: near.length ? `${near[0].path}: ${near[0].msg}` : "—" }));
        } else if (key === "oneOf" && hits > 1) add(path, T("Khớp {n} nhánh của oneOf, chỉ được khớp đúng 1", { n: hits }));
      }
      if (s.not !== undefined && !probe(v, s.not, path, depth).length) add(path, T("Khớp schema trong not (không được khớp)"));
      if (s.if !== undefined) {
        const branch = probe(v, s.if, path, depth).length ? s.else : s.then;
        if (branch !== undefined) check(v, branch, path, depth);
      }
    }

    function check(v, s, path, depth) {
      if (s === false) return add(path, T("Schema false: không cho phép giá trị nào"));
      if (!s || typeof s !== "object" || depth > 40 || errors.length >= maxErrors) return;
      if (typeof s.$ref === "string") {
        const target = resolveRef(schema, s.$ref);
        if (!target) return add(path, T("Không tìm thấy $ref: {ref}", { ref: s.$ref }));
        return check(v, target, path, depth + 1);
      }
      for (const k of UNCHECKED) if (k in s) unchecked.add(k);
      if (Array.isArray(s.items)) unchecked.add("items[]");
      combine(v, s, path, depth + 1);
      if (s.type !== undefined) {
        const want = Array.isArray(s.type) ? s.type : [s.type], got = jsType(v);
        const ok = want.includes(got) || (got === "integer" && want.includes("number"));
        if (!ok) { add(path, T("Sai kiểu: cần {want}, gặp {got}", { want: want.join(" | "), got })); return; }
      }
      if ("const" in s && JSON.stringify(v) !== JSON.stringify(s.const)) add(path, T("Giá trị phải bằng {v}", { v: JSON.stringify(s.const) }));
      if (Array.isArray(s.enum) && !s.enum.some(e => JSON.stringify(e) === JSON.stringify(v))) add(path, T("Giá trị không thuộc danh sách enum"));
      if (typeof v === "number") {
        if (s.multipleOf > 0 && Math.abs(v / s.multipleOf - Math.round(v / s.multipleOf)) > 1e-9) add(path, T("Không phải bội số của {n}", { n: s.multipleOf }));
        if (typeof s.minimum === "number" && v < s.minimum) add(path, T("Nhỏ hơn minimum ({n})", { n: s.minimum }));
        if (typeof s.maximum === "number" && v > s.maximum) add(path, T("Lớn hơn maximum ({n})", { n: s.maximum }));
        if (typeof s.exclusiveMinimum === "number" && v <= s.exclusiveMinimum) add(path, T("Phải lớn hơn {n}", { n: s.exclusiveMinimum }));
        if (typeof s.exclusiveMaximum === "number" && v >= s.exclusiveMaximum) add(path, T("Phải nhỏ hơn {n}", { n: s.exclusiveMaximum }));
      }
      if (typeof v === "string") {
        if (typeof s.minLength === "number" && v.length < s.minLength) add(path, T("Độ dài ngắn hơn {n}", { n: s.minLength }));
        if (typeof s.maxLength === "number" && v.length > s.maxLength) add(path, T("Độ dài vượt quá {n}", { n: s.maxLength }));
        if (typeof s.pattern === "string") { try { if (!new RegExp(s.pattern).test(v)) add(path, T("Không khớp biểu thức /{p}/", { p: s.pattern })); } catch { unchecked.add(`pattern ${s.pattern}`); } }
        if (typeof s.format === "string" && FORMAT_RE[s.format] && !FORMAT_RE[s.format].test(v)) add(path, T("Sai định dạng {f}", { f: s.format }));
      }
      if (Array.isArray(v)) {
        if (typeof s.minItems === "number" && v.length < s.minItems) add(path, T("Ít hơn {n} phần tử", { n: s.minItems }));
        if (typeof s.maxItems === "number" && v.length > s.maxItems) add(path, T("Nhiều hơn {n} phần tử", { n: s.maxItems }));
        if (s.uniqueItems === true && new Set(v.map(x => JSON.stringify(x))).size < v.length) add(path, T("Mảng có phần tử trùng (uniqueItems)"));
        if (s.items !== undefined && !Array.isArray(s.items)) v.forEach((it, i) => check(it, s.items, `${path}[${i}]`, depth + 1));
      }
      if (v && typeof v === "object" && !Array.isArray(v)) {
        if (Array.isArray(s.required)) for (const k of s.required) if (!Object.hasOwn(v, k)) add(path, T("Thiếu khóa bắt buộc “{k}”", { k }));
        const size = Object.keys(v).length;
        if (typeof s.minProperties === "number" && size < s.minProperties) add(path, T("Ít hơn {n} khóa", { n: s.minProperties }));
        if (typeof s.maxProperties === "number" && size > s.maxProperties) add(path, T("Nhiều hơn {n} khóa", { n: s.maxProperties }));
        const props = s.properties || {};
        for (const k of Object.keys(v)) {
          const p = /^[A-Za-z_$][\w$]*$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`;
          if (Object.hasOwn(props, k)) check(v[k], props[k], p, depth + 1);
          else if (s.additionalProperties === false && !s.patternProperties) add(p, T("Không cho phép khóa “{k}”", { k }));
          else if (s.additionalProperties && typeof s.additionalProperties === "object") check(v[k], s.additionalProperties, p, depth + 1);
        }
      }
    }
    check(value, schema, "$", 0);
    return { valid: errors.length === 0, errors, unchecked: [...unchecked] };
  }

  return { DEFAULT_REDACT, maskText, redactJson, redactMarkup, unescapeJson, validateSchema };
})();
