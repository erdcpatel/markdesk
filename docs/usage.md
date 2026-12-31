# Usage & Features Guide

A complete reference for MarkDesk's CLI, workspace management, search, Markdown syntax, keyboard shortcuts, PWA support, and security model.

## CLI Reference

Both `markdesk` and the alias `md-reader` invoke the same CLI:

```bash
markdesk [OPTIONS]
```

| Flag | Description |
|---|---|
| `--demo` | Launch a temporary showcase workspace demonstrating all features (cleaned up on exit) |
| `--docs PATH` | Initial Markdown documentation folder (defaults to current directory) |
| `--host HOST` | Host to bind (default: `127.0.0.1`) |
| `--port PORT` | Port to bind (default: `8765`) |
| `--no-browser` | Do not automatically open the browser |
| `--no-search` | Disable SQLite FTS5 indexing and use live file-scan |
| `--version` | Print installed `markdesk` version |

---

## Workspaces (Single & Multi-Folder)

Click the **Workspace** button in the top-right header to manage folders:

- **Single folder (default):** Flat Explorer tree with no extra root headers.
- **Add multiple folders:** Click **Add** (native OS picker) or **Paste path... → + Add** to mount additional folders alongside the active one. Clicking **`+`** next to any saved workspace also mounts it in one click.
- **Cross-folder search & browsing:** When 2+ folders are active, the Explorer groups them under collapsible root headers (each with hover `+` to create a file inside that root and `×` to unmount without deleting from disk), and `⌘K` search merges BM25-ranked results across all active folders with folder badges.
- **Overlapping folder protection:** MarkDesk rejects adding a folder that is a parent or child of an already active root to prevent duplicate entries and watcher events.
- **Automatic persistence:** Your active folder selection(s), open tabs, active tab, sidebar collapse state, reading width, and TOC settings are saved in `localStorage` and restored on reload/restart *(automatically skipped in `--demo` mode)*.
- **Workspace cleanup:** Use **Filter workspaces...** (shown when 4+ workspaces are saved) or **Clear inactive** to tidy your saved list.

---

## Search & Navigation

- **`⌘K` / `Ctrl+K` Command Palette:** Instant BM25-ranked full-text search with safe `<mark>` highlighting, heading context, line numbers, prefix matching, and jump-to-match pulse highlighting inside the opened document. Also includes quick-open for recent files.
- **Sidebar File Filter:** Instant client-side `Filter files...` matching file and folder names (auto-expands matching parents). Folders containing no `.md` files are hidden automatically.
- **Sidebar Sort & Dates:** Cycle between **Name (A–Z)**, **Modified (newest)**, and **Created (newest)**. Hover any row to view full name + Created/Modified timestamps; toggle the **Clock** icon to show compact right-aligned created dates.
- **Back / Forward History:** Use the **`←` / `→`** buttons next to breadcrumbs (or `⌘[` / `⌘]` on macOS, `Alt+←` / `Alt+→` on Windows/Linux) to step back through jumped docs with exact scroll restoration.

---

## Reader & Editor Features

- **Reading Width Toggle:** Cycle between **Standard** (`896px`), **Wide** (`1152px`), and **Full** width from the document meta strip.
- **Export Menu (`Export ▾`):** **Copy Markdown**, **Print / Save PDF** (`@media print` styles), and **Copy relative path**.
- **On This Page (TOC):** Drag the left edge to resize (`200px–460px`, double-click to reset), toggle heading text wrapping, or collapse it and reopen via **Outline**.
- **Heading Anchors:** Hover `h1`–`h3` headings to jump and copy `#slug`.
- **Fullscreen Code & Mermaid Views:** Expand any code block (font-size zoom `11px–22px`, Copy, `Esc`) or Mermaid diagram (theme-aware white/dark card, zoom `50%–300%`, `Ctrl`/`Cmd` + wheel, scrollable canvas).
- **Rich Markdown Support:**
  - GitHub Flavored Markdown (`remark-gfm`: tables, task lists, strikethrough, autolinks)
  - Callout blocks: `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`
  - Extended task markers: `[!]` (important), `[?]` (question), `[/]` (in progress), `[-]` (cancelled)
  - LaTeX math (`remark-math` + `rehype-katex`)
  - Syntax highlighting (`rehype-highlight`) with copy button
  - Relative `.md` links and local images (resolved per owning root in multi-folder mode)
- **Split-View Editing:** Bundled offline Monaco Editor synced to Light/Dark mode, `⌘S` save, dirty-tab indicators, `beforeunload` warning, and an in-app confirmation modal when closing tabs with unsaved changes.
- **Tab Management:** Hover tooltips showing full paths, automatic `· folder` disambiguation for duplicate filenames, middle-click to close, and `...` menu for **Close others** / **Close all**.
- **Live Auto-Sync (`watchdog` + SSE):** External changes (VS Code, Finder, Explorer, `git pull`) refresh the sidebar, search index, and open clean tabs automatically. Dirty tabs show a warning toast instead of overwriting unsaved edits.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `⌘K` / `Ctrl+K` | Open Command Palette / Instant Search |
| `⌘E` / `Ctrl+E` | Toggle Reader / Edit mode |
| `⌘S` / `Ctrl+S` | Save current file (in Edit mode) |
| `⌘[` / `Alt+←` | Navigate back (with scroll restoration) |
| `⌘]` / `Alt+→` | Navigate forward |
| `↑` / `↓` / `↵` | Navigate & open Command Palette results |
| `+` / `-` / `0` | Zoom in / out / reset in fullscreen code & Mermaid viewers |
| `ESC` | Close Command Palette, popovers, modals, or fullscreen views |

---

## Install as a Desktop App (PWA)

MarkDesk ships a Web App Manifest, PNG icons (`192×192`, `512×512`, `apple-touch-icon`), and a service worker on the production server (`http://127.0.0.1:8765`):

- **Chrome / Edge:** Click the install icon in the address bar (or **⋮ → Cast, save, and share → Install MarkDesk**).
- **Safari (macOS):** **File → Add to Dock…**

*(The local Python server still needs to be running when using the installed app window.)*

---

## Security

- **Strict path containment:** All file, CRUD, and asset endpoints enforce containment inside active workspace roots via `os.path.realpath`, `os.path.normcase`, and `os.path.commonpath`.
- **Safe rendering:** `react-markdown` escapes raw HTML by default (`rehype-raw` is not used), search snippets render via React `<mark>` nodes (no raw HTML injection), and Mermaid runs with `securityLevel: 'strict'` and `suppressErrorRendering: true`.
- **CORS:** Restricted to `localhost` / `127.0.0.1` (`5178`, `8765`) by default; override via `CORS_ORIGINS`.

---

## Project Structure

```text
markdesk/
├── pyproject.toml           # PyPI package config (bundles frontend/dist)
├── run.py                   # Cross-platform launcher (client & --dev modes)
├── src/markdesk/            # Python package, FastAPI app, CLI & demo_docs
├── backend/                 # Compatibility shims, sample docs & pytest suite
├── frontend/                # React 19 + Vite 8 + Tailwind 4 UI & committed dist/
├── docs/                    # Installation & usage guides
├── scripts/                 # control.sh / control.ps1 helpers
└── .github/workflows/       # CI (pytest + Vite build) & PyPI Trusted Publishing
```
