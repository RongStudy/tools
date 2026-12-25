# Forge

English · [简体中文](doc/README.zh-CN.md)

Forge is a developer workbench for editing local files, working with JSON and text, comparing code, and previewing diagrams. Use it in your browser, as a Chrome extension, or with a standalone launcher.

[Open Forge](https://rongstudy.github.io/tools/) · [Releases](https://github.com/RongStudy/tools/releases) · [Build artifacts](https://github.com/RongStudy/tools/actions/workflows/deploy.yml) · [Report an issue](https://github.com/RongStudy/tools/issues)

## Tools

| Tool | What it does |
| --- | --- |
| JSON Format | Format, minify, escape, and unescape JSON, including nested escaped strings. Configure indentation, validate against a JSON Schema, work in multiple tabs, and export with a custom filename. |
| Scratch Pad | Edit multiple documents with up to three panes per tab. Detect languages automatically, highlight syntax, adjust font size, format curl commands, and load or save local files. |
| Folder Workspace | Browse a local file tree and edit UTF-8 text in multiple tabs. Save to the original file in Chrome or Edge, or download edited copies in Safari or Firefox. |
| Code Diff | Compare code side by side or in a unified view. Load files, detect languages, ignore whitespace, hide unchanged lines, detect moved blocks, and work in multiple tabs or fullscreen. |
| Encode / Decode | Work with URL parameters and full URLs, Base64, and Unicode. Generate MD5 and SHA-256 hashes. |
| QR Code | Generate and download PNG QR codes for HTTP or HTTPS URLs. Decode URLs or text from images by uploading, dropping, or pasting them. |
| Mermaid / Markdown | Detect the format and preview diagrams or Markdown live, with GFM, LaTeX, and embedded Mermaid. Load local files, zoom, pan, switch to fullscreen, and export SVG, PNG, or HTML. |
| Timestamp Converter | View the current timestamp and convert between dates and Unix timestamps in seconds or milliseconds. Choose a time zone. The default is `Asia/Shanghai`. |
| Regex | Match, capture, replace, or split text with live results, configurable flags, and common patterns. |
| Lottie Player | Play animations from a URL or JSON, inspect the loaded JSON, and control playback, looping, and speed. Built-in examples are available. |

### Workbench features

- English is the default interface language. Switch to Simplified Chinese in Settings.
- The system, dark, and light themes apply immediately to the workbench, editors, and previews.
- Press `Cmd+K` or `Ctrl+K` to find and switch tools.
- Reorder tools by dragging their navigation icons, pressing `Alt+Arrow` on a focused icon, or using the reorder controls in Settings. Home stays first.
- Forge bundles Monaco Editor locally. Editor features such as tabs, split panes, and fullscreen vary by tool.
- JSON Format, Code Diff, Scratch Pad, and Mermaid / Markdown can restore drafts from the current browser.

## Get started

| Version | How to open it |
| --- | --- |
| Web | Open the [online workbench](https://rongstudy.github.io/tools/). |
| Chrome extension | Load the unpacked extension in Chrome, then click its toolbar icon. |
| Standalone launcher | Run the executable for your OS and CPU architecture, then open the local address it prints. |

Forge supports current desktop browsers. The Mermaid renderer requires Safari **17.4** or later. On tablets, the workbench requires a viewport at least **901 px** wide. Phones show a message directing users to a desktop browser.

### Download builds

Open a successful `main` run and download the package you need from its **Artifacts** section. [GitHub Actions](https://github.com/RongStudy/tools/actions/workflows/deploy.yml)

| Artifact | Contents |
| --- | --- |
| `chrome-extension` | Chrome extension ZIP |
| `forge-darwin-arm64` | macOS Apple Silicon executable |
| `forge-darwin-amd64` | macOS Intel executable |
| `forge-windows-amd64` | Windows x64 executable |
| `forge-windows-arm64` | Windows ARM64 executable |
| `forge-linux-amd64` | Linux x64 executable |

GitHub Actions publishes build artifacts for pushes to `main`. Compiled packages on a Release page are uploaded separately. The **Source code** archives on that page contain the repository source.

### Install the Chrome extension

1. Download and extract the extension artifact, or run `npm run build:chrome` from the repository root.
2. Locate the directory containing `manifest.json`, `background.js`, and `index.html`. If the artifact contains a nested `chrome-extension.zip`, extract that archive too.
3. Open `chrome://extensions/` and enable **Developer mode**.
4. Select **Load unpacked**, then select the directory from step 2. For a local build, select `dist/chrome`.
5. Click the Forge icon in the Chrome toolbar to open the workbench in a new tab.

### Run the standalone launcher

Extract the executable for your platform. On Apple Silicon Macs, run the following commands.

```bash
chmod +x forge-darwin-arm64
./forge-darwin-arm64
```

On Windows x64, run this command in PowerShell.

```powershell
.\forge-windows-amd64.exe
```

Open the address printed in the terminal. The default is `http://127.0.0.1:8080/tools/`. The launcher listens on the loopback interface by default. Press `Ctrl+C` to stop it.

Use `-addr` to select a different port.

```bash
./forge-darwin-arm64 -addr 127.0.0.1:9090
```

The executable bundles the web app and runs on its own. Local tools work offline. Features that fetch external resources require a network connection. The macOS and Windows builds are unsigned.

## Drafts, local files, and network access

### Drafts and preferences

- In **Settings → Appearance**, select System, Dark, or Light. System is the default and follows changes to the browser's color preference.
- Autosave is on by default with a **two-day** retention period. In **Settings → Draft storage**, turn autosave off or set a retention period from **1 to 365 days**. Existing drafts keep their expiration when you turn autosave off.
- After you select **Save draft settings**, the new retention period applies on the next autosave. Each save resets the expiry. The browser removes expired drafts when Forge next reads them.
- Autosave covers JSON Format, Code Diff, Scratch Pad, and Mermaid / Markdown.
- Forge tries localStorage first. If a draft exceeds the quota, Forge stores it in IndexedDB and keeps a small reference in localStorage. Older versions cannot read these drafts. Back up any unsaved edits before refreshing older tabs.
- If the saved draft cannot be read, choose **Use without saving**. Temporary mode leaves that draft untouched, does not sync with other tabs, and does not store file handles. Export or copy your edits before reloading to retry recovery.
- If another tab clears a draft while you have unsaved edits, those edits stay in this tab. Autosave pauses until you edit again.
- If saving fails, export or copy your edits before leaving. Imported file contents and changes to those files stay out of both draft stores.
- Saved drafts sync between tabs for the same tool within the same browser and site. Forge checks for the latest saved version when you return to a tab and preserves any pending edits in that tab.
- Use **Clear saved draft** in the tool's options menu to remove its saved draft. The current editor contents stay open. With autosave enabled, your next edit starts a new draft.
- Drafts, language, theme, and navigation order are stored in the current browser. A different browser, hostname, or port uses separate storage. Clearing site data deletes drafts.
- JSON Format saves the input, selected operation, and document settings. It recomputes the output and errors when you reopen a JSON tab. Older drafts without an operation reopen with Format.

### Folder Workspace

Open **Folder Workspace** from Home, select **Folders** in the toolbar, or use tool search. Choose a local folder and select a UTF-8 text file from the tree. The workspace supports files up to **10 MB** and keeps edits in their own tabs while the page stays open.

- **Chrome and Edge** can request permission to write back to original files over HTTPS or on a loopback address. Before saving, Forge checks whether the file changed on disk. If it finds a conflict, it keeps your edits and asks you to reload the file.
- Browsers without folder access, including Chrome and Edge on plain LAN HTTP, import a folder snapshot. Reloading a file tab in this mode asks you to import the folder again. Download edited files as copies.
- Forge saves folder and tab metadata with draft autosave. With a supported folder handle and permission, it reopens tabs from disk on refresh. Otherwise, grant access again or reselect the folder. Closing or changing the workspace prompts you to handle unsaved edits.

### Individual files

Scratch Pad, Code Diff, and Mermaid / Markdown can load local text files. Scratch Pad and Mermaid / Markdown open loaded files in new tabs. The per-file import limits are 10 MB for Scratch Pad, 5 MB for each side of Code Diff, and 2 MB for Mermaid / Markdown. Browsers that grant file write access show an option to save to the original file.

- Writeback supports UTF-8 text and preserves a UTF-8 byte order mark (BOM).
- Forge checks for external changes before writing and stops the save if it finds a conflict.
- Imported file bodies and edits stay in the open page. With autosave enabled, Forge saves tab metadata and, where supported, a file handle. A restored tab reads the latest file from disk after permission is granted. Export or copy any legacy file drafts you want to keep before leaving the page.
- When returning to Forge or switching file tabs, a connected tab can flag changed or missing files. Use the tab's reload action to reread the file. If it is missing, you can copy or export the text still in the editor and select a replacement file.
- On plain LAN HTTP and browsers with standard file pickers, select the file again to get its latest content. A snapshot cannot detect changes or deletions on disk.

In Mermaid / Markdown, select or drop a local document to preview it. Export diagrams as SVG or PNG and Markdown as HTML. Embedded diagrams use their full height in both Markdown previews. Drag vertically to scroll the document or horizontally to pan a wide diagram.

Link to a heading such as `## Setup Guide` with `[Setup](#setup-guide)`. Repeated headings use suffixes such as `#setup-guide-1`. Both Markdown previews and exported HTML support these links, explicit HTML anchors, and `[Back to top](#)`.

### Network access

Forge processes text and generates or decodes QR codes in the browser. The build includes Monaco Editor and its language workers.

When you open a remote Lottie URL, the browser requests animation JSON from that address. The remote server must allow cross-origin requests (CORS). Remote images in Markdown and external assets referenced by Lottie animations may also trigger requests. For offline use, prepare these assets locally.

## Local development

### Requirements

- **Node.js 24.15+ in the 24.x LTS line** and **npm 12.2.3+ in the 12.x line** for dependencies, the development server, and frontend builds. CI uses Node.js 24 and npm 12.2.3.
- **Go 1.26+** for building or testing the standalone launcher. CI builds with Go 1.27.

```bash
git clone https://github.com/RongStudy/tools.git
cd tools
npm install --global npm@12.2.3
npm ci
npm run dev
```

The development server defaults to `http://localhost:3000/tools/`. Use the address printed in the terminal. Use `npm run dev:chrome` to develop against the Chrome target. To load an unpacked extension in Chrome, run the production build first.

### Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Web development server. |
| `npm run dev:chrome` | Start the Chrome target development server with hash routing. |
| `npm run build` or `npm run build:web` | Build the web app into `dist/web`. |
| `npm run build:chrome` | Build the Chrome extension into `dist/chrome`. |
| `npm run build:go` | Build the web app and produce all five standalone launchers in `dist/bin`. |
| `npm run build:go -- --target linux/amd64` | Build the web app and the launcher for the specified platform. |
| `npm run preview -- --outDir dist/web` | Serve a built web app for preview. Open the `/tools/` path on that server. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run the Vitest suite. |
| `npm run test:browser` | Build the Web and Chrome targets and run the browser suites. Install Chromium first with `npx playwright install chromium`. |
| `npm run test:watch` | Run Vitest in watch mode. |

Launcher build targets are `darwin/arm64`, `darwin/amd64`, `windows/amd64`, `windows/arm64`, and `linux/amd64`. The executable names match the artifact names, with `.exe` appended for Windows. [Go launcher documentation (简体中文)](go/README.md)

### Verify changes

For frontend changes, run these checks from the repository root.

```bash
npm run lint
npm test
npm run build:web
npm run build:chrome
```

For launcher changes, run these checks from `go/`.

```bash
gofmt -l .
go vet ./...
go test -race ./...
```

An empty `gofmt -l .` result confirms that the Go files are formatted. For changes affecting the embedded web app or launcher packaging, also run `npm run build:go` from the repository root.

The Folder Workspace browser regression checks scrolling, resizing, focus, and the number of rendered rows with 5,000 files. Run it with Chromium.

```bash
npx playwright install chromium
npm run test:browser:folder
```

### Maintain dependencies

ESLint uses the flat configuration in `eslint.config.js`. After updating dependencies, run the frontend checks and `npm audit --registry=https://registry.npmjs.org`.

- Vite resolves Monaco’s DOMPurify import to the top-level DOMPurify package. See `vite.config.ts`.
- KaTeX is pinned to `0.18.10`. Check compatibility with `marked-katex-extension` when updating it.
- The `allowScripts` entry in `package.json` blocks fsevents install scripts.

## Build and deployment

Web and Chrome share the same pages, components, tool registry, and tests. Vite selects the platform adapter and Monaco setup at build time through the `@platform` and `@monaco-setup` aliases. The Go launcher embeds the Web build.

| Setting | Web | Chrome extension |
| --- | --- | --- |
| Vite mode | `web` | `chrome` |
| Asset base | `/tools/` | `./` |
| Router | `BrowserRouter` | `HashRouter` |
| Output directory | `dist/web` | `dist/chrome` |
| Extension assets | — | `manifest.json`, `background.js`, `icon.png` |
| Monaco | Local ESM and language workers | Local ESM and language workers |

- The Web build generates an `index.html` for each route in `src/tools/catalog.json`. This supports direct links and page refreshes on GitHub Pages. Serve it under `/tools/` to match the asset base and router prefix.
- Chrome uses Manifest V3. The build copies the extension files and sets the manifest version from `package.json`.
- The Go build copies `dist/web` into the embed directory and cross-compiles with `CGO_ENABLED=0`. The repository tracks the embed directory placeholder. Generated snapshots and build output are Git-ignored.
- The workflow runs frontend checks, Chrome builds, and Go checks on pull requests to `main`. It also builds the Linux standalone executable and checks that it serves the embedded Web entry page. Pushes to `main` also deploy to GitHub Pages and publish Chrome and Go build artifacts. [Deployment workflow](.github/workflows/deploy.yml)

## Project layout

```text
.
├── .github/workflows/deploy.yml  # Pages deployment, Chrome builds, and Go builds
├── chrome/                     # Extension manifest, background script, and icon
├── go/                         # Standalone Go launcher and HTTP tests
│   ├── cmd/forge/               # Command-line entry point
│   └── internal/                # Server, static files, and embed directory
├── prompts/                     # AI prompts for implementation and code review
├── scripts/build-go.mjs         # Frontend embedding and cross-compilation
├── src/
│   ├── assets/                  # Tool icons and Lottie examples
│   ├── components/              # Navigation, settings, editors, and file controls
│   ├── hooks/                   # Editors, drafts, files, and pane layouts
│   ├── locales/                 # English interface strings
│   ├── monaco/                  # Local editor, languages, and schemas
│   ├── pages/                   # Home and tool pages
│   ├── platform/                # Web and Chrome routing adapters
│   ├── tools/                   # Tool catalog and registry
│   ├── utils/                   # Formatting, rendering, storage, and file handling
│   └── workers/                 # JSON, regex, and QR code workers
├── dist/                        # Generated web, chrome, and bin directories
├── doc/                         # Project documentation
│   └── DESIGN.md                # UI design guide
├── LICENSE                      # MIT license
├── package.json                 # Dependencies and scripts
└── vite.config.ts               # Build targets and test configuration
```

## Contributing

For bug reports, include how you run Forge (Web, Chrome extension, or standalone), your browser version, steps to reproduce, and a sample with sensitive data removed. [GitHub Issues](https://github.com/RongStudy/tools/issues)

To add a tool page:

1. Add the page and styles in `src/pages/`. Follow the [UI design guide](doc/DESIGN.md).
2. Register a unique route, navigation label, and icon in `src/tools/catalog.json`. Set `homeCard` for a Home card and `monaco` for a Monaco editor page.
3. Bind the lazy-loaded page to the same tool ID in `src/tools/registry.tsx`. If it uses Monaco, register the language group there too.
4. Reuse shared UI such as `ToolLayout`, `editor-panel`, `panel-header`, `panel-actions`, and `btn`.
5. Localize UI strings through `src/i18n.ts` and add the English translations to `src/locales/en.json`.
6. Test the new behavior and verify both frontend builds. Run the launcher checks if your change affects Go.

## Tech stack

React 19, TypeScript, Vite, React Router, Monaco Editor, Mermaid, Marked, KaTeX, Lottie, and Vitest. The standalone launcher uses the Go standard library.

## License

Forge is released under the MIT License. [License and copyright](LICENSE)
