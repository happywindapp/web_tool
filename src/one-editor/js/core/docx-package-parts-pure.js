// The parts of a Word file around its text, pure: styles, numbering, settings, footer, relationships, content types, properties. Element order follows the schema: Word calls a file corrupt otherwise.
const DocxParts = (() => {
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', OOX = "http://schemas.openxmlformats.org/", W = OOX + "wordprocessingml/2006/main", R = OOX + "officeDocument/2006/relationships";
  const NS = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${OOX}drawingml/2006/wordprocessingDrawing" xmlns:a="${OOX}drawingml/2006/main" xmlns:pic="${OOX}drawingml/2006/picture"`;
  // Twips (1/1440 inch).
  const PAPER = { A4: [11906, 16838], Letter: [12240, 15840] }, MARGIN = 1134;
  const esc = s => String(s).replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, c => String.fromCharCode(0x2400 + c.charCodeAt(0))).replace(/[\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const area = paper => { const [w, h] = PAPER[paper] || PAPER.A4; return { w: w - 2 * MARGIN, h: h - 2 * MARGIN }; };

  // o: { font, size (pt), lang }
  function styles(o) {
    const f = esc(o.font), half = Math.round(o.size * 2), scale = [1.6, 1.35, 1.2, 1.1, 1, 1];
    const p = (id, name, ppr, rpr, x = "") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${x || '<w:basedOn w:val="Normal"/>'}${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}</w:style>`;
    const c = (id, name, rpr) => `<w:style w:type="character" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr>${rpr}</w:rPr></w:style>`;
    const sz = n => `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`, mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas" w:cs="Consolas"/>', small = Math.max(14, half - 4);
    const box = s => ["top", "left", "bottom", "right"].map(e => `<w:${e} w:val="single" w:sz="4" w:space="${s}" w:color="CBD5E1"/>`).join("");
    return HEAD + `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>${sz(half)}<w:lang w:val="${o.lang}" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
      + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
      + scale.map((k, i) => p("Heading" + (i + 1), "heading " + (i + 1), `<w:keepNext/><w:keepLines/><w:spacing w:before="${i < 2 ? 320 : 240}" w:after="120" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${i}"/>`, "<w:b/><w:bCs/>" + (i === 5 ? "<w:i/><w:iCs/>" : "") + '<w:color w:val="164E63"/>' + sz(Math.round(half * k)), '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>')).join("")
      + p("TOCHeading", "TOC Heading", '<w:keepNext/><w:spacing w:before="240" w:after="120"/>', '<w:b/><w:bCs/><w:color w:val="164E63"/>' + sz(Math.round(half * 1.35)))
      + [0, 1, 2].map(i => p("TOC" + (i + 1), "toc " + (i + 1), `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${area(o.paper).w}"/></w:tabs><w:spacing w:after="60"/><w:ind w:left="${i * 280}"/>`, "")).join("")
      + p("Quote", "Quote", `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="0E7490"/></w:pBdr>`, '<w:color w:val="475569"/>')
      + p("CodeBlock", "Code Block", `<w:pBdr>${box(4)}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/><w:spacing w:after="0" w:line="252" w:lineRule="auto"/>`, mono + "<w:noProof/>" + sz(small))
      + p("FootnoteText", "footnote text", '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>', sz(small)) + p("Footer", "footer", '<w:spacing w:after="0"/><w:jc w:val="center"/>', '<w:color w:val="475569"/>' + sz(small))
      + p("TableText", "Table Text", '<w:spacing w:before="40" w:after="40" w:line="252" w:lineRule="auto"/>', "") + p("Gap", "Gap", '<w:spacing w:after="0" w:line="160" w:lineRule="exact"/>', sz(8))
      + c("Hyperlink", "Hyperlink", '<w:color w:val="0563C1"/><w:u w:val="single"/>') + c("CodeText", "Code Text", mono + "<w:noProof/>" + sz(small) + '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>') + c("FootnoteReference", "footnote reference", '<w:vertAlign w:val="superscript"/>')
      + `<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(e => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>`).join("")}</w:tblBorders></w:tblPr></w:style></w:styles>`;
  }

  // abstractNum 0 = bullets, 1 = numbers; one w:num per ordered list so each starts at its own number.
  function numbering(starts) {
    const ind = i => `<w:pPr><w:ind w:left="${(i + 1) * 360}" w:hanging="360"/></w:pPr>`, nine = f => Array.from({ length: 9 }, (_, i) => f(i)).join("");
    return HEAD + `<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${nine(i => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${"•◦▪"[i % 3]}"/><w:lvlJc w:val="left"/>${ind(i)}</w:lvl>`)}</w:abstractNum>`
      + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${nine(i => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${["decimal", "lowerLetter", "lowerRoman"][i % 3]}"/><w:lvlText w:val="%${i + 1}."/><w:lvlJc w:val="left"/>${ind(i)}</w:lvl>`)}</w:abstractNum>`
      + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' + starts.map((s, k) => `<w:num w:numId="${k + 2}"><w:abstractNumId w:val="1"/>${nine(i => `<w:lvlOverride w:ilvl="${i}"><w:startOverride w:val="${i === s.level ? s.start : 1}"/></w:lvlOverride>`)}</w:num>`).join("") + "</w:numbering>";
  }

  // updateFields: Word offers to fill in the table of contents when it opens the file.
  const settings = o => HEAD + `<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="720"/>${o.toc ? '<w:updateFields w:val="true"/>' : ""}<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const field = (code, shown) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${shown}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = () => HEAD + `<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${field("PAGE", "<w:r><w:t>1</w:t></w:r>")}<w:r><w:t xml:space="preserve"> / </w:t></w:r>${field("NUMPAGES", "<w:r><w:t>1</w:t></w:r>")}</w:p></w:ftr>`;
  const footnotes = list => HEAD + `<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${list.join("")}</w:footnotes>`;
  const section = (o, footerId) => { const [w, h] = PAPER[o.paper] || PAPER.A4; return `<w:sectPr>${footerId ? `<w:footerReference w:type="default" r:id="${footerId}"/>` : ""}<w:pgSz w:w="${w}" w:h="${h}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`; };

  // Relationships of one part: add(type, target, external) → rId.
  function rels() {
    const list = [];
    return {
      add(type, target, external) { const old = external && list.findIndex(x => x.type === type && x.target === target) + 1; if (old) return "rId" + old; list.push({ type, target, external }); return "rId" + list.length; },
      get size() { return list.length; },
      xml: () => HEAD + `<Relationships xmlns="${OOX}package/2006/relationships">${list.map((x, i) => `<Relationship Id="rId${i + 1}" Type="${/^http/.test(x.type) ? x.type : R + "/" + x.type}" Target="${esc(x.target)}"${x.external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`,
    };
  }

  const contentTypes = names => {
    const T = "application/vnd.openxmlformats-officedocument.wordprocessingml.", kinds = { "word/document.xml": T + "document.main+xml", "word/styles.xml": T + "styles+xml", "word/numbering.xml": T + "numbering+xml", "word/settings.xml": T + "settings+xml", "word/footnotes.xml": T + "footnotes+xml", "word/footer1.xml": T + "footer+xml", "docProps/core.xml": "application/vnd.openxmlformats-package.core-properties+xml" };
    return HEAD + `<Types xmlns="${OOX}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${names.filter(n => kinds[n]).map(n => `<Override PartName="/${n}" ContentType="${kinds[n]}"/>`).join("")}</Types>`;
  };
  const core = (title, date) => HEAD + `<cp:coreProperties xmlns:cp="${OOX}package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified></cp:coreProperties>`;

  return { HEAD, NS, OOX, esc, area, styles, numbering, settings, field, footer, footnotes, section, rels, contentTypes, core };
})();
