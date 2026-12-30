# Web Tools

Ten browser tools for developers and for people who work with Vietnamese securities, plus a practice hub for the securities certificate exams. There is nothing to install and no account, and most tools work offline.

**Open the tools: <https://happywindapp.github.io/web_tool/>**

The interface is available in Vietnamese and English (**VI | EN** at the top right), on desktop and mobile. The exam hub is in Vietnamese only.

**Contents:** [Tools](#tools) · [Exam practice](#exam-practice) · [Getting started](#getting-started) · [Privacy and network use](#privacy-and-network-use) · [Development](#development) · [Documentation](#documentation)

## Tools

Click a name to open the tool. **Offline** tools need no connection, **Partly** means only some features go online, and **Online** tools need a connection to show data.

### Data and development

| Tool | What it does | Network | Docs |
| --- | --- | --- | --- |
| [Data Workbench](https://happywindapp.github.io/web_tool/tools/data-workbench.html) | Check, auto-fix and format JSON, XML and HTML. Convert between JSON, CSV, XML, YAML, TOML, SQL and more. Open Excel files, edit CSV as a grid, build pivots, compare two versions. | Offline | [Docs](docs/tools/data-workbench.md) |
| [Diagram Editor](https://happywindapp.github.io/web_tool/tools/diagram-editor.html) | Turn text into diagrams with Mermaid, PlantUML, DBML, D2, Structurizr or Graphviz, or draw in draw.io. Compare database schemas and draft `ALTER` scripts. Export PNG, SVG, PDF, HTML or `.drawio`. | Partly (draw.io) | [Docs](docs/tools/diagram-editor.md) |
| [One Editor](https://happywindapp.github.io/web_tool/tools/one-editor.html) | Edit code, text and notes from local files and folders with live preview. Includes PDF tools, image text recognition (OCR), log and SQL analysis, table comparison, Git history and API tests. | Partly | [Docs](docs/tools/one-editor.md) |
| [FIX Parser](https://happywindapp.github.io/web_tool/tools/fix-message-parser.html) | Read FIX 4.4 and exchange server messages and logs. Merge logs by time, follow each order's life, diagnose sessions and find missing or wrong tags. | Offline | [Docs](docs/tools/fix-message-parser.md) |
| [MT Messages (.fin)](https://happywindapp.github.io/web_tool/tools/fin-message-workbench.html) | Read, check, compose and reconcile the SWIFT MT messages of the Vietnam securities depository (VSD) for bonds, carbon and central clearing (CCP). | Offline | [Docs](docs/tools/fin-message-workbench.md) |

### Finance

| Tool | What it does | Network | Docs |
| --- | --- | --- | --- |
| [Vietnam Stock Price Board](https://happywindapp.github.io/web_tool/tools/vn-stock-price-board.html) | Live prices for stocks, ETFs, bonds, covered warrants and futures, with charts, news, financial reports, price alerts and a trade ledger. | Online | [Docs](docs/tools/vn-stock-price-board.md) |
| [Crypto Market & On-chain Board](https://happywindapp.github.io/web_tool/tools/crypto-market-board.html) | Live coin prices, futures and options, DeFi, Bitcoin on-chain indicators, wallet lookup, alerts and a trade journal. | Online | [Docs](docs/tools/crypto-market-board.md) |
| [VN Securities Calculator](https://happywindapp.github.io/web_tool/tools/vn-securities-calculator.html) | Calculations for daily securities work: bonds, equities, derivatives, funds, ETFs and repo. Uses real dates, exchange holidays and fee schedules. | Offline | [Docs](docs/tools/vn-securities-calculator.md) |
| [Securities Exercises](https://happywindapp.github.io/web_tool/tools/securities-exam-calculator.html) | Step-by-step solutions for 184 types of exam calculation, with a printable formula sheet and multiple-choice drills. | Offline | [Docs](docs/tools/securities-exam-calculator.md) |

### Everyday use

| Tool | What it does | Network | Docs |
| --- | --- | --- | --- |
| [Vietnamese Lunar Calendar](https://happywindapp.github.io/web_tool/tools/vietnamese-lunar-calendar.html) | Solar and lunar calendar for 1800–2199, date conversion, holidays, good days and hours, horoscopes, weather and exchange trading days. | Partly (weather) | [Docs](docs/tools/vietnamese-lunar-calendar.md) |

The price boards and calculators are for reference only. They do not place orders and are not investment advice.

## Exam practice

The [exam hub](https://happywindapp.github.io/web_tool/study.html) helps you prepare for the Vietnamese securities certificate exams:

- 11 exams with more than 14,000 questions
- Timed mock exams, review of wrong answers and spaced repetition
- Flowcharts, comparison tables and key numbers for each subject
- 12 review games

See the [exam guide](docs/study/README.md) for how the question banks are built.

## Getting started

### Use it online

1. Open the [home page](https://happywindapp.github.io/web_tool/).
2. Search for what you want to do, or paste or drop your content and let the page suggest a tool.
3. To try a tool first, pick an entry from its **Samples** list. The two price boards and the calendar's month view have no such list, so use a `?demo=` link there.

These links open a tool with sample data:

- [Fix broken JSON](https://happywindapp.github.io/web_tool/tools/data-workbench.html?demo=json)
- [Draw a flowchart](https://happywindapp.github.io/web_tool/tools/diagram-editor.html?tab=mermaid&demo=flowchart)
- [Read a FIX log](https://happywindapp.github.io/web_tool/tools/fix-message-parser.html?demo=bcgd)
- [Price a government bond](https://happywindapp.github.io/web_tool/tools/vn-securities-calculator.html?demo=bond-tpcp-price)

Each tool's docs list its other `?demo=` keys.

### Use it offline

Clone or download the repository and open `index.html` in a current version of Chrome, Edge or Firefox. You do not need a server or a build.

Keep the whole folder together. Diagram Editor, One Editor and Excel support in Data Workbench load libraries from `tools/vendor/`, and One Editor also needs the other `one-editor-*` files in `tools/`. The remaining tools are single HTML files that you can copy on their own.

Some local file features, such as saving back to the original file, need Chrome or Edge.

### Good to know

- **Auto-fix is a guess.** Check the list of changes before you use the result.
- **Your work is stored in this browser only.** To move to another computer, use the backup button on the home page. The backup file is not encrypted.

## Privacy and network use

Content you paste or open is processed in your browser. It leaves your device only through the features below.

| Where | What is sent | When |
| --- | --- | --- |
| All pages | Anonymous view count through GoatCounter: page path, referrer, page title and screen width. No cookies, and nothing after `?` or `#` in the address. | When a page opens |
| Price boards | Requests to public market data services, including the symbols, coins or wallet addresses you look up | While in use |
| Lunar Calendar | Coordinates of the selected province, sent to Open-Meteo for weather | While **Weather** is on (default) |
| Lunar Calendar, 📍 button | Your position rounded to about 1 km, sent to Open-Meteo and to BigDataCloud for the place name | When you click 📍 |
| Diagram Editor, draw.io tab | Your diagram is opened in the draw.io website inside the page | After you agree to connect |
| One Editor | The text, link, file or request involved in translation, dictionary, draw.io, public Drive or OneDrive folders, API tests and "ask AI" | When you use that feature |

**Share links contain your data.** **🔗 Share link** puts your content and options after the `#` in the address. Browsers do not send that part to the server, but anyone with the link can read it, and it stays in browser history.

**Data masking is off by default.** While it is off, links and exports can contain real account numbers or tokens. Before sharing outside your team, turn on masking at the bottom of the home page. The setting applies to every tool.

## Development

The tools use plain HTML, CSS and JavaScript, with no framework and no CDN. A PowerShell script combines the source files of each tool into the pages you open.

**Requirements:** PowerShell 7 (`pwsh`) to build, and Node.js 21 or later to run the tests. There is no `npm install` step.

### Repository layout

| Path | Contents |
| --- | --- |
| `src/<tool>/` | Source and tests of each tool. **Edit here.** |
| `src/home-page/` | Source of the home page |
| `index.html`, `tools/` | Generated pages. **Do not edit by hand.** |
| `tools/vendor/` | Third-party libraries, stored locally for offline use |
| `study.html`, `study/` | Exam hub, question banks, flowcharts and games |
| `scripts/` | Build, check and library update scripts ([list](scripts/README.md)) |
| `docs/` | Technical documentation, the source of truth for the project |
| `AGENTS.md`, `ai-context/`, `.agents/skills/` | Rules, context and skills for AI coding agents |

A tool has the same name everywhere: `src/fix-message-parser/` builds `tools/fix-message-parser.html` and is described in `docs/tools/fix-message-parser.md`.

### Change a tool

1. Edit the files in `src/<tool>/`.
2. Build the tool and run its tests:

   ```powershell
   pwsh scripts/build-single-file-tool.ps1 -Tool <tool>
   node --test src/<tool>/tests/*.test.js
   ```

3. Tools share modules, so check that no other page is out of date:

   ```powershell
   pwsh scripts/build-single-file-tool.ps1 -Check
   ```

   If a page is reported as `STALE`, run the script without `-Tool` and `-Check` to rebuild everything.

4. Commit the source together with the generated files. GitHub Pages publishes the `main` branch as it is and does not run the build.

### Extra steps for some changes

| If you change | Also run |
| --- | --- |
| Calculations in Securities Exercises | `node scripts/build-study-calculator-engine.js` and `node scripts/build-home-feature-catalog.js`, then rebuild all pages |
| Calculations in VN Securities Calculator, or One Editor's `task-guide-data.js` | `node scripts/build-home-feature-catalog.js`, then rebuild all pages |
| A question bank in `study/data/` | `node scripts/build-study-question-index.js` and `node scripts/validate-study-quiz-bank.js study/<EXAM_CODE>.html` |
| Anything in `study/` | `node --test scripts/tests/*.test.js` |
| The MT message parser | `node scripts/fin-corpus-smoke-check.js <folder>` to test against your own `.fin` files (read-only, prints statistics only) |
| Skills in `.agents/skills/` | `pwsh scripts/sync-claude-skills.ps1` |

### Add a tool

1. Create `src/<tool>/<tool>.template.html` with its CSS, JavaScript and tests. Use a kebab-case name that describes the task.
2. Meet the [checklist for every tool](docs/architecture/README.md) (section 3):
   - Vietnamese and English interface
   - Sample data with `?demo=<key>` links
   - **🔗 Share link** button
   - Standard header and toolbar colors
   - Desktop and mobile layouts
   - Author block after the footer
3. Do not add a framework, CDN or network request without agreement. The [decision records](docs/decisions/README.md) explain why.
4. Add the card, search entries, English text and storage keys to the [home page](docs/tools/home-page.md).
5. Write `docs/tools/<tool>.md` using the [outline](docs/tools/README.md), and add the tool to the [Tools](#tools) section above.
6. Build all pages and run the tests of the new tool and of `home-page`.

## Documentation

The detailed documentation is in Vietnamese.

- [Documentation index](docs/INDEX.md)
- [Architecture and tool checklist](docs/architecture/README.md)
- [Decision records](docs/decisions/README.md)
- [Security and privacy](docs/security/README.md)
- [Deployment](docs/deployment/README.md)
- [Glossary](docs/glossary.md)

Found a bug or have an idea? [Open an issue](https://github.com/happywindapp/web_tool/issues).
