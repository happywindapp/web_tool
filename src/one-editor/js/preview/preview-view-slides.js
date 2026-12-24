// Markdown Slide Deck Preview: splits Markdown on "---" (skipping YAML front matter & fenced code), ←/→/Space navigation, Grid Overview (G), presenter timer, theme switch (light/dark/teal), Mermaid diagrams via PreviewBridge, Print 1 slide/page.
const PvSlides = (() => {
  const splitSlides = md => {
    let text = String(md || "").replace(/\r\n/g, "\n");
    // Strip YAML front matter at top
    if (/^---\n[\s\S]*?\n---\n?/.test(text)) text = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
    const lines = text.split("\n"), slides = [], cur = [];
    let fence = null;
    for (const line of lines) {
      const fm = /^(\s*)(`{3,}|~{3,})/.exec(line);
      if (fm) {
        if (!fence) fence = fm[2][0];
        else if (line.trim().startsWith(fence.repeat(3))) fence = null;
      }
      if (!fence && /^\s*---\s*$/.test(line)) {
        slides.push(cur.join("\n").trim());
        cur.length = 0;
        continue;
      }
      cur.push(line);
    }
    const tail = cur.join("\n").trim();
    if (tail || !slides.length) slides.push(tail);
    return slides.filter(Boolean).length ? slides.filter(Boolean) : [""];
  };

  const fmtTime = sec => String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");

  function create(p) {
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const btn = (text, title, fn) => { const b = mk("button", "pv-btn", text); b.type = "button"; b.title = title; b.onclick = fn; return b; };

    let slides = [""], idx = 0, theme = "light", overview = false, timerSec = 0, timerOn = false, timerId = 0;
    const root = mk("div", "pv-slides theme-light"), bar = mk("div", "sl-bar");
    const prevB = btn("‹", T("Slide trước (←)"), () => go(idx - 1));
    const count = mk("span", "sl-count", "1 / 1");
    const nextB = btn("›", T("Slide sau (→ / Space)"), () => go(idx + 1));
    const gridB = btn("⊞", T("Lưới chọn slide (G)"), () => { overview = !overview; render(); });
    const timerB = btn("⏱ 00:00", T("Bộ đếm giờ thuyết trình (bấm để bật / tạm dừng, nhấp đúp để đặt lại)"), () => toggleTimer());
    timerB.ondblclick = () => { timerSec = 0; timerB.textContent = "⏱ 00:00"; };
    const themeSel = mk("select", "sl-theme");
    [["light", "Sáng"], ["dark", "Tối"], ["teal", "Teal"]].forEach(([v, l]) => themeSel.append(new Option(T(l), v)));
    themeSel.onchange = () => { theme = themeSel.value; root.className = "pv-slides theme-" + theme; };
    const fsB = btn("⛶", T("Toàn màn hình"), () => { if (document.fullscreenElement) document.exitFullscreen?.(); else root.requestFullscreen?.(); });
    const printB = btn("🖨", T("In / xuất PDF (mỗi slide 1 trang)"), () => printSlides());
    bar.append(prevB, count, nextB, gridB, timerB, themeSel, fsB, printB);

    const stage = mk("div", "sl-stage"), card = mk("div", "sl-card md"), grid = mk("div", "sl-grid");
    const prog = mk("div", "sl-prog"), progFill = mk("div", "sl-prog-fill");
    prog.append(progFill);
    stage.tabIndex = 0;
    stage.append(card, grid);
    root.append(bar, stage, prog);

    function toggleTimer() {
      timerOn = !timerOn;
      if (timerOn) timerId = setInterval(() => { timerSec++; timerB.textContent = "⏱ " + fmtTime(timerSec); }, 1000);
      else clearInterval(timerId);
    }

    function renderMdInto(target, src) {
      const nodes = MdRender.parse(src || "", { diagram: info => PreviewKind.fence(info) });
      const built = nodes.map(n => {
        if (n.t === "diagram") {
          const fig = mk("figure", "md-diagram");
          fig.append(mk("pre", "md-diagram-wait", "⏳ " + n.engine + "…"));
          PreviewBridge.render(n.engine, n.code, PreviewKind.config(n.engine)).then(res => {
            const svg = SvgSanitizer.clean(res.svg);
            if (svg) fig.replaceChildren(svg);
          }).catch(e => { fig.replaceChildren(mk("pre", "md-diagram-err", "⚠ " + e.message)); });
          return fig;
        }
        return PvMarkdown.build(n);
      });
      target.replaceChildren(...built);
    }

    function render() {
      count.textContent = (idx + 1) + " / " + slides.length;
      prevB.disabled = idx <= 0;
      nextB.disabled = idx >= slides.length - 1;
      progFill.style.width = ((idx + 1) / slides.length * 100) + "%";
      card.hidden = overview;
      grid.hidden = !overview;
      if (overview) {
        grid.replaceChildren(...slides.map((s, i) => {
          const t = mk("button", "sl-thumb" + (i === idx ? " on" : ""));
          t.type = "button";
          const first = s.split("\n").find(l => l.trim()) || ("Slide " + (i + 1));
          t.append(mk("small", "", String(i + 1)), mk("div", "sl-thumb-t", first.replace(/^#+\s*/, "").slice(0, 60)));
          t.onclick = () => { idx = i; overview = false; render(); };
          return t;
        }));
      } else {
        renderMdInto(card, slides[idx]);
      }
    }

    const go = n => { idx = Math.max(0, Math.min(n, slides.length - 1)); render(); };

    stage.addEventListener("keydown", e => {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); go(idx + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(idx - 1); }
      else if (e.key === "Home") { e.preventDefault(); go(0); }
      else if (e.key === "End") { e.preventDefault(); go(slides.length - 1); }
      else if (e.key.toLowerCase() === "g") { e.preventDefault(); overview = !overview; render(); }
      else if (e.key === "Escape" && overview) { overview = false; render(); }
    });

    function printSlides() {
      const box = $("printOut");
      box.replaceChildren();
      box.className = "print-slides";
      for (const s of slides) {
        const pg = mk("div", "print-slide md");
        renderMdInto(pg, s);
        box.append(pg);
      }
      setTimeout(() => { window.print(); box.className = ""; }, 250);
    }

    return {
      el: root,
      tools: [],
      labels() { p.type.textContent = T("Trình chiếu Markdown"); },
      show(d) {
        slides = splitSlides(d.text);
        if (idx >= slides.length) idx = slides.length - 1;
        render();
        return true;
      },
      destroy() { clearInterval(timerId); },
    };
  }

  function run(text) {
    return { text, view: { kind: "slides", text } };
  }

  return { create, run, splitSlides };
})();
