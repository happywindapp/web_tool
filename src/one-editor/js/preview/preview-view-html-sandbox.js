// Preview body for HTML: srcdoc iframe with sandbox (scripts off by default) + opt-in "✎ Edit" mode that edits document.body inside the isolated iframe and syncs back to View 1 via a token-scoped postMessage bridge.
const PvHtml = (() => {
  // Added right after any doctype (before it would switch to quirks mode); a meta CSP can only tighten the inherited policy.
  const CSP = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:\">";
  const listeners = new Map();
  let wired = false;

  function ensureMessageBus() {
    if (wired) return;
    wired = true;
    window.addEventListener("message", e => {
      const msg = e.data;
      if (!msg || typeof msg !== "object") return;
      if (typeof msg.oeHtmlEdit === "string" && typeof msg.body === "string") {
        const fn = listeners.get(msg.oeHtmlEdit);
        if (fn) fn(e.source, { type: "edit", body: msg.body });
      } else if (typeof msg.oeHtmlReady === "string" && Array.isArray(msg.ks)) {
        const fn = listeners.get(msg.oeHtmlReady);
        if (fn) fn(e.source, { type: "ready", ks: msg.ks.map(Number) });
      } else if (typeof msg.oeHtmlSel === "string" && typeof msg.text === "string") {
        const fn = listeners.get(msg.oeHtmlSel);
        if (fn) fn(e.source, { type: "sel", text: msg.text, prefix: msg.prefix || "", suffix: msg.suffix || "" });
      }
    });
  }

  function wrap(html, csp = CSP) {
    const m = /^\s*<!doctype[^>]*>/i.exec(html), at = m ? m[0].length : 0;
    return html.slice(0, at) + csp + html.slice(at);
  }
  // Edit mode: only the nonce'd bridge may run — page handlers / scripts that slip past HtmlEditSession parking stay dead.
  const editCsp = nonce => CSP.replace("script-src 'unsafe-inline'", `script-src 'nonce-${nonce}'`);

  const warnWholeBody = () => StatusBar.msg(T("Không tách được <body> theo từng thẻ (thẻ chưa đóng?) — sửa ở View 2 sẽ ghi lại cả <body> theo chuẩn trình duyệt."), "warn");

  // Edit mode: HtmlEditSession hands over a copy without page scripts / handlers; only this bridge runs and relays body edits.
  const SCRIPT_TAG = "scr" + "ipt";
  function withBridge(full, token, nonce) {
    const bridge = `<style data-oe-edit="1">body:focus{outline:2px solid #0e7490;outline-offset:-2px;min-height:100vh;}::highlight(oe-sync-sel){background:rgba(14,116,144,.32);}</style>`
      + "<" + SCRIPT_TAG + ` data-oe-edit="1" nonce="${nonce}">(function(){var T=${JSON.stringify(token)},tm=null,sm=null;function send(){if(!document.body)return;var c=document.body.cloneNode(true);c.querySelectorAll('[data-oe-edit]').forEach(function(n){n.remove();});parent.postMessage({oeHtmlEdit:T,body:c.innerHTML},'*');}function sendSel(){var s=getSelection(),t=s&&!s.isCollapsed?s.toString():'';parent.postMessage({oeHtmlSel:T,text:t},'*');}function hl(q){if(typeof CSS==='undefined'||!CSS.highlights)return;CSS.highlights.delete('oe-sync-sel');if(!q||!document.body)return;var w=document.createTreeWalker(document.body,4),flat='',segs=[],n;while((n=w.nextNode())){if(n.parentElement&&n.parentElement.closest('script,style'))continue;var st=flat.length;flat+=n.nodeValue;segs.push([n,st,flat.length]);}var idx=flat.indexOf(q);if(idx<0)return;var to=idx+q.length,sn,so=0,en,eo=0;for(var i=0;i<segs.length;i++){var a=segs[i];if(!sn&&idx<a[2]){sn=a[0];so=idx-a[1];}if(to<=a[2]){en=a[0];eo=to-a[1];break;}}if(sn&&en){var r=document.createRange();r.setStart(sn,so);r.setEnd(en,eo);CSS.highlights.set('oe-sync-sel',new Highlight(r));}}function tops(){return [].filter.call(document.body.children,function(c){return !c.hasAttribute('data-oe-edit');});}window.addEventListener('message',function(e){if(!e.data)return;if(e.data.oeHighlight===T)hl(e.data.text);else if(e.data.oeRestamp===T&&e.data.ks){var cs=tops();e.data.ks.forEach(function(k,i){if(cs[i])cs[i].setAttribute('data-oe-k',String(k));});}});function boot(){if(!document.body)return;parent.postMessage({oeHtmlReady:T,ks:tops().map(function(c){return c.hasAttribute('data-oe-k')?+c.getAttribute('data-oe-k'):-1;})},'*');document.body.contentEditable='true';document.body.addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(send,280);});document.addEventListener('selectionchange',function(){clearTimeout(sm);sm=setTimeout(sendSel,50);});document.body.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&!e.altKey){var k=e.key.toLowerCase();if(k==='b'||k==='i'||k==='u'){e.preventDefault();document.execCommand(k==='b'?'bold':k==='i'?'italic':'underline',false);clearTimeout(tm);tm=setTimeout(send,200);}}});}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();})();</` + SCRIPT_TAG + ">";
    const idx = full.toLowerCase().lastIndexOf("</body>");
    return idx >= 0 ? full.slice(0, idx) + bridge + full.slice(idx) : full + bridge;
  }

  function create(p) {
    ensureMessageBus();
    const v = { el: Object.assign(document.createElement("div"), { className: "pv-html" }), html: "", scripts: false, editing: true, token: "", frame: null, st: null };
    const editBtn = Object.assign(document.createElement("button"), { className: "pv-edit-btn", type: "button" });
    const btn = Object.assign(document.createElement("button"), { className: "pv-script", type: "button" });
    v.tools = [editBtn, btn];

    const canEdit = () => v.editing && TwoWaySync.editableSource(TwoWaySync.sourceOf(Docs.get(p.doc)));
    const unbindToken = () => { if (v.token) { listeners.delete(v.token); v.token = ""; } };
    const load = fresh => {
      const editing = canEdit(), first = !v.frame;
      if (fresh || first) {
        v.frame?.remove();
        v.frame = Object.assign(document.createElement("iframe"), { className: "pv-frame", title: "HTML preview" });
        v.frame.setAttribute("sandbox", (v.scripts || editing) ? "allow-scripts" : "");
        v.el.append(v.frame);
      }
      if (editing) {
        unbindToken();
        v.token = Math.random().toString(36).slice(2) + Date.now().toString(36);
        listeners.set(v.token, (win, ev) => {
          if (win !== v.frame?.contentWindow || !v.editing || !v.st) return;
          const out = Docs.get(p.doc);
          if (!out) return;
          if (ev.type === "sel") { SelectionSync.fromExternal(out, ev); return; }
          if (ev.type === "ready") { if (HtmlEditSession.checkReady(v.st, ev.ks)) warnWholeBody(); return; }
          const src = TwoWaySync.sourceOf(out);
          if (!src) return;
          // View 1 changed under the iframe: reload from the source instead of splicing stale offsets.
          if (Docs.text(src) !== v.st.src) { v.html = Docs.text(src); load(false); StatusBar.msg(T("Nguồn ở View 1 vừa đổi — preview đã vẽ lại, gõ lại thay đổi vừa rồi nếu chưa thấy."), "warn"); return; }
          const r = HtmlEditSession.apply(v.st, ev.body), wasBlock = v.st.block;
          if (!TwoWaySync.pushFromOutput(out, r.text, { skipSelf: true })) return;
          r.save();
          if (wasBlock && !v.st.block) StatusBar.msg(T("Đã định dạng giữa đoạn chữ không nằm trong thẻ — từ giờ sửa ở View 2 sẽ ghi lại cả <body> theo chuẩn trình duyệt."), "warn");
          v.html = r.text;
          if (r.ks) win.postMessage({ oeRestamp: v.token, ks: r.ks }, "*");
        });
        const built = HtmlEditSession.build(v.html);
        v.st = built.st;
        if (!v.st.block && (fresh || first)) warnWholeBody();
        const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
        v.frame.srcdoc = withBridge(wrap(built.html, editCsp(nonce)), v.token, nonce);
      } else {
        unbindToken();
        v.st = null;
        v.frame.srcdoc = wrap(v.html);
      }
    };

    v.labels = () => {
      const editing = canEdit();
      editBtn.textContent = editing ? T("✎ Đang sửa") : T("✎ Sửa");
      editBtn.title = T("Bật / tắt sửa trực tiếp văn bản trên trang HTML ở View 2 — giữ nguyên <head>/<style> và tự đồng bộ về View 1 (tắt script trang khi đang sửa)");
      editBtn.setAttribute("aria-pressed", String(editing));
      editBtn.classList.toggle("on", editing);
      btn.textContent = v.scripts ? T("⏹ Tắt script") : T("▶ Bật script");
      btn.title = v.scripts ? T("Tải lại trang preview với script bị chặn") : T("Chạy script của trang trong sandbox — không đọc được One Editor, không gọi được mạng");
      btn.setAttribute("aria-pressed", String(v.scripts));
      btn.disabled = editing;
      p.type.textContent = editing ? T("HTML · đang sửa trực tiếp") : v.scripts ? T("HTML · script đang chạy") : T("HTML · script tắt");
    };

    editBtn.onclick = () => {
      if (!TwoWaySync.editableSource(TwoWaySync.sourceOf(Docs.get(p.doc)))) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); return; }
      v.editing = !v.editing;
      if (v.editing && v.scripts) v.scripts = false;
      v.labels();
      load(true);
    };
    btn.onclick = () => { v.scripts = !v.scripts; if (v.scripts) v.editing = false; v.labels(); load(true); };
    v.show = d => { v.html = d.empty ? "" : d.html; load(false); v.labels(); return !d.empty; };
    v.destroy = () => unbindToken();
    return v;
  }

  return { CSP, wrap, create };
})();
