// Converts a QuickFIX XML data dictionary (<fields><field number="…" name="…" type="…"><value enum="…" description="…"/>) into FixCustom CSV rows.
// Uses DOMParser in browsers, with a regex fallback so pure Node unit tests run without a DOM.
const FixXmlDict = (() => {
  const escCsv = s => /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const isXml = text => /^\s*(?:<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*)*<fix\b/i.test(String(text || ""));

  function parseWithDom(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("Invalid XML");
    const fieldsEl = doc.querySelector("fields") || doc;
    const out = [];
    for (const el of fieldsEl.querySelectorAll("field[number]")) {
      const tag = (el.getAttribute("number") || "").trim();
      const name = (el.getAttribute("name") || "").trim();
      const type = (el.getAttribute("type") || "STRING").trim().toUpperCase();
      if (!/^\d{1,6}$/.test(tag) || !name) continue;
      const values = [...el.querySelectorAll("value[enum]")].map(v => ({
        enum: (v.getAttribute("enum") || "").trim(),
        desc: (v.getAttribute("description") || "").trim(),
      })).filter(v => v.enum !== "");
      out.push({ tag, name, type, values });
    }
    return out;
  }

  // Fallback for Node unit tests where DOMParser is not defined.
  function parseWithRegex(xmlText) {
    const block = /<fields\b[^>]*>([\s\S]*?)<\/fields>/i.exec(xmlText);
    const body = block ? block[1] : xmlText;
    const attr = (s, k) => { const m = new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)["']`, "i").exec(s); return m ? m[1].trim() : ""; };
    const out = [];
    const re = /<field\b([^>]*?)(?:\/>|>([\s\S]*?)<\/field>)/gi;
    let m;
    while ((m = re.exec(body))) {
      const tag = attr(m[1], "number"), name = attr(m[1], "name"), type = (attr(m[1], "type") || "STRING").toUpperCase();
      if (!/^\d{1,6}$/.test(tag) || !name) continue;
      const values = [], inner = m[2] || "";
      const vre = /<value\b([^>]*?)\/?>/gi;
      let vm;
      while ((vm = vre.exec(inner))) {
        const en = attr(vm[1], "enum"), desc = attr(vm[1], "description");
        if (en !== "") values.push({ enum: en, desc });
      }
      out.push({ tag, name, type, values });
    }
    return out;
  }

  // Returns { csv, fieldCount, enumCount }.
  function toCsv(xmlText) {
    const list = typeof DOMParser !== "undefined" ? parseWithDom(xmlText) : parseWithRegex(xmlText);
    const rows = ["tag,name,type,value,meaning,flags"];
    let enumCount = 0;
    for (const f of list) {
      if (!f.values.length) rows.push([f.tag, escCsv(f.name), f.type, "", "", ""].join(","));
      else {
        rows.push([f.tag, escCsv(f.name), f.type, escCsv(f.values[0].enum), escCsv(f.values[0].desc), ""].join(","));
        enumCount++;
        for (const v of f.values.slice(1)) {
          rows.push([f.tag, "", "", escCsv(v.enum), escCsv(v.desc), ""].join(","));
          enumCount++;
        }
      }
    }
    return { csv: rows.join("\n"), fieldCount: list.length, enumCount };
  }

  return { isXml, toCsv };
})();
