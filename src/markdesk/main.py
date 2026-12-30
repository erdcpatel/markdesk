import asyncio
import json
import os
import platform
import re
import shutil
import subprocess
import threading
import time
from typing import List, Optional

from contextlib import asynccontextmanager
from dataclasses import dataclass
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Configure docs root via MARKDOWN_ROOT or DOCS_DIR; default to local ./docs
_env_docs = os.environ.get("MARKDOWN_ROOT") or os.environ.get("DOCS_DIR")
if _env_docs:
    DOCS_DIR = os.path.abspath(_env_docs)
else:
    DOCS_DIR = os.path.abspath("docs")
    os.makedirs(DOCS_DIR, exist_ok=True)

DOCS_DIR_CANONICAL = os.path.normcase(os.path.realpath(DOCS_DIR))

# Enable SQLite FTS5 search index by default (set ENABLE_SEARCH=0 to disable)
SEARCH_ENABLED = str(os.environ.get("ENABLE_SEARCH", "1")).lower() in ("1", "true", "yes")


@dataclass
class RootContext:
    path: str
    canonical: str
    name: str
    searcher: Optional[object] = None
    watcher: Optional[object] = None


_roots_lock = threading.RLock()
_roots: List[RootContext] = []

# Backward-compatible aliases kept synced to the primary active root (_roots[0])
searcher = None
watcher = None
_main_loop: Optional[asyncio.AbstractEventLoop] = None
_event_subscribers: List[asyncio.Queue] = []
_subscribers_lock = threading.Lock()


def _broadcast_event(event_type: str, path: str = "", root_path: str = "") -> None:
    """Thread-safe broadcast to all connected SSE clients."""
    payload = {
        "type": event_type,
        "path": path,
        "root_path": root_path,
        "timestamp": time.time(),
    }
    with _subscribers_lock:
        queues = list(_event_subscribers)
    if not queues:
        return
    loop = _main_loop
    for q in queues:
        try:
            if loop and not loop.is_closed():
                loop.call_soon_threadsafe(q.put_nowait, payload)
        except Exception:
            pass


def _sync_primary_aliases() -> None:
    global DOCS_DIR, DOCS_DIR_CANONICAL, searcher, watcher
    if _roots:
        primary = _roots[0]
        DOCS_DIR = primary.path
        DOCS_DIR_CANONICAL = primary.canonical
        searcher = primary.searcher
        watcher = primary.watcher
    else:
        searcher = None
        watcher = None


def _init_root_searcher(root_path: str) -> Optional[object]:
    if not SEARCH_ENABLED:
        return None
    try:
        try:
            from .search_index import create_index_for_docs_root
        except Exception:
            from search_index import create_index_for_docs_root

        idx = create_index_for_docs_root(root_path)
        if idx and idx.available:
            threading.Thread(target=lambda: idx.build_index(root_path), daemon=True).start()
            return idx
        print(f"Search indexer not available for {root_path}; falling back to file-scan search.")
    except Exception as e:
        print(f"Could not initialize search_index for {root_path}:", e)
    return None


def _start_root_watcher(ctx: RootContext) -> None:
    if not (SEARCH_ENABLED and ctx.searcher and getattr(ctx.searcher, "available", False)):
        return
    try:
        try:
            from .watcher import MarkdownWatcher
        except Exception:
            from watcher import MarkdownWatcher

        def _on_root_event(event_type: str, changed_path: str) -> None:
            _broadcast_event(event_type, changed_path, root_path=ctx.path)

        w = MarkdownWatcher(ctx.path, ctx.searcher, on_event=_on_root_event)
        if w.start():
            ctx.watcher = w
            print(f"MarkdownWatcher active on {ctx.path}")
    except Exception as e:
        print(f"Could not start MarkdownWatcher for {ctx.path}:", e)


def _stop_root_watcher(ctx: RootContext) -> None:
    if ctx.watcher:
        try:
            ctx.watcher.stop()
        except Exception:
            pass
        ctx.watcher = None


def _create_root_context(raw_path: str, start_watcher_now: bool = False) -> RootContext:
    real_path = os.path.realpath(raw_path)
    canonical = os.path.normcase(os.path.normpath(real_path))
    name = os.path.basename(real_path) or real_path
    ctx = RootContext(
        path=real_path,
        canonical=canonical,
        name=name,
        searcher=_init_root_searcher(real_path),
    )
    if start_watcher_now:
        _start_root_watcher(ctx)
    return ctx


def _serialize_root(ctx: RootContext) -> dict:
    idx_stats = (
        ctx.searcher.stats()
        if ctx.searcher
        else {"available": False, "indexed_files": 0, "last_indexed_at": None}
    )
    return {
        "path": ctx.path,
        "name": ctx.name,
        "fts5_available": idx_stats["available"],
        "watcher_active": bool(ctx.watcher and ctx.watcher.active),
        "indexed_files": idx_stats["indexed_files"],
        "last_indexed_at": idx_stats["last_indexed_at"],
    }


def _find_owner_root(candidate_norm: str) -> Optional[RootContext]:
    with _roots_lock:
        for ctx in _roots:
            try:
                if os.path.commonpath([ctx.canonical, candidate_norm]) == ctx.canonical:
                    return ctx
            except ValueError:
                continue
    return None


def _validate_readable_dir(raw: str) -> str:
    cleaned = (raw or "").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Folder path is required")
    candidate = os.path.abspath(os.path.expanduser(cleaned))
    if not os.path.exists(candidate):
        raise HTTPException(status_code=404, detail="Folder does not exist")
    if not os.path.isdir(candidate):
        raise HTTPException(status_code=400, detail="Path is not a directory")
    try:
        with os.scandir(candidate):
            pass
    except PermissionError:
        detail = (
            f"Permission denied accessing '{candidate}'. "
            "On macOS, grant access to your terminal app in System Settings → Privacy & Security → Files and Folders."
        )
        raise HTTPException(status_code=403, detail=detail)
    return os.path.realpath(candidate)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _main_loop
    _main_loop = asyncio.get_running_loop()
    with _roots_lock:
        for ctx in _roots:
            if ctx.watcher is None:
                _start_root_watcher(ctx)
        _sync_primary_aliases()
    yield
    with _roots_lock:
        for ctx in _roots:
            _stop_root_watcher(ctx)
        _sync_primary_aliases()


from markdesk import __version__

app = FastAPI(title="MarkDesk API", version=__version__, lifespan=lifespan)

# Tighten CORS origins (override with comma-separated CORS_ORIGINS if needed)
_cors_env = os.environ.get(
    "CORS_ORIGINS",
    "http://localhost:5178,http://127.0.0.1:5178,http://localhost:8765,http://127.0.0.1:8765",
)
ALLOWED_ORIGINS = [origin.strip() for origin in _cors_env.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Initialize primary docs root
with _roots_lock:
    _roots.append(_create_root_context(DOCS_DIR, start_watcher_now=False))
    _sync_primary_aliases()

_IGNORE_DIRS = {"venv", ".venv", "__pycache__", "node_modules", "dist", "build", ".git"}
_ALLOWED_ASSET_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+(.+?)\s*$")
_TOKEN_RE = re.compile(r"[A-Za-z0-9_]+")


class FileContent(BaseModel):
    path: str
    content: str


class CreateEntryRequest(BaseModel):
    path: str
    type: str = "file"  # "file" or "directory"
    content: Optional[str] = None
    root: Optional[str] = None


class RenameEntryRequest(BaseModel):
    old_path: str
    new_name: str


class WorkspaceRequest(BaseModel):
    path: str


def _resolve_with_owner(path: Optional[str], base_root: Optional[str] = None) -> tuple[str, RootContext]:
    """Resolve a path and enforce strict containment inside an active root."""
    with _roots_lock:
        if not _roots:
            raise HTTPException(status_code=500, detail="No active workspace root")
        target_base = _roots[0]
        if base_root:
            base_norm = os.path.normcase(os.path.normpath(os.path.realpath(base_root)))
            matched_base = _find_owner_root(base_norm)
            if not matched_base:
                raise HTTPException(status_code=403, detail="Access outside active workspace roots is forbidden")
            target_base = matched_base

    if not path:
        return target_base.path, target_base

    if os.path.isabs(path):
        candidate = os.path.realpath(path)
    else:
        candidate = os.path.realpath(os.path.join(target_base.path, path))

    candidate_norm = os.path.normcase(os.path.normpath(candidate))
    owner = _find_owner_root(candidate_norm)
    if not owner:
        raise HTTPException(status_code=403, detail="Access outside active workspace roots is forbidden")

    return candidate, owner


def resolve_path(path: Optional[str]) -> str:
    """Resolve a path and enforce strict containment inside any active root."""
    resolved, _ = _resolve_with_owner(path)
    return resolved


def _file_metadata(file_path: str, content: str, owner: Optional[RootContext] = None) -> dict:
    stat = os.stat(file_path)
    words = len(content.split())
    reading_time_min = max(1, round(words / 200)) if words else 1
    root_path = owner.path if owner else os.path.realpath(DOCS_DIR)
    root_name = owner.name if owner else os.path.basename(root_path)
    rel_path = os.path.relpath(file_path, root_path)
    return {
        "name": os.path.basename(file_path),
        "path": file_path,
        "relative_path": rel_path,
        "root_path": root_path,
        "root_name": root_name,
        "size": stat.st_size,
        "modified_at": stat.st_mtime,
        "word_count": words,
        "reading_time_min": reading_time_min,
    }


def _entry_timestamps(entry: os.DirEntry) -> dict:
    try:
        st = entry.stat()
        created = getattr(st, "st_birthtime", None)
        if created is None:
            created = st.st_ctime
        return {"created_at": created, "modified_at": st.st_mtime}
    except OSError:
        return {"created_at": None, "modified_at": None}


def get_directory_structure(rootdir: str, base_root: Optional[str] = None) -> List[dict]:
    """Nested folder structure containing only .md files and non-empty folders."""
    rel_base = os.path.realpath(base_root or rootdir)
    structure: List[dict] = []
    try:
        entries = sorted(os.scandir(rootdir), key=lambda e: (not e.is_dir(), e.name.lower()))
        for entry in entries:
            if entry.name.startswith(".") or entry.name in _IGNORE_DIRS:
                continue

            if entry.is_dir():
                children = get_directory_structure(entry.path, base_root=rel_base)
                if children:
                    structure.append(
                        {
                            "name": entry.name,
                            "path": entry.path,
                            "relative_path": os.path.relpath(entry.path, rel_base),
                            "root_path": rel_base,
                            "type": "directory",
                            **_entry_timestamps(entry),
                            "children": children,
                        }
                    )
            elif entry.name.lower().endswith(".md"):
                structure.append(
                    {
                        "name": entry.name,
                        "path": entry.path,
                        "relative_path": os.path.relpath(entry.path, rel_base),
                        "root_path": rel_base,
                        "type": "file",
                        **_entry_timestamps(entry),
                    }
                )
    except PermissionError:
        pass
    return structure


def search_markdown_files(root_dir: str, query: str, limit: int = 50) -> List[dict]:
    """Fallback file-scan search returning the same schema as SearchIndex.search."""
    results: List[dict] = []
    q = query.strip().lower()
    terms = list(dict.fromkeys(_TOKEN_RE.findall(q))) or [q]

    for root, dirs, files in os.walk(root_dir):
        dirs[:] = [d for d in dirs if not (d.startswith(".") or d in _IGNORE_DIRS)]

        for file in files:
            if not file.lower().endswith(".md"):
                continue
            file_path = os.path.join(root, file)
            try:
                current_heading: Optional[str] = None
                with open(file_path, "r", encoding="utf-8") as f:
                    for i, line in enumerate(f):
                        h_match = _HEADING_RE.match(line)
                        if h_match:
                            current_heading = h_match.group(1).strip()

                        if q in line.lower() or all(t in line.lower() for t in terms):
                            snippet = line.strip()
                            if len(snippet) > 180:
                                snippet = snippet[:177].rstrip() + "..."
                            results.append(
                                {
                                    "path": os.path.abspath(file_path),
                                    "name": file,
                                    "line": i + 1,
                                    "heading": current_heading,
                                    "snippet": snippet,
                                    "highlights": terms,
                                    "score": 1.0,
                                    "source": "scan",
                                }
                            )
                            break
                if len(results) >= limit:
                    return results
            except Exception as e:
                print(f"Error searching file {file_path}: {e}")
    return results


@app.get("/api/status")
def get_status():
    """Expose active workspace root(s) and search engine health for the UI."""
    with _roots_lock:
        serialized = [_serialize_root(ctx) for ctx in _roots]
        primary_path = _roots[0].path if _roots else os.path.realpath(DOCS_DIR)
        total_indexed = sum(r["indexed_files"] for r in serialized)
        any_fts5 = any(r["fts5_available"] for r in serialized)
        any_watcher = any(r["watcher_active"] for r in serialized)
        latest_indexed = max(
            (r["last_indexed_at"] for r in serialized if r["last_indexed_at"] is not None),
            default=None,
        )
    return {
        "docs_root": primary_path,
        "roots": serialized,
        "root_count": len(serialized),
        "demo_mode": str(os.environ.get("MARKDESK_DEMO", "0")).lower() in ("1", "true", "yes"),
        "search_enabled": SEARCH_ENABLED,
        "fts5_available": any_fts5,
        "watcher_active": any_watcher,
        "indexed_files": total_indexed,
        "last_indexed_at": latest_indexed,
    }


@app.get("/api/workspaces")
def list_workspaces():
    """List currently active (mounted) workspace roots."""
    with _roots_lock:
        serialized = [_serialize_root(ctx) for ctx in _roots]
        primary_path = _roots[0].path if _roots else None
    return {"primary": primary_path, "roots": serialized}


@app.post("/api/workspace")
def switch_workspace(req: WorkspaceRequest):
    """Switch active docs root to a single local folder (Windows/macOS safe)."""
    real_path = _validate_readable_dir(req.path)

    with _roots_lock:
        for old_ctx in _roots:
            _stop_root_watcher(old_ctx)
        _roots.clear()
        new_ctx = _create_root_context(real_path, start_watcher_now=True)
        _roots.append(new_ctx)
        _sync_primary_aliases()
        serialized = [_serialize_root(new_ctx)]

    _broadcast_event("tree_changed", real_path, root_path=real_path)
    return {
        "status": "success",
        "docs_root": real_path,
        "roots": serialized,
        "fts5_available": serialized[0]["fts5_available"],
        "watcher_active": serialized[0]["watcher_active"],
    }


@app.post("/api/workspace/add")
def add_workspace_root(req: WorkspaceRequest):
    """Mount an additional active folder alongside existing roots."""
    real_path = _validate_readable_dir(req.path)
    cand_norm = os.path.normcase(os.path.normpath(real_path))

    with _roots_lock:
        for existing in _roots:
            if existing.canonical == cand_norm:
                return {
                    "status": "already_active",
                    "docs_root": _roots[0].path,
                    "roots": [_serialize_root(r) for r in _roots],
                }
            try:
                common = os.path.commonpath([existing.canonical, cand_norm])
                if common == existing.canonical:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Folder is already inside active root '{existing.name}'.",
                    )
                if common == cand_norm:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Folder contains already active root '{existing.name}'. Remove '{existing.name}' first to avoid duplicates.",
                    )
            except ValueError:
                continue

        new_ctx = _create_root_context(real_path, start_watcher_now=True)
        _roots.append(new_ctx)
        _sync_primary_aliases()
        serialized = [_serialize_root(r) for r in _roots]
        primary_path = _roots[0].path

    _broadcast_event("tree_changed", real_path, root_path=real_path)
    return {
        "status": "success",
        "docs_root": primary_path,
        "added": _serialize_root(new_ctx),
        "roots": serialized,
    }


@app.post("/api/workspace/remove")
def remove_workspace_root(req: WorkspaceRequest):
    """Unmount an active folder (cannot remove the last remaining root)."""
    cleaned = (req.path or "").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Folder path is required")
    cand_norm = os.path.normcase(os.path.normpath(os.path.realpath(os.path.expanduser(cleaned))))

    with _roots_lock:
        target_idx = next((i for i, r in enumerate(_roots) if r.canonical == cand_norm), None)
        if target_idx is None:
            raise HTTPException(status_code=404, detail="Folder is not currently active")
        if len(_roots) <= 1:
            raise HTTPException(status_code=400, detail="Cannot remove the last active folder")

        removed = _roots.pop(target_idx)
        _stop_root_watcher(removed)
        _sync_primary_aliases()
        serialized = [_serialize_root(r) for r in _roots]
        primary_path = _roots[0].path

    _broadcast_event("tree_changed", removed.path, root_path=removed.path)
    return {
        "status": "success",
        "removed": removed.path,
        "docs_root": primary_path,
        "roots": serialized,
    }


def _open_native_folder_picker() -> Optional[str]:
    """Open native OS folder dialog (Finder on macOS, Explorer on Windows)."""
    system = platform.system()
    if system == "Darwin":
        script = 'POSIX path of (choose folder with prompt "Select Markdown Docs Folder")'
        res = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, check=False)
        if res.returncode != 0:
            return None
        return res.stdout.strip() or None
    if system == "Windows":
        ps_script = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "$d = New-Object System.Windows.Forms.OpenFileDialog; "
            "$d.Title = 'Select Markdown Docs Folder'; "
            "$d.Filter = 'Folders|*.none'; "
            "$d.CheckFileExists = $false; "
            "$d.CheckPathExists = $true; "
            "$d.ValidateNames = $false; "
            "$d.DereferenceLinks = $true; "
            "$d.FileName = 'Select Folder'; "
            "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { "
            "Write-Output ([System.IO.Path]::GetDirectoryName($d.FileName)) "
            "}"
        )
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            return None
        return res.stdout.strip() or None
    if shutil.which("zenity"):
        res = subprocess.run(
            ["zenity", "--file-selection", "--directory", "--title=Select Markdown Docs Folder"],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            return None
        return res.stdout.strip() or None
    raise HTTPException(
        status_code=501,
        detail="Native folder picker is unavailable on this OS. Please enter the folder path manually.",
    )


@app.post("/api/workspace/pick")
def pick_workspace_folder():
    """Launch the native OS folder browser and return the chosen path."""
    selected = _open_native_folder_picker()
    if not selected:
        return {"status": "cancelled", "path": None}
    return {"status": "selected", "path": selected}


@app.post("/api/reindex")
def reindex():
    """Rebuild FTS5 search indexes for all active workspace roots."""
    with _roots_lock:
        active_roots = list(_roots)

    if not SEARCH_ENABLED:
        return {"status": "skipped", "detail": "FTS5 search index is not enabled."}

    total_files = 0
    rebuilt = 0
    for ctx in active_roots:
        if ctx.searcher and getattr(ctx.searcher, "available", False):
            if ctx.searcher.build_index(ctx.path):
                rebuilt += 1
                total_files += ctx.searcher.stats()["indexed_files"]

    if rebuilt == 0:
        return {"status": "skipped", "detail": "FTS5 search index is not available."}
    return {
        "status": "success",
        "available": True,
        "indexed_files": total_files,
        "rebuilt_roots": rebuilt,
        "last_indexed_at": time.time(),
    }


@app.get("/api/tree")
def get_tree(path: Optional[str] = None):
    """Return directory structure.

    - Single active root (or explicit `path`): returns its children directly.
    - Multiple active roots: returns top-level root nodes wrapping each folder.
    """
    if path:
        root, owner = _resolve_with_owner(path)
        if not os.path.exists(root):
            raise HTTPException(status_code=404, detail="Root path not found")
        return get_directory_structure(root, base_root=owner.path)

    with _roots_lock:
        active_roots = list(_roots)

    if len(active_roots) == 1:
        only = active_roots[0]
        if not os.path.exists(only.path):
            raise HTTPException(status_code=404, detail="Root path not found")
        return get_directory_structure(only.path, base_root=only.path)

    grouped: List[dict] = []
    for ctx in active_roots:
        if not os.path.exists(ctx.path):
            continue
        try:
            st = os.stat(ctx.path)
            created = getattr(st, "st_birthtime", None)
            if created is None:
                created = st.st_ctime
            modified = st.st_mtime
        except OSError:
            created, modified = None, None
        grouped.append(
            {
                "name": ctx.name,
                "path": ctx.path,
                "relative_path": "",
                "root_path": ctx.path,
                "type": "directory",
                "is_root": True,
                "created_at": created,
                "modified_at": modified,
                "children": get_directory_structure(ctx.path, base_root=ctx.path),
            }
        )
    return grouped


@app.get("/api/file")
def read_file(path: str):
    file_path, owner = _resolve_with_owner(path)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
        return {"content": content, **_file_metadata(file_path, content, owner=owner)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/file")
def save_file(file: FileContent):
    file_path, owner = _resolve_with_owner(file.path)
    try:
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(file.content)
        if SEARCH_ENABLED and owner.searcher and getattr(owner.searcher, "available", False):
            try:
                owner.searcher.update_file(file_path, os.path.basename(file_path), file.content)
            except Exception:
                pass
        return {"status": "success", **_file_metadata(file_path, file.content, owner=owner)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/asset")
def read_asset(path: str = Query(..., description="Path to an image asset within active roots")):
    asset_path = resolve_path(path)
    ext = os.path.splitext(asset_path)[1].lower()
    if ext not in _ALLOWED_ASSET_EXTS:
        raise HTTPException(status_code=403, detail="Unsupported asset type")
    if not os.path.exists(asset_path):
        raise HTTPException(status_code=404, detail="Asset not found")
    return FileResponse(asset_path)


@app.get("/api/search")
async def search(q: str, path: Optional[str] = None, limit: int = 50):
    """Search markdown files across all active roots (or scoped to `path`) using BM25 FTS5."""
    if not q or len(q.strip()) < 2:
        return []

    if path:
        search_root, owner = _resolve_with_owner(path)
        targets = [(owner, search_root)]
    else:
        with _roots_lock:
            targets = [(ctx, ctx.path) for ctx in _roots]

    combined: List[dict] = []
    for ctx, search_root in targets:
        root_results: List[dict] = []
        if SEARCH_ENABLED and ctx.searcher and getattr(ctx.searcher, "available", False):
            try:
                root_results = ctx.searcher.search(q, limit=limit, root_prefix=search_root)
            except Exception as e:
                print(f"Indexed search failed for {ctx.path}, falling back to file-scan:", e)
        if not root_results:
            root_results = search_markdown_files(search_root, q, limit=limit)
        for item in root_results:
            try:
                rel = os.path.relpath(item["path"], ctx.path)
            except ValueError:
                rel = item.get("name", "")
            combined.append(
                {
                    **item,
                    "root_path": ctx.path,
                    "root_name": ctx.name,
                    "relative_path": rel,
                }
            )

    combined.sort(key=lambda r: float(r.get("score") or 0.0), reverse=True)
    return combined[:limit]


def _validate_entry_name(name: str) -> str:
    cleaned = (name or "").strip()
    if not cleaned or cleaned in (".", ".."):
        raise HTTPException(status_code=400, detail="Invalid file or folder name")
    if "/" in cleaned or "\\" in cleaned or any(ch in cleaned for ch in '<>:"|?*'):
        raise HTTPException(status_code=400, detail="Name contains invalid path characters")
    return cleaned


@app.post("/api/create")
def create_entry(req: CreateEntryRequest):
    """Create a new markdown file or folder inside an active root."""
    entry_type = req.type.lower()
    if entry_type not in ("file", "directory"):
        raise HTTPException(status_code=400, detail="type must be 'file' or 'directory'")

    rel_or_abs = req.path.strip().replace("\\", "/")
    if entry_type == "file" and not rel_or_abs.lower().endswith(".md"):
        rel_or_abs = f"{rel_or_abs}.md"

    target, owner = _resolve_with_owner(rel_or_abs, base_root=req.root)
    if os.path.exists(target):
        raise HTTPException(status_code=409, detail="An entry with that name already exists")

    try:
        if entry_type == "directory":
            os.makedirs(target, exist_ok=False)
            _broadcast_event("tree_changed", target, root_path=owner.path)
            return {
                "status": "success",
                "type": "directory",
                "name": os.path.basename(target),
                "path": target,
                "root_path": owner.path,
                "root_name": owner.name,
                "relative_path": os.path.relpath(target, owner.path),
            }

        os.makedirs(os.path.dirname(target), exist_ok=True)
        title = os.path.splitext(os.path.basename(target))[0].replace("-", " ").replace("_", " ").title()
        content = req.content if req.content is not None else f"# {title}\n\n"
        with open(target, "w", encoding="utf-8") as f:
            f.write(content)
        if SEARCH_ENABLED and owner.searcher and getattr(owner.searcher, "available", False):
            try:
                owner.searcher.update_file(target, os.path.basename(target), content)
            except Exception:
                pass
        _broadcast_event("file_changed", target, root_path=owner.path)
        return {"status": "success", "type": "file", "content": content, **_file_metadata(target, content, owner=owner)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/rename")
def rename_entry(req: RenameEntryRequest):
    """Rename a file or folder inside an active root (cross-platform Windows/macOS safe)."""
    old_path, owner = _resolve_with_owner(req.old_path)
    if os.path.normcase(old_path) == owner.canonical:
        raise HTTPException(status_code=400, detail="Cannot rename workspace root")
    if not os.path.exists(old_path):
        raise HTTPException(status_code=404, detail="Entry not found")

    is_dir = os.path.isdir(old_path)
    new_name = _validate_entry_name(req.new_name)
    if not is_dir and not new_name.lower().endswith(".md"):
        new_name = f"{new_name}.md"

    new_path = resolve_path(os.path.join(os.path.dirname(old_path), new_name))
    if os.path.exists(new_path) and os.path.normcase(new_path) != os.path.normcase(old_path):
        raise HTTPException(status_code=409, detail="Target name already exists")

    try:
        os.rename(old_path, new_path)
        if SEARCH_ENABLED and owner.searcher and getattr(owner.searcher, "available", False):
            try:
                if is_dir:
                    owner.searcher.build_index(owner.path)
                else:
                    owner.searcher.remove_file(old_path)
                    with open(new_path, "r", encoding="utf-8") as f:
                        owner.searcher.update_file(new_path, os.path.basename(new_path), f.read())
            except Exception:
                pass
        _broadcast_event("tree_changed", new_path, root_path=owner.path)
        return {
            "status": "success",
            "old_path": old_path,
            "new_path": new_path,
            "name": os.path.basename(new_path),
            "root_path": owner.path,
            "root_name": owner.name,
            "relative_path": os.path.relpath(new_path, owner.path),
            "type": "directory" if is_dir else "file",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/file")
def delete_entry(path: str = Query(..., description="Path to file or folder inside active roots")):
    """Delete a file or folder inside an active root."""
    target, owner = _resolve_with_owner(path)
    if os.path.normcase(target) == owner.canonical:
        raise HTTPException(status_code=400, detail="Cannot delete workspace root")
    if not os.path.exists(target):
        raise HTTPException(status_code=404, detail="Entry not found")

    is_dir = os.path.isdir(target)
    try:
        if is_dir:
            shutil.rmtree(target)
        else:
            os.remove(target)
        if SEARCH_ENABLED and owner.searcher and getattr(owner.searcher, "available", False):
            try:
                if is_dir:
                    owner.searcher.build_index(owner.path)
                else:
                    owner.searcher.remove_file(target)
            except Exception:
                pass
        _broadcast_event("file_deleted", target, root_path=owner.path)
        return {"status": "success", "path": target, "root_path": owner.path, "type": "directory" if is_dir else "file"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/events")
async def stream_events(request: Request):
    """Server-Sent Events stream pushing live doc/tree updates to connected browsers."""
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    with _subscribers_lock:
        _event_subscribers.append(queue)

    async def event_generator():
        try:
            yield f"data: {json.dumps({'type': 'connected'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"data: {json.dumps(event)}\n\n"
                except asyncio.TimeoutError:
                    # Keep-alive comment
                    yield ": ping\n\n"
        finally:
            with _subscribers_lock:
                if queue in _event_subscribers:
                    _event_subscribers.remove(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


# Locate prebuilt UI: bundled wheel dist/ first, then repo-checkout frontend/dist/
_BUNDLED_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "dist"))
_CHECKOUT_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
_FRONTEND_DIST = _BUNDLED_DIST if os.path.isdir(_BUNDLED_DIST) else _CHECKOUT_DIST
if os.path.isdir(_FRONTEND_DIST):
    _assets_dir = os.path.join(_FRONTEND_DIST, "assets")
    if os.path.isdir(_assets_dir):
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        if full_path:
            candidate = os.path.realpath(os.path.join(_FRONTEND_DIST, full_path))
            dist_norm = os.path.normcase(os.path.realpath(_FRONTEND_DIST))
            cand_norm = os.path.normcase(candidate)
            try:
                if os.path.commonpath([dist_norm, cand_norm]) == dist_norm and os.path.isfile(candidate):
                    return FileResponse(candidate)
            except ValueError:
                pass
        return FileResponse(os.path.join(_FRONTEND_DIST, "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765)
