// Renderers load on first use, each as a classic script tag: file:// blocks ES modules. A dropped download is retried twice, then the next call starts over.
const VendorScripts = (() => {
  const PLANTUML_DIR = "vendor/plantuml-1.2026.9/";
  const PATHS = {
    mermaid: "vendor/mermaid-12.2.0.min.js",
    graphviz: PLANTUML_DIR + "viz-global.js",
    plantuml: PLANTUML_DIR + "plantuml.js",
    d2: "vendor/d2-0.1.33.min.js",
    dbml: "vendor/dbml-parse-11.0.0.min.js",
  };
  const RETRY_MS = [500, 1500];
  const loading = {};

  const inject = src => new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => { s.remove(); no(new Error(src)); };
    document.head.append(s);
  });

  async function attempt(src) {
    for (const ms of RETRY_MS) {
      try { return await inject(src); }
      catch { await new Promise(r => setTimeout(r, ms)); }
    }
    return inject(src);
  }

  const load = name => loading[name] ??= attempt(PATHS[name]).catch(e => { delete loading[name]; throw e; });

  return { load, PLANTUML_DIR };
})();

// line: 1-based editor line; syntax: the source is at fault; what: replaces the generic status text.
class DiagramError extends Error {
  constructor(message, { line = 0, syntax = false, what = "" } = {}) {
    super(message);
    Object.assign(this, { line, syntax, what });
  }
}
