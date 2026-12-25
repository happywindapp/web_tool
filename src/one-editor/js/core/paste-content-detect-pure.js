// Pure (node test): what a pasted text is — JWT, cURL, cron, long URL, Base64 (UTF-8 / gzip), PEM, FIX, SWIFT MT, epoch, minified JSON / XML, OpenAPI — on its first 64 KB.
const PasteDetect = (() => {
  const HEAD = 65536;
  const atobSafe = s => { try { return atob(s); } catch { return null; } };
  const printable = s => { let bad = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 9 || (c > 13 && c < 32) || c === 127) bad++; } return bad <= s.length * 0.02; };
  // A cut sample may end inside a multi-byte character, so it is decoded leniently.
  function utf8(bin, cut) { try { return new TextDecoder("utf-8", { fatal: !cut }).decode(Uint8Array.from(bin, c => c.charCodeAt(0))); } catch { return null; } }
  // 2001–2040 only, no leading 0: a 10-digit phone / account number is not a date.
  const epochIso = n => { const ms = n.length === 13 ? +n : +n * 1000; return n[0] !== "0" && ms >= 978307200000 && ms < 2240611200000 ? new Date(ms).toISOString() : null; };
  const NAME = "(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|MON|TUE|WED|THU|FRI|SAT|SUN)", TOKEN = `(?:[\\d*?/,LW#-]+|${NAME}(?:[-,]${NAME})*)`;
  const CRON = new RegExp(`^${TOKEN}(?:\\s+${TOKEN}){4,6}$`, "i");

  // Execution plan in the first 4 KB of a text: "mssql", "pg" or "".
  const PLAN = [/<(?:\w+:)?ShowPlanXML\b/, /^[\s"|]*(?:QUERY PLAN[\s\S]{0,300}?)?[[{][\s\S]{0,3900}?"Plan"\s*:\s*\{/, /\((?:cost=\d[\d.]*\.\.\d[\d.]* rows=\d+|actual (?:time=\d[\d.]*\.\.\d[\d.]* )?rows=\d[\d.]* loops=\d)/];
  // Anywhere in a text, any EXPLAIN format: used before sharing, where a miss would leak data.
  const hasPlan = text => /<(?:\w+:)?ShowPlanXML\b|"Node Type"\s*:|^[\s-]*Node Type:\s|<Node-Type>|\(cost=\d[\d.]*\.\.\d[\d.]* rows=|\(actual (?:time=\S+ )?rows=\S+ loops=/m.test(text);
  const planOf = head => PLAN[0].test(head) ? "mssql" : (PLAN[1].test(head) && /"Node Type"/.test(head)) || PLAN[2].test(head) ? "pg" : "";

  // → { kind, label, lang?, op?, steps?, info? } or null; label is the Vietnamese name shown in "Phát hiện {label}".
  function detect(text) {
    if (typeof text !== "string") return null;
    const t = text.slice(0, HEAD).trim(), one = !/\n/.test(t);
    if (t.length < 6) return null;
    if (one && /^eyJ[\w-]{4,}\.eyJ[\w-]*\.[\w-]*$/.test(t)) return { kind: "jwt", label: "JWT", op: "jwt" };
    if (/^-----BEGIN [A-Z0-9 ]+-----/.test(t)) return { kind: "pem", label: /PRIVATE KEY/.test(t.slice(0, 80)) ? "khoá riêng PEM" : "PEM (chứng chỉ / khoá)", op: "x509" };
    if (/^curl(?:\.exe)?\s/i.test(t)) return { kind: "curl", label: "lệnh cURL", lang: "Shell", op: "curl-convert" };
    if (/^(?:[^\n]*?[\x01|^])?8=FIX[\w.]*[\x01|^][\s\S]*?35=/.test(t.slice(0, 2000))) return { kind: "fix", label: "message FIX", lang: "FIX", op: "fix-detail" };
    if (/^\{1:F0\d/.test(t)) return { kind: "swift", label: "SWIFT MT (ISO 15022)", lang: "SWIFT MT", op: "swift-detail" };
    if (!one && /\bLOG:[^\n]{0,120}\bexecute [^\n:]{1,80}: /.test(t) && /\bDETAIL:\s{1,4}parameters: \$1/i.test(t) || /\bsp_executesql\]?\s{1,20}(?:@\w{1,40}\s{0,4}=\s{0,4})?N?'/i.test(t) || /\[Parameters=\[[@:$]?\w/.test(t) || /==>\s{1,4}Preparing: /.test(t) || / -- PARAMETERS: \[/.test(t)) return { kind: "sqllog", label: "log SQL kèm tham số", op: "sql-inline-params" };
    if (/^(?:openapi:\s*["']?3\.|swagger:\s*["']?2\.)/m.test(t.slice(0, 4000)) || /^\{\s*"(?:openapi|swagger)"\s*:\s*"[23]\./.test(t)) return { kind: "openapi", label: "OpenAPI / Swagger", lang: t[0] === "{" ? "JSON" : "YAML", op: "openapi-doc" };
    if (!one && planOf(t.slice(0, 4096))) return { kind: "sqlplan", label: "execution plan", op: "sql-plan" };
    if (/^\{\s*"log"\s*:\s*\{/.test(t) && /"entries"\s*:\s*\[/.test(t)) return { kind: "har", label: "HAR (log mạng DevTools)", lang: "JSON", op: "har" };
    if (one && /^https?:\/\/\S+\?\S+=/.test(t) && t.length >= 60) return { kind: "url", label: "URL có query", op: "url-parts" };
    if (one && (/^@(?:yearly|annually|monthly|weekly|daily|hourly)$/.test(t) || (CRON.test(t) && /[*?/]/.test(t)))) return { kind: "cron", label: "biểu thức cron", op: "cron" };
    if (one && /^\d{10}(?:\d{3})?$/.test(t)) { const iso = epochIso(t); if (iso) return { kind: "epoch", label: "epoch", info: iso }; }
    if (one && t.length >= 120 && /^[[{]/.test(t)) { try { JSON.parse(t); return { kind: "json", label: "JSON 1 dòng", lang: "JSON", op: "json-pretty" }; } catch { /* not JSON */ } }
    if (t.length >= 120 && /^<[?!\w]/.test(t) && t.split("\n").length <= 2 && /<\/[\w:.-]+>\s*$/.test(t)) return { kind: "xml", label: /^<!doctype html|^<html/i.test(t) ? "HTML 1 dòng" : "XML 1 dòng", lang: /^<!doctype html|^<html/i.test(t) ? "HTML" : "XML", op: "format" };
    if (!one && /^[{[]/.test(t)) { const [a, b] = t.split("\n", 2).map(s => s.trim()); try { if (/^[{[]/.test(b) && JSON.parse(a) && JSON.parse(b)) return { kind: "jsonl", label: "JSONL / NDJSON", op: "jsonl" }; } catch { /* not JSONL */ } }
    if (!one) { const ls = t.split("\n", 40).map(s => s.trim()).filter(s => s && s[0] !== "#"); if (ls.length >= 2 && ls.every(s => /^(?:export\s+)?[A-Z][A-Z0-9_]*=/.test(s))) return { kind: "env", label: "biến môi trường .env", lang: "Properties files", op: "env-compare" }; }
    const b = t.replace(/\s+/g, "");
    if (b.length >= 16 && b.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(b) && /[A-Z]/.test(b) && /[a-z0-9+/]/.test(b)) {
      const bin = atobSafe(b.slice(0, 8192));
      if (bin && bin.charCodeAt(0) === 0x1f && bin.charCodeAt(1) === 0x8b) return { kind: "base64", label: "Base64 (gzip)", op: "recipe", steps: [{ op: "b64dec" }, { op: "gunzip" }] };
      const s = bin && utf8(bin, b.length > 8192);
      if (s && printable(s)) return { kind: "base64", label: "Base64 (UTF-8)", op: "recipe", steps: [{ op: "b64dec" }] };
    }
    return null;
  }

  return { detect, planOf, hasPlan, HEAD };
})();
