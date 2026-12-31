# Installation Guide

This guide covers every way to install, run, develop, and troubleshoot **MarkDesk**.

## Prerequisites

- **Python 3.13+** (SQLite compiled with FTS5 is recommended for instant search; MarkDesk automatically falls back to live file-scan if FTS5 is unavailable).
- **Node.js 22.12+ and npm** *(only required when developing or rebuilding the frontend from source)*.

---

## Install from PyPI (Recommended)

```bash
pip install markdesk
```

No Node.js or npm is required—the prebuilt web UI, offline Monaco editor, and demo docs are bundled directly inside the wheel.

### Upgrade an Existing Installation

```bash
pip install --upgrade markdesk
```

---

## Run Without Installing (`uvx`)

If you have [`uv`](https://docs.astral.sh/uv/) installed, run MarkDesk directly in an isolated environment:

```bash
# Try the interactive demo workspace
uvx markdesk --demo

# Open a local Markdown folder
uvx markdesk --docs /path/to/your/docs
```

---

## Run from a Git Checkout (Client / No Node.js Needed)

The prebuilt `frontend/dist/` bundle is committed to the repository, so you only need Python 3.13+:

```bash
git clone https://github.com/erdcpatel/markdesk.git
cd markdesk

# Install Python dependencies once
pip install -r backend/requirements.txt

# Start the app (serves API + prebuilt UI) and open your browser
python run.py

# Or open a specific folder
python run.py --docs /path/to/your/docs
```

You can also start FastAPI directly via Uvicorn:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
export MARKDOWN_ROOT=/path/to/your/docs  # Optional; defaults to backend/docs
uvicorn main:app --host 127.0.0.1 --port 8765
```

Open **`http://127.0.0.1:8765`** in your browser.

---

## Developer Setup (Backend + Frontend Hot Reload)

Run both FastAPI (`--reload` on port `8765`) and Vite dev server (port `5178`) together:

```bash
python run.py --dev
```

Or run them separately:

```bash
# Terminal 1: Backend API
cd backend
python3 -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8765

# Terminal 2: Frontend dev server
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5178`** during development (proxies `/api` to `127.0.0.1:8765`).

### Control Scripts

- **macOS / Linux:** `bash scripts/control.sh start:backend` / `start:frontend` / `status:backend` / `stop:backend`
- **Windows (PowerShell):** `scripts/control.ps1`

### Running Tests & Rebuilding Assets

```bash
# Backend syntax & tests
cd backend && python -m py_compile main.py search_index.py watcher.py && pytest -v

# Frontend production build (copies slim offline Monaco automatically via prebuild)
cd frontend && npm run build
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `MARKDOWN_ROOT` / `DOCS_DIR` | `./docs` | Initial documentation root directory |
| `ENABLE_SEARCH` | `1` | Set to `0` to disable SQLite FTS5 indexing and use live file-scan |
| `CORS_ORIGINS` | `localhost/127.0.0.1` (`5178`, `8765`) | Comma-separated list of allowed CORS origins |

The FTS5 index is stored at `<MARKDOWN_ROOT>/.search_index/search.db` and is safe to delete anytime—it rebuilds automatically on startup.

---

## Troubleshooting

### macOS: "Permission denied accessing `~/Downloads` or `~/Documents`"
macOS TCC restricts terminal apps from accessing protected folders by default. Grant access in:
**System Settings → Privacy & Security → Files and Folders** (enable your terminal app).

### Port `8765` Already in Use
Run on another port:

```bash
markdesk --port 8770
```

### Offline Edit Mode / Service Worker Cache
MarkDesk bundles a slim, Markdown-only copy of Monaco Editor inside `frontend/dist/monaco/vs`, so editing works fully offline with no external CDN requests. If you upgrade from an older PWA install, the service worker automatically purges stale caches on reload.
