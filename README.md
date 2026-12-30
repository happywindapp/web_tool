# web_tool

A collection of browser-based utility tools that run **100% locally in your browser**. Each tool is a **self-contained HTML file** in `tools/` — nothing to install, no build step needed to use, and works offline.

Your data stays on your device. Tools only go online when needed: the two price boards load public market data; the Lunar Calendar sends coordinates for weather (selected province, or your position rounded to ~1 km when you click 📍); the `draw.io` tab and One Editor connect only when you ask (translate, dictionary, public Drive / OneDrive folders, API requests, ask AI). All pages count anonymous views with GoatCounter (page path without query/hash, referrer, title, screen width; no cookies).

## Tools

| Tool | File | What it does |
|------|------|--------------|
| Data Workbench | [`tools/data-workbench.html`](tools/data-workbench.html) (from `src/data-workbench/`) | Work with data in many formats: check & auto-fix JSON/XML/HTML, pick log payloads, convert between formats (JSON, CSV, TSV, XML, YAML, TOML, `.env`, JSONL, SQL, Markdown), open Excel `.xlsx`, CSV grid & Pivot, diff with tolerance, mask data & generate fake data. |
| Diagram Editor | [`tools/diagram-editor.html`](tools/diagram-editor.html) (from `src/diagram-editor/`) | Type text, get a diagram (Mermaid, PlantUML, draw.io, DBML, D2, Structurizr, Graphviz). Paste from AI with Mermaid auto-fix, focus around one table, import DB metadata, schema diff & `ALTER` scripts, Excel data dictionary, export PNG/SVG/`.drawio`/PDF/HTML, edit local files. Six tabs work offline (with `tools/vendor/`); **draw.io** connects online only when you click it. |
| FIX Parser | [`tools/fix-message-parser.html`](tools/fix-message-parser.html) (from `src/fix-message-parser/`) | Read FIX messages and logs, merge logs from multiple sources by time, view orders, check order lifecycles, diagnose sessions, flag missing or wrong tags, filter, export CSV/JSON and share safely. Supports FIX 4.4 and exchange server messages. |
| MT Messages (.fin) | [`tools/fin-message-workbench.html`](tools/fin-message-workbench.html) (from `src/fin-message-workbench/`) | Read, check and compose VSD SWIFT MT messages across Bond, Carbon and CCP profiles. Explains fields, reconciles values, copies/prints summaries, builds UAT scenarios (`.zip`), watches folders and compares two folders. |
| Vietnamese Lunar Calendar | [`tools/vietnamese-lunar-calendar.html`](tools/vietnamese-lunar-calendar.html) (from `src/vietnamese-lunar-calendar/`) | Solar and lunar calendar (1800–2199, UTC+7). Shows good/bad days and hours, holidays, weather (Open-Meteo), date converter, horoscopes, lucky phone numbers and an optional exchange trading-day layer. |
| Vietnam Stock Price Board | [`tools/vn-stock-price-board.html`](tools/vn-stock-price-board.html) (from `src/vn-stock-price-board/`) | Live Vietnam stock prices (VN30, HOSE, UPCOM, ETF, bonds, warrants, futures). Includes price charts, news, financial reports, price alerts, trade ledger and session recap. **Needs internet** (public VPS & VNDirect APIs). |
| Crypto Market & On-chain Board | [`tools/crypto-market-board.html`](tools/crypto-market-board.html) (from `src/crypto-market-board/`) | Live Bitcoin and coin prices. Includes price charts, signal track record, CSV trade journal (XIRR), futures/options, DeFi, MVRV, whale tracker, alerts and floating window. **Needs internet** (public crypto APIs). |
| One Editor | [`tools/one-editor.html`](tools/one-editor.html) + [`tools/one-editor-preview-sandbox.html`](tools/one-editor-preview-sandbox.html) (from `src/one-editor/`) | Write code and text right in your browser. Open many files/folders at once, auto-saved notes, live preview, compare 2 files, translate text, merge/split/compress/sign/lock PDFs, read SQL logs, group log patterns, view Git history, reconcile tables, dashboards and API tests. Most features work offline. |
| Securities Exercises | [`tools/securities-exam-calculator.html`](tools/securities-exam-calculator.html) (from `src/securities-exam-calculator/`) | Solve the calculation questions of the Vietnamese securities practising-certificate exams, step by step. Includes ATO/ATC matching (textbook & KRX rules), a 184-formula cheat sheet (A4 print), multiple-choice drills, order-book exercises and a review schedule. |
| VN Securities Calculator | [`tools/vn-securities-calculator.html`](tools/vn-securities-calculator.html) (from `src/vn-securities-calculator/`) | Vietnamese securities operations calculator using real dates, exchange holidays and fee schedules. Covers bonds (gov., listed, private, bond book, holding-term price), equities (actual-amount check, WAC/FIFO, multi-symbol P&L), goal seek, sensitivity, batch runs, CW adjustment, VN30F/VGB futures, funds, ETF iNAV, XIRR, Repo and Excel/`.ics` export. |

## How to use

1. Open `index.html` (home page) to search by task, or paste/drop content to open the right tool. You can also open any file in `tools/` directly in Chrome, Edge or Firefox.
2. Pick a tab, paste content, click **Open file…**, or drag and drop a file. Press **Ctrl+Enter** to run. Use **VI | EN** at the top right to switch language, and **🔗 Share link** to copy a link containing your data and options (stored after `#`, never sent to a server).
3. Review the output and the change list (click an item to jump to that line). Use **Send result to…** to pass output to another tab.

Quick try with sample data: add `?demo=json`, `?demo=xml` or `?demo=html` to the URL (Format tab); use `?tab=convert|csv|diff|code` to open a specific tab directly.

> Auto-fix guesses your intent — always review the change list before using the result.

## Repository structure

```text
index.html                          # Home page (generated from src/home-page/ — do not edit by hand)
study.html                          # Exam study hub (linked at the bottom of the home page)
study/                              # Quiz banks, flowcharts and games — see docs/study/README.md
tools/                              # Generated single-file HTML tools (do not edit by hand)
tools/vendor/                       # Vendored third-party libraries (kept offline)
src/home-page/                      # Home page source
src/data-workbench/                 # Data Workbench source (also hosts shared UI/core modules)
src/diagram-editor/                 # Diagram Editor source
src/fix-message-parser/             # FIX Parser source
src/fin-message-workbench/          # MT Messages (.fin) source
src/vietnamese-lunar-calendar/      # Vietnamese Lunar Calendar source
src/vn-stock-price-board/           # Vietnam Stock Price Board source
src/crypto-market-board/            # Crypto Market & On-chain Board source
src/securities-exam-calculator/     # Securities Exercises source
src/vn-securities-calculator/       # VN Securities Calculator source
src/one-editor/                     # One Editor source (builds 2 HTML files + one-editor-extras.js)
docs/                               # Technical docs (single source of truth); docs/tools/<tool>.md
ai-context/                         # Context for AI agents (start with project-context.md)
AGENTS.md · CLAUDE.md · .github/copilot-instructions.md · .agents/skills/
scripts/                            # Build, validation and skill-sync scripts
```

## Build & test

Always edit files under `src/<tool>/`, never the generated files in `tools/` or `index.html`. After editing, rebuild and run tests.

```powershell
# Rebuild one tool (add -Check to detect stale outputs without writing)
pwsh scripts/build-single-file-tool.ps1 -Tool <tool-name>
pwsh scripts/build-single-file-tool.ps1 -Tool <tool-name> -Check

# Rebuild or check ALL tools (required when editing shared modules)
pwsh scripts/build-single-file-tool.ps1
pwsh scripts/build-single-file-tool.ps1 -Check

# Run tests for a tool
node --test src/<tool-name>/tests/*.test.js
```

Useful extras:

- **Home page:** run `node scripts/build-home-feature-catalog.js --check` after editing calculator specs or One Editor's `task-guide-data.js`.
- **Data Workbench:** `pwsh scripts/build-data-workbench-single-file.ps1` is a wrapper for `-Tool data-workbench`.
- **MT Messages (.fin):** check a real local `.fin` folder (read-only, prints stats only) with `node scripts/fin-corpus-smoke-check.js <folder>...`.
- **One Editor:** builds `tools/one-editor.html`, `tools/one-editor-preview-sandbox.html` and the lazy bundle `tools/one-editor-extras.js`. Run `node --test src/one-editor/tests/*.test.js` to run its full test suite.
- **Shared skills:** after editing `.agents/skills/`, run `pwsh scripts/sync-claude-skills.ps1` to regenerate `.claude/skills/`.

## Adding a new tool

1. Create `tools/<kebab-case-name>.html` as a self-contained file (inline CSS/JS, no CDN, no network calls unless approved). Include the `<div class="author">` block right after `</footer>`.
2. **Bilingual UI (required):** add the `VI | EN` switcher at the top right and an English dictionary via `I18n` — see [`docs/architecture/README.md`](docs/architecture/README.md) section 3.
3. **Sample data (required):** add a `Samples` dropdown (`class="demo-picker"`) and `?demo=<key>` support with fake English sample data (valid and error cases) — see section 3 above.
4. **Share link (required):** add a `🔗 Share link` button using `#pako:` (data stays in the URL hash) and support `?data=` — see ADR #9.
5. **Two-tone header & toolbar (required):** teal `#164e63` header for app-level actions and tabs, tinted toolbar for data actions and the primary button — see ADR #10.
6. Register the tool card, search entry and storage keys in `src/home-page/` (see [`docs/tools/home-page.md`](docs/tools/home-page.md)), rebuild `index.html`, and add a row to the **Tools** table above.
7. Add `docs/tools/<kebab-case-name>.md` (include `?demo=` keys and share-link contract) following [`docs/tools/README.md`](docs/tools/README.md).

See [`docs/decisions/README.md`](docs/decisions/README.md) for all architecture decisions (ADRs).
