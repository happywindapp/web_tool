// Điều phối dùng chung cho 11 trang Study Flowchart: StudyMap.start("<MA_DE>").
const StudyMap = (() => {
  const { $, el, norm, renderInspector, applyZoom } = FlowchartSvg;

  function buildQuizUrl(examFile, topicLinks, topicId) {
    const spec = topicLinks && topicLinks[topicId];
    if (!spec) return examFile + "#browse";
    if (spec.topic) return examFile + "#browse&topic=" + encodeURIComponent(spec.topic);
    if (spec.q) return examFile + "#browse&q=" + encodeURIComponent(spec.q);
    return examFile + "#browse";
  }

  function buildSearchIndexData(ctx) {
    const { MINDMAP, CONCEPT, FLOWCHARTS, TREES, VENNS, FISHBONES, CHEATSHEETS, CORNELL, MODELS, matrixView, numbersView, state, switchView } = ctx;
    const idx = [];
    const push = (view, viewName, title, snippet, hay, action) =>
      idx.push({ view, viewName, title, snippet, hay: norm(title + " " + snippet + " " + hay), action });

    MINDMAP.branches.forEach(b => {
      push("mindmap", "Mind Map", b.label, b.desc, (b.points || []).join(" ") + " " + (b.trap || ""), () => { state.mmExpanded.add(b.id); state.mmSelected = b.id; switchView("mindmap"); });
      (b.children || []).forEach(c => {
        push("mindmap", "Mind Map", `${b.label} › ${c.label}`, c.desc, (c.points || []).join(" ") + " " + (c.trap || ""), () => { state.mmExpanded.add(b.id); state.mmSelected = c.id; switchView("mindmap"); });
      });
    });
    CONCEPT.nodes.forEach(n => push("concept", "Concept Map", n.title, n.desc, (n.sub || "") + " " + (n.points || []).join(" "), () => { state.cmSelected = n.id; switchView("concept"); }));
    FLOWCHARTS.forEach(f => f.nodes.forEach(n => push("flowchart", "Flowchart", `${f.label}: ${n.text.replace(/\n/g, " ")}`, n.desc, (n.points || []).join(" ") + " " + (n.trap || ""), () => { state.fcId = f.id; state.fcSelected = n.id; switchView("flowchart"); })));
    TREES.forEach(t => t.branches.forEach(br => br.items.forEach(it => push("tree", "Tree Diagram", it.name, it.note, t.label + " " + br.title, () => { state.trId = t.id; switchView("tree"); }))));
    VENNS.forEach(v => push("venn", "Venn Diagram", v.label, "So sánh điểm giống & khác cốt lõi", JSON.stringify(v), () => { state.vnId = v.id; state.vnZone = "all"; switchView("venn"); }));
    FISHBONES.forEach(f => f.ribs.forEach(r => push("fishbone", "Fishbone", `${f.label} › ${r.title}`, r.causes.join(" · "), (r.desc || "") + " " + (r.points || []).join(" "), () => { state.fbId = f.id; state.fbSelected = r.id; switchView("fishbone"); })));
    CHEATSHEETS.forEach(c => {
      const raw = c.type === "table"
        ? (c.rows || []).map(r => r.map(x => (x && typeof x === "object" ? x.tag : x)).join(" ")).join(" ")
        : (c.items || []).map(it => [it.title, it.badge, it.formula, it.example, ...(it.bullets || [])].join(" ")).join(" ");
      push("cheatsheet", "Cheat Sheet", c.label, "Bảng tra nhanh phòng thi", raw, () => { state.csId = c.id; switchView("cheatsheet"); });
    });
    if (matrixView?.hasData) matrixView.searchEntries((mId, r, c) => { switchView("matrix"); matrixView.select(mId, r, c); }).forEach(it => push(it.view, it.viewName, it.title, it.snippet, it.hay, it.action));
    if (numbersView?.hasData) numbersView.searchEntries(i => { switchView("numbers"); numbersView.focus(i); }).forEach(it => push(it.view, it.viewName, it.title, it.snippet, it.hay, it.action));
    CORNELL.forEach(c => push("cornell", "Cornell Notes", c.topic, c.summary, c.cues.join(" ") + " " + c.notes.join(" "), () => { switchView("cornell"); $("cn-filter").value = c.id; ctx.renderCornell(); }));
    MODELS.forEach(m => {
      if (m.type === "timeline") m.items.forEach(it => push("models", "Trục & Mô hình", `${it.time}: ${it.title}`, it.desc, (it.points || []).join(" ") + " " + (it.trap || ""), () => { state.mdId = m.id; state.mdSel = it.id; switchView("models"); }));
      else if (m.type === "swimlane") m.steps.forEach(s => push("models", "Trục & Mô hình", `${m.label}: ${s.title}`, s.desc, (s.points || []).join(" ") + " " + (s.trap || ""), () => { state.mdId = m.id; state.mdSel = s.id; switchView("models"); }));
      else if (m.type === "payoff") m.strategies.forEach(s => push("models", "Trục & Mô hình", `Payoff: ${s.name}`, s.desc, s.params + " " + s.formula + " " + (s.trap || ""), () => { state.mdId = m.id; state.mdSel = s.id; switchView("models"); }));
      else if (m.type === "formula") m.nodes.forEach(n => push("models", "Trục & Mô hình", `Công thức: ${n.title}`, n.desc, n.formula + " " + (n.points || []).join(" ") + " " + (n.trap || ""), () => { state.mdId = m.id; state.mdSel = n.id; switchView("models"); }));
    });
    return idx;
  }

  function start(code) {
    const slug = code.toLowerCase(), MKEY = `study.${slug}.flowchart.mastered`, TKEY = `study.${slug}.flowchart.theme`;
    const EXAM_FILE = `${code}.html`;
    const { diagram: DATA, models: MODELS, topicLinks: TOPIC_LINKS, recognize: RECOGNIZE } = STUDY_DATA[code];
    const { mindmap: MINDMAP, concept: CONCEPT, flowcharts: FLOWCHARTS, trees: TREES, venns: VENNS, fishbones: FISHBONES, cheatsheets: CHEATSHEETS, cornell: CORNELL } = DATA;
    const MATRICES = DATA.matrices || [], NUMBERS = DATA.numbers || [];

    const state = {
      view: "mindmap", mmExpanded: new Set(MINDMAP.branches.map(b => b.id)), mmSelected: "root",
      cmSelected: null, fcId: FLOWCHARTS[0].id, fcSelected: FLOWCHARTS[0].nodes[0].id,
      trId: TREES[0].id, vnId: VENNS[0].id, vnZone: "all",
      fbId: FISHBONES[0].id, fbSelected: FISHBONES[0].ribs[0].id, csId: CHEATSHEETS[0].id,
      mdId: MODELS[0].id, mdSel: null, mdShock: null,
      zoom: { mm: 1, cm: 1, fc: 1, md: 1, tr: 1, fb: 1 }, mastered: new Set()
    };

    const updateMasteryPill = () => { $("mastery-pill").textContent = `Thuộc ${state.mastered.size}/${CORNELL.length}`; };
    const loadMastered = () => { try { const a = JSON.parse(localStorage.getItem(MKEY)); if (Array.isArray(a)) state.mastered = new Set(a); } catch { /* ignore */ } updateMasteryPill(); };
    const saveMastered = () => { try { localStorage.setItem(MKEY, JSON.stringify([...state.mastered])); } catch { /* ignore */ } updateMasteryPill(); };

    const makeTopicActions = topicId => {
      const a = el("a", "practice-link", "Luyện câu chủ đề này →");
      a.href = buildQuizUrl(EXAM_FILE, TOPIC_LINKS, topicId);
      a.title = "Mở Ngân hàng đề " + EXAM_FILE + " đã lọc sẵn đúng chủ đề này";
      return [a];
    };

    const ctx = {
      code, slug, EXAM_FILE, DATA, MODELS, TOPIC_LINKS, RECOGNIZE,
      MINDMAP, CONCEPT, FLOWCHARTS, TREES, VENNS, FISHBONES, CHEATSHEETS, CORNELL,
      state, saveMastered, makeTopicActions, matrixView: null, numbersView: null,
      renderModels: () => FlowchartModelsTimeSwim.renderModels(ctx),
      renderCornell: () => FlowchartRecognizeCornell.renderCornell(ctx),
      switchView: null
    };

    let searchIndex = null;
    const getSearchIndex = () => (searchIndex ||= buildSearchIndexData(ctx));

    function switchView(v) {
      state.view = v;
      document.querySelectorAll(".view").forEach(sec => { sec.hidden = sec.id !== "v-" + v; });
      document.querySelectorAll("#view-tabs button").forEach(b => {
        const on = b.dataset.v === v;
        b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on));
        if (on) b.scrollIntoView({ inline: "nearest", block: "nearest" });
      });
      if (v === "mindmap") FlowchartMindConcept.renderMindMap(ctx);
      else if (v === "concept") FlowchartMindConcept.renderConceptMap(ctx);
      else if (v === "flowchart") { FlowchartFlowTree.renderFlowchartTabs(ctx); FlowchartFlowTree.renderFlowchart(ctx); }
      else if (v === "models") { FlowchartModelsTimeSwim.renderModelsTabs(ctx); FlowchartModelsTimeSwim.renderModels(ctx); FlowchartModelsTimeSwim.autoFitModel(ctx); }
      else if (v === "recognize") FlowchartRecognizeCornell.renderRecognize(ctx);
      else if (v === "tree") { FlowchartFlowTree.renderTreeTabs(ctx); FlowchartFlowTree.renderTree(ctx); }
      else if (v === "venn") { FlowchartVennFishCheat.renderVennTabs(ctx); FlowchartVennFishCheat.renderVenn(ctx); }
      else if (v === "fishbone") { FlowchartVennFishCheat.renderFishboneTabs(ctx); FlowchartVennFishCheat.renderFishbone(ctx); }
      else if (v === "cheatsheet") { FlowchartVennFishCheat.renderCheatTabs(ctx); FlowchartVennFishCheat.renderCheatSheet(ctx); }
      else if (v === "matrix" && ctx.matrixView) ctx.matrixView.render();
      else if (v === "numbers" && ctx.numbersView) ctx.numbersView.render();
      else if (v === "cornell") FlowchartRecognizeCornell.renderCornell(ctx);
    }
    ctx.switchView = switchView;

    function runSearch() {
      const q = $("g-search").value.trim(), panel = $("search-panel");
      if (!q) { panel.hidden = true; return; }
      const words = norm(q).split(/\s+/).filter(Boolean);
      const hits = getSearchIndex().filter(it => words.every(w => it.hay.includes(w)));
      $("sr-title").textContent = `Tìm thấy ${hits.length} mục khớp "${q}"`;
      const list = $("sr-list");
      if (!hits.length) list.replaceChildren(el("p", "muted", "Không tìm thấy mục nào. Thử từ khóa ngắn hơn không dấu…"));
      else list.replaceChildren(...hits.slice(0, 18).map(h => {
        const b = el("button", "sr-item"), ch = el("span", "chip", h.viewName);
        ch.style.alignSelf = "flex-start";
        b.append(ch, el("b", null, h.title), el("span", null, h.snippet.slice(0, 95) + (h.snippet.length > 95 ? "…" : "")));
        b.onclick = () => { h.action(); panel.hidden = true; window.scrollTo({ top: 0, behavior: "smooth" }); };
        return b;
      }));
      panel.hidden = false;
    }

    function openTopicLink() {
      const t = new URLSearchParams(location.hash.slice(1)).get("topic");
      if (!t) return;
      const nt = norm(t);
      const id = Object.keys(TOPIC_LINKS).find(k => {
        const sp = TOPIC_LINKS[k];
        return sp.topic ? sp.topic === t || t.endsWith(" – " + sp.topic) : !!sp.q && nt.includes(norm(sp.q));
      });
      if (!id) {
        const parts = t.split(" – ").pop().split(/\s*[,&()]\s*|\s+và\s+/).map(x => x.trim()).filter(Boolean);
        const q = [parts.join(" "), ...parts].find(p => { const w = norm(p).split(/\s+/).filter(Boolean); return getSearchIndex().some(it => w.every(x => it.hay.includes(x))); });
        if (!q) { switchView("mindmap"); return; }
        $("g-search").value = q; runSearch(); return;
      }
      switchView("cornell"); $("cn-filter").value = id; FlowchartRecognizeCornell.renderCornell(ctx);
      $("v-cornell").scrollIntoView({ block: "start" });
    }

    loadMastered();
    if (typeof StudyTheme !== "undefined") StudyTheme.init("btn-theme", TKEY);
    $("btn-pdf").onclick = () => { const orig = document.title; document.title = `${code}-study-flowchart-${state.view}`; window.print(); document.title = orig; };
    document.querySelectorAll("#view-tabs button").forEach(b => { b.onclick = () => switchView(b.dataset.v); });
    document.querySelectorAll("[data-zoom]").forEach(b => {
      b.onclick = () => {
        const k = b.dataset.zoom, d = Number(b.dataset.d);
        if (d === 0) state.zoom[k] = state.zoom[k] === "fit" ? 1 : "fit";
        else state.zoom[k] = Math.min(2.0, Math.max(0.55, +((state.zoom[k] === "fit" ? 1 : state.zoom[k]) + d).toFixed(2)));
        applyZoom(state, k);
      };
    });
    $("mm-expand").onclick = () => { MINDMAP.branches.forEach(b => state.mmExpanded.add(b.id)); FlowchartMindConcept.renderMindMap(ctx); };
    $("mm-collapse").onclick = () => { state.mmExpanded.clear(); FlowchartMindConcept.renderMindMap(ctx); };
    $("cm-reset").onclick = () => { state.cmSelected = null; FlowchartMindConcept.renderConceptMap(ctx); };
    $("tr-expand").onclick = () => document.querySelectorAll("#tree-list .tree-branch").forEach(x => { x.classList.remove("collapsed"); x.querySelector(".tog").textContent = "−"; });
    $("tr-collapse").onclick = () => document.querySelectorAll("#tree-list .tree-branch").forEach(x => { x.classList.add("collapsed"); x.querySelector(".tog").textContent = "+"; });
    $("vn-all").onclick = () => { state.vnZone = "all"; FlowchartVennFishCheat.renderVenn(ctx); };

    FlowchartRecognizeCornell.initCornellFilter(ctx);
    $("cn-filter").onchange = $("cn-recall").onchange = () => FlowchartRecognizeCornell.renderCornell(ctx);
    $("cn-reveal-all").onclick = () => {
      const sheets = [...document.querySelectorAll("#cn-list .cornell-sheet")], allOpen = sheets.every(s => s.classList.contains("revealed"));
      sheets.forEach(s => s.classList.toggle("revealed", !allOpen));
    };
    $("cn-reset-mastery").onclick = () => {
      if (!confirm("Đặt lại toàn bộ tiến độ 'Đã thuộc' của các chủ đề?")) return;
      state.mastered.clear(); saveMastered(); FlowchartRecognizeCornell.renderCornell(ctx);
      if (state.view === "mindmap") FlowchartMindConcept.renderMindMap(ctx);
    };
    $("g-search").oninput = runSearch;
    $("rc-search").oninput = () => FlowchartRecognizeCornell.renderRecognize(ctx);
    $("sr-clear").onclick = () => { $("g-search").value = ""; $("search-panel").hidden = true; };

    ctx.matrixView = MatrixView.create({ matrices: MATRICES, tabBtn: $("tab-matrix"), section: $("v-matrix"), tabsBox: $("mx-tabs"), stageBox: $("mx-stage"), inspId: "insp-mx", printBox: $("mx-print"), examFile: EXAM_FILE, renderInspector });
    ctx.numbersView = NumbersView.create({ numbers: NUMBERS, tabBtn: $("tab-numbers"), section: $("v-numbers"), root: $("nm-root"), examFile: EXAM_FILE });
    const validViews = new Set(["mindmap", "concept", "flowchart", "models", "recognize", "tree", "venn", "fishbone", "cheatsheet", "cornell"]);
    if (ctx.matrixView.hasData) validViews.add("matrix");
    if (ctx.numbersView.hasData) validViews.add("numbers");
    if (typeof FlowchartSmart !== "undefined") FlowchartSmart.attach(ctx);
    const h = location.hash.replace(/^#/, "");
    switchView(validViews.has(h) ? h : "mindmap");
    openTopicLink();
    addEventListener("hashchange", openTopicLink);
    return ctx;
  }

  return { start, buildQuizUrl, buildSearchIndexData };
})();
