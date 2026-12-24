// Phase 24 demo content (labels in demo-samples-phase-24.js); all fake. The notes have fixed IDs, so opening a demo again reuses them.
Object.assign(PowerDemos, (() => {
  const intro = text => ({ v: 1, views: [[{ n: "about-this-sample.md", l: "Markdown", t: text }], []] });
  // Last one first: a link written before its two same-named targets would belong to the first of them; refs: { name: id } as kept after a rename / choice.
  function add(list) { for (const [id, name, text, refs] of [...list].reverse()) if (!Docs.get(id)) Docs.create({ id, kind: "note", name, lang: "Markdown", text, refs }); NoteLinks.open(Docs.get(list[0][0])); SidePanels.show("notes"); }
  const KB = [
    ["demo-kb-home", "Trading desk", "---\naliases: [Desk, Home]\ntags: [desk]\n---\n# Trading desk\n\nStart with [[Order flow]] and the [[Settlement|settlement checklist]].\nOpen questions live in [[Glossary#Tick size]].\n\n- [ ] Review limits with the risk team #todo\n- [x] Share the calendar\n- [ ] Rehearse the opening auction\n"],
    ["demo-kb-flow", "Order flow", "# Order flow\n\n1. Order entry\n2. Matching\n3. [[Settlement]]\n\nBack to [[Desk]]. #desk #flow/equity\n"],
    ["demo-kb-settle", "Settlement", "# Settlement\n\nT+2 for equities. See [[Order flow]] and [[Glossary]]. #flow/post-trade\n\n- [ ] Confirm custody accounts\n"],
    ["demo-kb-gloss", "Glossary", "# Glossary\n\n## Tick size\n\nSmallest price step. #reference\n\n## T+2\n\nTwo working days after the trade.\n"],
    ["demo-kb-viet", "S\u1ed5 tay ti\u1ebfng Vi\u1ec7t", "# S\u1ed5 tay\n\nT\u00ecm th\u1eed: \u201cthanh toan\u201d s\u1ebd ra d\u00f2ng n\u00e0y v\u1ec1 thanh to\u00e1n b\u00f9 tr\u1eeb. Xem [[Settlement]]. #reference\n"],
  ];
  const BAD = [
    ["demo-kb-bad", "Broken links", "# Broken links\n\n- Two notes share this name: [[Meeting]]\n- Nobody wrote this one yet: [[Pricing model]]\n- This one was deleted: [[Old plan]]\n- Not links: `[[Meeting]]`, \\[[Meeting]], https://example.com/#anchor\n- Not tags: C# and #123\n", { "old plan": "demo-kb-removed" }],
    ["demo-kb-meet1", "Meeting", "# Meeting (Monday)\n\n- [ ] Send the minutes\n"],
    ["demo-kb-meet2", "Meeting", "# Meeting (Friday)\n\nBack to [[Broken links]].\n"],
  ];
  return {
    "knowledge-base": { payload: () => intro("# Knowledge base sample\n\nFive notes were added to **Notes** in the Explorer (delete them there when done).\n\n- Type `[[` in a note to pick another note\n- The notebook icon on the left shows backlinks, tags and open checklist items\n- Run the link graph from the panel or the Command Palette\n"), after: () => add(KB) },
    "knowledge-base-broken": { payload: () => intro("# Broken links sample\n\nThree notes were added: two share a name, one link has no target and one target was deleted.\n"), after: () => add(BAD) },
  };
})());
