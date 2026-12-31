import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { Toaster, toast } from 'sonner';
import {
  Edit3,
  Eye,
  Save,
  PanelLeftOpen,
  Search,
  Sun,
  Moon,
  FolderCog,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
  X,
  Check,
  Sparkles,
  Keyboard,
} from 'lucide-react';
import Sidebar from './components/Sidebar';
import TabBar from './components/TabBar';
import CodeEditor from './components/Editor';
import Preview from './components/Preview';
import CommandPalette from './components/CommandPalette';

import './index.css';

const STORAGE_KEYS = {
  docsRoot: 'docsRoot',
  workspaces: 'mdReader.workspaces',
  activeRoots: 'mdReader.activeRoots',
  theme: 'theme',
  openTabs: 'mdReader.openTabs',
  activeTab: 'mdReader.activeTab',
  recentFiles: 'mdReader.recentFiles',
  sidebarCollapsed: 'mdReader.sidebarCollapsed',
};

function saveActiveRoots(rootsList) {
  try {
    const paths = (rootsList || [])
      .map((r) => (typeof r === 'string' ? r : r?.path))
      .filter(Boolean);
    if (paths.length > 0) {
      localStorage.setItem(STORAGE_KEYS.activeRoots, JSON.stringify(paths));
    }
  } catch {
    // Ignore storage errors
  }
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function App() {
  const [tree, setTree] = useState([]);
  const [docsRoot, setDocsRoot] = useState(() => localStorage.getItem(STORAGE_KEYS.docsRoot) || '');
  const [docsRootInput, setDocsRootInput] = useState('');
  const [workspaces, setWorkspaces] = useState(() => loadJson(STORAGE_KEYS.workspaces, []));
  const [workspaceSearch, setWorkspaceSearch] = useState('');
  const [showRootPopover, setShowRootPopover] = useState(false);
  const [showManualPath, setShowManualPath] = useState(false);
  const [isPickingFolder, setIsPickingFolder] = useState(false);
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [recentFiles, setRecentFiles] = useState(() => loadJson(STORAGE_KEYS.recentFiles, []));
  const [pendingSearchMatch, setPendingSearchMatch] = useState(null);
  const [navHistory, setNavHistory] = useState({ entries: [], index: -1 });
  const [restoreScroll, setRestoreScroll] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1';
    } catch {
      return false;
    }
  });
  const [pendingClose, setPendingClose] = useState(null); // { mode: 'single' | 'others' | 'all', path?, count, label }
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [searchStatus, setSearchStatus] = useState(null);
  const [isReindexing, setIsReindexing] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
  });

  const popoverRef = useRef(null);
  const tabsRef = useRef(tabs);
  const sessionRestoredRef = useRef(false);
  const scrollGetterRef = useRef(null);
  const navHistoryRef = useRef(navHistory);
  const registerScrollGetter = useCallback((getter) => {
    scrollGetterRef.current = getter;
  }, []);

  useEffect(() => {
    tabsRef.current = tabs;
    navHistoryRef.current = navHistory;
  }, [tabs, navHistory]);

  const MAX_NAV_HISTORY = 50;

  const recordNavigation = useCallback((nextPath) => {
    if (!nextPath) return;
    const currentScroll = scrollGetterRef.current ? scrollGetterRef.current() : 0;
    setNavHistory((prev) => {
      const entries = prev.entries.slice();
      if (prev.index >= 0 && entries[prev.index]) {
        entries[prev.index] = { ...entries[prev.index], scrollTop: currentScroll };
      }
      if (prev.index >= 0 && entries[prev.index]?.path === nextPath) {
        return { entries, index: prev.index };
      }
      const trimmed = entries.slice(0, prev.index + 1);
      trimmed.push({ path: nextPath, scrollTop: 0 });
      const finalEntries =
        trimmed.length > MAX_NAV_HISTORY
          ? trimmed.slice(trimmed.length - MAX_NAV_HISTORY)
          : trimmed;
      return { entries: finalEntries, index: finalEntries.length - 1 };
    });
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
  }, [isDark]);

  // Persist sidebar collapsed state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, isSidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [isSidebarCollapsed]);

  // Persist open tabs & active tab
  useEffect(() => {
    if (!sessionRestoredRef.current) return;
    localStorage.setItem(STORAGE_KEYS.openTabs, JSON.stringify(tabs.map((t) => t.path)));
    if (activeTabId) localStorage.setItem(STORAGE_KEYS.activeTab, activeTabId);
    else localStorage.removeItem(STORAGE_KEYS.activeTab);
  }, [tabs, activeTabId]);

  const recordRecent = useCallback((fileMeta) => {
    setRecentFiles((prev) => {
      const next = [
        {
          path: fileMeta.path,
          name: fileMeta.name,
          relative_path: fileMeta.relative_path || fileMeta.name,
        },
        ...prev.filter((f) => f.path !== fileMeta.path),
      ].slice(0, 10);
      localStorage.setItem(STORAGE_KEYS.recentFiles, JSON.stringify(next));
      return next;
    });
  }, []);

  const rememberWorkspace = useCallback((activeRoot) => {
    if (!activeRoot) return;
    setWorkspaces((prev) => {
      if (prev.includes(activeRoot)) return prev;
      const next = [activeRoot, ...prev].slice(0, 50);
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(next));
      return next;
    });
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await axios.get('/api/status');
      setSearchStatus(res.data);
      rememberWorkspace(res.data?.docs_root);
    } catch {
      setSearchStatus(null);
    }
  }, [rememberWorkspace]);

  const fetchTree = useCallback(async () => {
    try {
      const params = docsRoot ? { path: docsRoot } : {};
      const res = await axios.get('/api/tree', { params });
      setTree(res.data);
    } catch (e) {
      console.error('Failed to fetch tree', e);
      toast.error(e.response?.data?.detail || 'Failed to load docs directory');
    }
  }, [docsRoot]);

  useEffect(() => {
    let cancelled = false;
    const loadTree = async () => {
      try {
        const params = docsRoot ? { path: docsRoot } : {};
        const res = await axios.get('/api/tree', { params });
        if (!cancelled) setTree(res.data);
      } catch (e) {
        if (!cancelled) {
          console.error('Failed to fetch tree', e);
          toast.error(e.response?.data?.detail || 'Failed to load docs directory');
        }
      }
    };
    void loadTree();
    return () => {
      cancelled = true;
    };
  }, [docsRoot]);

  // Restore last active folder(s) (unless running --demo), then restore open tabs once on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const statusRes = await axios.get('/api/status');
        const status = statusRes.data || {};
        if (!cancelled) {
          setSearchStatus(status);
          rememberWorkspace(status.docs_root);
        }

        const isDemoMode = Boolean(status.demo_mode);
        const currentRoots = (status.roots || []).map((r) => r.path).filter(Boolean);
        const savedActiveRoots = loadJson(STORAGE_KEYS.activeRoots, []);

        if (!isDemoMode && Array.isArray(savedActiveRoots) && savedActiveRoots.length > 0) {
          const sameSet =
            savedActiveRoots.length === currentRoots.length &&
            savedActiveRoots.every((p, idx) => p === currentRoots[idx]);

          if (!sameSet) {
            let switched = false;
            const restored = [];
            const failed = [];
            for (const folderPath of savedActiveRoots) {
              try {
                if (!switched) {
                  const res = await axios.post('/api/workspace', { path: folderPath });
                  switched = true;
                  restored.push(res.data.docs_root || folderPath);
                } else {
                  const res = await axios.post('/api/workspace/add', { path: folderPath });
                  if (res.data?.added?.path) restored.push(res.data.added.path);
                }
              } catch {
                failed.push(folderPath);
              }
            }
            if (!cancelled && switched) {
              saveActiveRoots(restored);
              await fetchTree();
              await fetchStatus();
            }
            if (!cancelled && failed.length > 0) {
              toast.warning(
                failed.length === 1
                  ? `Could not restore folder: ${failed[0]}`
                  : `Could not restore ${failed.length} saved folders`
              );
            }
          }
        }
      } catch {
        // Backend status check failed; proceed with tab restore attempt
      }

      const savedPaths = loadJson(STORAGE_KEYS.openTabs, []);
      const savedActive = localStorage.getItem(STORAGE_KEYS.activeTab);
      if (!Array.isArray(savedPaths) || savedPaths.length === 0) {
        sessionRestoredRef.current = true;
        return;
      }

      const loaded = [];
      for (const p of savedPaths) {
        try {
          const res = await axios.get('/api/file', { params: { path: p } });
          loaded.push({
            name: res.data.name,
            path: res.data.path,
            relative_path: res.data.relative_path,
            root_path: res.data.root_path,
            root_name: res.data.root_name,
            word_count: res.data.word_count,
            reading_time_min: res.data.reading_time_min,
            modified_at: res.data.modified_at,
            content: res.data.content,
            originalContent: res.data.content,
          });
        } catch {
          // File may have been moved or deleted since last session
        }
      }
      if (!cancelled) {
        if (loaded.length > 0) {
          setTabs(loaded);
          const nextActive = loaded.some((t) => t.path === savedActive)
            ? savedActive
            : loaded[0].path;
          setActiveTabId(nextActive);
          setNavHistory({ entries: [{ path: nextActive, scrollTop: 0 }], index: 0 });
        }
        sessionRestoredRef.current = true;
      }
    })();

    return () => {
      cancelled = true;
    };
  // Session restoration is intentionally a one-time mount operation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live SSE sync for external file changes (VS Code, Finder, Explorer, git pull)
  useEffect(() => {
    const source = new EventSource('/api/events');

    source.onmessage = async (event) => {
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!payload || payload.type === 'connected') return;

      fetchTree();
      fetchStatus();

      if (payload.type === 'file_changed' && payload.path) {
        const openTab = tabsRef.current.find((t) => t.path === payload.path);
        if (openTab) {
          const isTabDirty = openTab.content !== openTab.originalContent;
          if (isTabDirty) {
            toast.warning(`${openTab.name} was modified externally on disk`);
          } else {
            try {
              const res = await axios.get('/api/file', { params: { path: payload.path } });
              if (res.data.content !== openTab.content) {
                setTabs((prev) =>
                  prev.map((t) =>
                    t.path === payload.path
                      ? {
                          ...t,
                          content: res.data.content,
                          originalContent: res.data.content,
                          word_count: res.data.word_count,
                          reading_time_min: res.data.reading_time_min,
                          modified_at: res.data.modified_at,
                        }
                      : t
                  )
                );
              }
            } catch {
              // Ignore transient read errors
            }
          }
        }
      } else if (payload.type === 'file_deleted' && payload.path) {
        setTabs((prev) => prev.filter((t) => t.path !== payload.path));
        setActiveTabId((curr) => (curr === payload.path ? null : curr));
      }
    };

    source.onerror = () => {
      // EventSource automatically reconnects
    };

    return () => source.close();
  }, [fetchTree, fetchStatus]);

  // Close root popover on outside click or Escape
  useEffect(() => {
    if (!showRootPopover) return;
    const handleClick = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setShowRootPopover(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowRootPopover(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showRootPopover]);

  const openFile = useCallback(
    async (fileItem, searchMatch = null, options = {}) => {
      const { skipHistory = false } = options;
      const existing = tabsRef.current.find((t) => t.path === fileItem.path);
      if (existing) {
        if (!skipHistory) {
          recordNavigation(existing.path);
          if (!searchMatch) setRestoreScroll({ path: existing.path, scrollTop: 0, ts: Date.now() });
        }
        setActiveTabId(existing.path);
        recordRecent(existing);
        if (searchMatch) {
          setPendingSearchMatch({ ...searchMatch, path: existing.path, ts: Date.now() });
        }
        return true;
      }

      try {
        const res = await axios.get('/api/file', { params: { path: fileItem.path } });
        const newTab = {
          name: res.data.name || fileItem.name,
          path: res.data.path || fileItem.path,
          relative_path: res.data.relative_path || fileItem.relative_path || fileItem.name,
          root_path: res.data.root_path || fileItem.root_path,
          root_name: res.data.root_name || fileItem.root_name,
          word_count: res.data.word_count,
          reading_time_min: res.data.reading_time_min,
          modified_at: res.data.modified_at,
          content: res.data.content,
          originalContent: res.data.content,
        };

        if (!skipHistory) {
          recordNavigation(newTab.path);
          if (!searchMatch) setRestoreScroll({ path: newTab.path, scrollTop: 0, ts: Date.now() });
        }
        setTabs((prev) => {
          if (prev.find((t) => t.path === newTab.path)) return prev;
          return [...prev, newTab];
        });
        setActiveTabId(newTab.path);
        setIsEditMode(false);
        recordRecent(newTab);

        if (searchMatch) {
          setPendingSearchMatch({ ...searchMatch, path: newTab.path, ts: Date.now() });
        }
        return true;
      } catch (e) {
        if (!options.silent) {
          console.error('Failed to open file', e);
          toast.error(e.response?.data?.detail || 'Failed to open file');
        }
        return false;
      }
    },
    [recordRecent, recordNavigation]
  );

  const navigateHistory = useCallback(
    async (direction) => {
      const { entries, index } = navHistoryRef.current;
      if (entries.length === 0 || index < 0) return;

      const currentScroll = scrollGetterRef.current ? scrollGetterRef.current() : 0;
      const updatedEntries = entries.slice();
      if (updatedEntries[index]) {
        updatedEntries[index] = { ...updatedEntries[index], scrollTop: currentScroll };
      }

      let targetIdx = index + direction;
      while (targetIdx >= 0 && targetIdx < updatedEntries.length) {
        const target = updatedEntries[targetIdx];
        const ok = await openFile(
          { path: target.path, name: target.path.split(/[\\/]/).pop() },
          null,
          { skipHistory: true, silent: true }
        );
        if (ok) {
          setNavHistory({ entries: updatedEntries, index: targetIdx });
          setRestoreScroll({ path: target.path, scrollTop: target.scrollTop ?? 0, ts: Date.now() });
          return;
        }
        targetIdx += direction;
      }
    },
    [openFile]
  );

  const handleGoBack = useCallback(() => navigateHistory(-1), [navigateHistory]);
  const handleGoForward = useCallback(() => navigateHistory(1), [navigateHistory]);

  const handleTabClick = useCallback(
    (path) => {
      recordNavigation(path);
      setActiveTabId(path);
    },
    [recordNavigation]
  );

  const canGoBack = navHistory.index > 0;
  const canGoForward = navHistory.index >= 0 && navHistory.index < navHistory.entries.length - 1;

  const handleOpenRelativeFile = useCallback(
    (relativePath, hash = '', rootPath = '') => {
      const matchInfo = hash ? { heading: hash.replace(/-/g, ' '), highlights: [] } : null;
      const cleanRoot = rootPath ? String(rootPath).replace(/\\/g, '/').replace(/\/+$/, '') : '';
      const targetPath = cleanRoot ? `${cleanRoot}/${relativePath}` : relativePath;
      openFile(
        {
          path: targetPath,
          name: relativePath.split(/[\\/]/).pop(),
          relative_path: relativePath,
          root_path: rootPath || undefined,
        },
        matchInfo
      );
    },
    [openFile]
  );

  // Warn before closing/refreshing the browser tab if any open file has unsaved edits
  useEffect(() => {
    const hasUnsaved = tabs.some((t) => t.content !== t.originalContent);
    if (!hasUnsaved) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [tabs]);

  const forceCloseTab = useCallback((path) => {
    setTabs((prev) => {
      const newTabs = prev.filter((t) => t.path !== path);
      setActiveTabId((curr) => {
        if (curr !== path) return curr;
        setIsEditMode(false);
        return newTabs.length > 0 ? newTabs[newTabs.length - 1].path : null;
      });
      return newTabs;
    });
  }, []);

  const closeTab = (path) => {
    const target = tabs.find((t) => t.path === path);
    if (target && target.content !== target.originalContent) {
      setPendingClose({ mode: 'single', path, count: 1, label: target.name });
      return;
    }
    forceCloseTab(path);
  };

  const closeOtherTabs = () => {
    if (!activeTabId) return;
    const others = tabs.filter((t) => t.path !== activeTabId);
    const dirtyCount = others.filter((t) => t.content !== t.originalContent).length;
    if (dirtyCount > 0) {
      setPendingClose({ mode: 'others', count: dirtyCount, label: `${dirtyCount} other tab${dirtyCount > 1 ? 's' : ''}` });
      return;
    }
    setTabs((prev) => prev.filter((t) => t.path === activeTabId));
  };

  const closeAllTabs = () => {
    const dirtyCount = tabs.filter((t) => t.content !== t.originalContent).length;
    if (dirtyCount > 0) {
      setPendingClose({ mode: 'all', count: dirtyCount, label: `${dirtyCount} unsaved tab${dirtyCount > 1 ? 's' : ''}` });
      return;
    }
    setTabs([]);
    setActiveTabId(null);
    setIsEditMode(false);
  };

  const confirmPendingClose = () => {
    if (!pendingClose) return;
    if (pendingClose.mode === 'single' && pendingClose.path) {
      forceCloseTab(pendingClose.path);
    } else if (pendingClose.mode === 'others') {
      setTabs((prev) => prev.filter((t) => t.path === activeTabId));
    } else if (pendingClose.mode === 'all') {
      setTabs([]);
      setActiveTabId(null);
      setIsEditMode(false);
    }
    setPendingClose(null);
  };

  const updateContent = (newContent) => {
    setTabs((prev) =>
      prev.map((t) => (t.path === activeTabId ? { ...t, content: newContent } : t))
    );
  };

  const saveFile = useCallback(async () => {
    const tab = tabs.find((t) => t.path === activeTabId);
    if (!tab) return;
    try {
      const res = await axios.post('/api/file', { path: tab.path, content: tab.content });
      setTabs((prev) =>
        prev.map((t) =>
          t.path === activeTabId
            ? {
                ...t,
                originalContent: t.content,
                word_count: res.data.word_count ?? t.word_count,
                reading_time_min: res.data.reading_time_min ?? t.reading_time_min,
              }
            : t
        )
      );
      toast.success(`Saved ${tab.name}`);
      fetchStatus();
    } catch (e) {
      toast.error('Failed to save: ' + (e.response?.data?.detail || e.message));
    }
  }, [tabs, activeTabId, fetchStatus]);

  const handleCreateEntry = useCallback(
    async (relPath, type, rootPath = null) => {
      try {
        const payload = { path: relPath, type };
        if (rootPath) payload.root = rootPath;
        const res = await axios.post('/api/create', payload);
        await fetchTree();
        fetchStatus();
        if (type === 'file') {
          const newTab = {
            name: res.data.name,
            path: res.data.path,
            relative_path: res.data.relative_path,
            root_path: res.data.root_path,
            root_name: res.data.root_name,
            word_count: res.data.word_count,
            reading_time_min: res.data.reading_time_min,
            modified_at: res.data.modified_at,
            content: res.data.content,
            originalContent: res.data.content,
          };
          setTabs((prev) => [...prev.filter((t) => t.path !== newTab.path), newTab]);
          setActiveTabId(newTab.path);
          setIsEditMode(true);
          recordRecent(newTab);
          toast.success(`Created ${res.data.name}`);
        } else {
          toast.success(`Created folder ${res.data.name}`);
        }
        return true;
      } catch (e) {
        toast.error(e.response?.data?.detail || 'Failed to create entry');
        return false;
      }
    },
    [fetchTree, fetchStatus, recordRecent]
  );

  const handleRenameEntry = useCallback(
    async (item, newName) => {
      try {
        const res = await axios.post('/api/rename', { old_path: item.path, new_name: newName });
        await fetchTree();
        fetchStatus();
        if (item.type === 'file') {
          setTabs((prev) =>
            prev.map((t) =>
              t.path === item.path
                ? {
                    ...t,
                    path: res.data.new_path,
                    name: res.data.name,
                    relative_path: res.data.relative_path,
                  }
                : t
            )
          );
          if (activeTabId === item.path) {
            setActiveTabId(res.data.new_path);
          }
          setRecentFiles((prev) => {
            const next = prev.map((f) =>
              f.path === item.path
                ? { ...f, path: res.data.new_path, name: res.data.name, relative_path: res.data.relative_path }
                : f
            );
            localStorage.setItem(STORAGE_KEYS.recentFiles, JSON.stringify(next));
            return next;
          });
        }
        toast.success(`Renamed to ${res.data.name}`);
      } catch (e) {
        toast.error(e.response?.data?.detail || 'Failed to rename entry');
      }
    },
    [fetchTree, fetchStatus, activeTabId]
  );

  const handleDeleteEntry = useCallback(
    async (item) => {
      try {
        await axios.delete('/api/file', { params: { path: item.path } });
        await fetchTree();
        fetchStatus();
        setTabs((prev) => {
          const remaining = prev.filter((t) =>
            item.type === 'directory' ? !t.path.startsWith(item.path) : t.path !== item.path
          );
          if (remaining.length !== prev.length && activeTabId && !remaining.some((t) => t.path === activeTabId)) {
            setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].path : null);
            setIsEditMode(false);
          }
          return remaining;
        });
        setRecentFiles((prev) => {
          const next = prev.filter((f) =>
            item.type === 'directory' ? !f.path.startsWith(item.path) : f.path !== item.path
          );
          localStorage.setItem(STORAGE_KEYS.recentFiles, JSON.stringify(next));
          return next;
        });
        toast.success(`Deleted ${item.name}`);
      } catch (e) {
        toast.error(e.response?.data?.detail || 'Failed to delete entry');
      }
    },
    [fetchTree, fetchStatus, activeTabId]
  );

  const handleSearch = useCallback(
    async (query) => {
      try {
        const params = { q: query };
        if (docsRoot) params.path = docsRoot;
        const response = await axios.get('/api/search', { params });
        return response.data;
      } catch (error) {
        console.error('Search API error:', error);
        return [];
      }
    },
    [docsRoot]
  );

  const handleReindex = useCallback(async () => {
    setIsReindexing(true);
    try {
      const res = await axios.post('/api/reindex');
      toast.success(`Search index updated (${res.data.indexed_files ?? 0} files)`);
      fetchStatus();
    } catch {
      toast.error('Failed to rebuild search index');
    } finally {
      setIsReindexing(false);
    }
  }, [fetchStatus]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (search), Cmd/Ctrl+S (save), Cmd/Ctrl+E (edit toggle)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (activeTabId && isEditMode) {
          e.preventDefault();
          saveFile();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        if (activeTabId) {
          e.preventDefault();
          setIsEditMode((prev) => !prev);
        }
      } else if ((e.metaKey && e.key === '[') || (e.altKey && e.key === 'ArrowLeft')) {
        if (navHistoryRef.current.index > 0) {
          e.preventDefault();
          handleGoBack();
        }
      } else if ((e.metaKey && e.key === ']') || (e.altKey && e.key === 'ArrowRight')) {
        if (navHistoryRef.current.index < navHistoryRef.current.entries.length - 1) {
          e.preventDefault();
          handleGoForward();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTabId, isEditMode, saveFile, handleGoBack, handleGoForward]);

  const removeWorkspace = (folderPath) => {
    setWorkspaces((prev) => {
      const next = prev.filter((w) => w !== folderPath);
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(next));
      return next;
    });
    const folderName = folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath;
    toast.success(`Removed ${folderName} from saved workspaces`);
  };

  const switchWorkspace = useCallback(
    async (folderPath) => {
      const target = (folderPath || '').trim();
      if (!target) return;
      try {
        const res = await axios.post('/api/workspace', { path: target });
        const canonical = res.data.docs_root;
        saveActiveRoots(res.data.roots || [canonical]);
        setDocsRoot('');
        localStorage.removeItem(STORAGE_KEYS.docsRoot);
        setTabs([]);
        setActiveTabId(null);
        setNavHistory({ entries: [], index: -1 });
        setRestoreScroll(null);
        setIsEditMode(false);
        setPendingSearchMatch(null);
        setDocsRootInput('');
        setWorkspaceSearch('');
        setShowManualPath(false);
        setShowRootPopover(false);

        setWorkspaces((prev) => {
          const next = [canonical, ...prev.filter((w) => w !== canonical)].slice(0, 50);
          localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(next));
          return next;
        });

        await fetchTree();
        await fetchStatus();
        const folderName = canonical.split(/[\\/]/).filter(Boolean).pop() || canonical;
        toast.success(`Switched workspace to ${folderName}`);
      } catch (e) {
        const msg = e.response?.data?.detail || 'Failed to switch workspace folder';
        if (e.response?.status === 404 && workspaces.includes(target)) {
          toast.error(msg, {
            action: {
              label: 'Remove',
              onClick: () => removeWorkspace(target),
            },
          });
        } else {
          toast.error(msg);
        }
      }
    },
    [fetchTree, fetchStatus, workspaces]
  );

  const activeRoots =
    searchStatus?.roots && searchStatus.roots.length > 0
      ? searchStatus.roots
      : searchStatus?.docs_root
      ? [
          {
            path: searchStatus.docs_root,
            name: searchStatus.docs_root.split(/[\\/]/).filter(Boolean).pop() || searchStatus.docs_root,
          },
        ]
      : [];
  const activeRootPaths = new Set(activeRoots.map((r) => r.path));
  const isMultiRoot = activeRoots.length > 1;

  const addWorkspace = useCallback(
    async (folderPath) => {
      const target = (folderPath || '').trim();
      if (!target) return;
      try {
        const res = await axios.post('/api/workspace/add', { path: target });
        const addedPath = res.data.added?.path || target;
        if (res.data.roots) saveActiveRoots(res.data.roots);
        setDocsRootInput('');
        setShowManualPath(false);
        if (res.data.status === 'already_active') {
          toast.info('Folder is already active');
          return;
        }
        setWorkspaces((prev) => {
          const next = [addedPath, ...prev.filter((w) => w !== addedPath)].slice(0, 50);
          localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(next));
          return next;
        });
        await fetchTree();
        await fetchStatus();
        const folderName = addedPath.split(/[\\/]/).filter(Boolean).pop() || addedPath;
        toast.success(`Added ${folderName} to active folders`);
      } catch (e) {
        const msg = e.response?.data?.detail || 'Failed to add folder';
        toast.error(msg);
      }
    },
    [fetchTree, fetchStatus]
  );

  const removeActiveRoot = useCallback(
    async (folderPath) => {
      try {
        const res = await axios.post('/api/workspace/remove', { path: folderPath });
        if (res.data.roots) saveActiveRoots(res.data.roots);
        setTabs((prev) => {
          const remaining = prev.filter((t) => !t.path.startsWith(folderPath));
          if (remaining.length !== prev.length && activeTabId && !remaining.some((t) => t.path === activeTabId)) {
            setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].path : null);
            setIsEditMode(false);
          }
          return remaining;
        });
        await fetchTree();
        await fetchStatus();
        const folderName = folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath;
        toast.success(`Removed ${folderName} from active view`);
      } catch (e) {
        toast.error(e.response?.data?.detail || 'Failed to remove active folder');
      }
    },
    [fetchTree, fetchStatus, activeTabId]
  );

  const handlePickWorkspace = useCallback(
    async (mode = 'switch') => {
      setIsPickingFolder(true);
      try {
        const res = await axios.post('/api/workspace/pick');
        if (res.data?.status === 'selected' && res.data?.path) {
          if (mode === 'add') {
            await addWorkspace(res.data.path);
          } else {
            await switchWorkspace(res.data.path);
          }
        }
      } catch (e) {
        toast.error(e.response?.data?.detail || 'Could not open folder picker');
      } finally {
        setIsPickingFolder(false);
      }
    },
    [switchWorkspace, addWorkspace]
  );

  const clearInactiveWorkspaces = () => {
    setWorkspaces((prev) => {
      const next = prev.filter((w) => activeRootPaths.has(w));
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(next));
      return next;
    });
    setWorkspaceSearch('');
    toast.success('Cleared inactive workspaces');
  };

  const activeTab = tabs.find((t) => t.path === activeTabId);
  const isDirty = Boolean(activeTab && activeTab.content !== activeTab.originalContent);
  const activeSearchMatch =
    pendingSearchMatch && activeTab && pendingSearchMatch.path === activeTab.path
      ? pendingSearchMatch
      : null;

  return (
    <div className="h-screen w-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <Toaster position="bottom-right" richColors theme={isDark ? 'dark' : 'light'} />

      {/* Modern Unified Top Header */}
      <header className="h-14 shrink-0 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-4 gap-4 z-30 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          {isSidebarCollapsed && (
            <button
              onClick={() => setIsSidebarCollapsed(false)}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              title="Show sidebar"
              aria-label="Show sidebar"
            >
              <PanelLeftOpen size={18} />
            </button>
          )}
          <img
            src="/favicon.svg"
            alt="Markdown Reader"
            className="w-8 h-8 rounded-lg shadow-sm shrink-0"
          />
          <div className="hidden sm:block leading-tight">
            <h1 className="font-semibold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
              Markdown Reader
            </h1>
            <p className="text-[11px] text-slate-400">Docs Viewer &amp; Editor</p>
          </div>
        </div>

        {/* Center Cmd+K Search Trigger */}
        <button
          onClick={() => setIsPaletteOpen(true)}
          className="flex-1 max-w-md flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/70 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-xs transition-all"
        >
          <Search size={14} className="shrink-0" />
          <span className="truncate flex-1 text-left">Search documentation...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-500 dark:text-slate-400 shadow-sm">
            ⌘K
          </kbd>
        </button>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative" ref={popoverRef}>
            <button
              onClick={() => setShowRootPopover((prev) => !prev)}
              className={`relative p-2 rounded-lg transition-colors ${
                showRootPopover || docsRoot || isMultiRoot
                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title={isMultiRoot ? `${activeRoots.length} active folders` : 'Configure docs root'}
              aria-label={isMultiRoot ? `${activeRoots.length} active folders` : 'Configure docs root'}
            >
              <FolderCog size={17} />
              {isMultiRoot && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                  {activeRoots.length}
                </span>
              )}
            </button>
            {showRootPopover && (() => {
              const wsQuery = workspaceSearch.trim().toLowerCase();
              const basenameCounts = new Map();
              for (const w of workspaces) {
                const base = w.split(/[\\/]/).filter(Boolean).pop() || w;
                basenameCounts.set(base, (basenameCounts.get(base) || 0) + 1);
              }
              const filteredWorkspaces = wsQuery
                ? workspaces.filter((ws) => ws.toLowerCase().includes(wsQuery))
                : workspaces;
              const inactiveCount = workspaces.filter((ws) => !activeRootPaths.has(ws)).length;
              const hasInactive = inactiveCount > 0;
              const activeName = isMultiRoot
                ? `${activeRoots.length} active folders`
                : searchStatus?.docs_root
                ? searchStatus.docs_root.split(/[\\/]/).filter(Boolean).pop() || searchStatus.docs_root
                : 'Default';

              return (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 p-3 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 z-40">
                  {/* Primary Header Row: Active Workspace(s) + Browse / Add */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        {isMultiRoot ? 'Workspaces' : 'Workspace'}
                      </div>
                      <div
                        className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate"
                        title={activeRoots.map((r) => r.path).join('\n')}
                      >
                        {activeName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePickWorkspace('add')}
                        disabled={isPickingFolder}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
                        title="Add another folder to search and browse alongside active folder(s)"
                      >
                        <FolderPlus size={13} />
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePickWorkspace('switch')}
                        disabled={isPickingFolder}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors disabled:opacity-50"
                        title="Switch to a single folder"
                      >
                        <FolderOpen size={13} />
                        {isPickingFolder ? 'Opening...' : 'Browse...'}
                      </button>
                    </div>
                  </div>

                  {/* Filter (shown when 4+ saved workspaces) */}
                  {workspaces.length >= 4 && (
                    <div className="relative mt-2.5">
                      <Search
                        size={12}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        placeholder={`Filter ${workspaces.length} workspaces...`}
                        value={workspaceSearch}
                        onChange={(e) => setWorkspaceSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && filteredWorkspaces.length > 0) {
                            switchWorkspace(filteredWorkspaces[0]);
                          } else if (e.key === 'Escape') {
                            setWorkspaceSearch('');
                            setShowRootPopover(false);
                          }
                        }}
                        className="w-full text-xs rounded-lg pl-7 pr-7 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      {workspaceSearch && (
                        <button
                          type="button"
                          onClick={() => setWorkspaceSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          aria-label="Clear workspace filter"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Saved Workspaces List */}
                  {workspaces.length > 0 && (
                    <div className="mt-2 space-y-1 max-h-56 overflow-y-auto">
                      {filteredWorkspaces.length > 0 ? (
                        filteredWorkspaces.map((ws) => {
                          const isActive = activeRootPaths.has(ws);
                          const parts = ws.split(/[\\/]/).filter(Boolean);
                          const base = parts.pop() || ws;
                          const parent = parts.pop();
                          const label =
                            (basenameCounts.get(base) || 0) > 1 && parent
                              ? `${base} · ${parent}`
                              : base;
                          return (
                            <div
                              key={ws}
                              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs group transition-colors ${
                                isActive
                                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => switchWorkspace(ws)}
                                className="flex items-center gap-2 flex-1 min-w-0 text-left"
                                title={isActive ? `${ws} (Active — click to focus solo)` : `${ws} (Click to switch)`}
                              >
                                <Folder size={13} className="shrink-0 opacity-75" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-medium truncate">{label}</div>
                                  <div className="text-[10px] text-slate-400 font-mono truncate">{ws}</div>
                                </div>
                                {isActive && <Check size={13} className="text-blue-500 shrink-0" />}
                              </button>
                              {!isActive && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => addWorkspace(ws)}
                                    className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 opacity-0 group-hover:opacity-100 rounded transition-opacity"
                                    title="Add alongside active folder(s)"
                                    aria-label={`Add ${label} to active folders`}
                                  >
                                    <Plus size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeWorkspace(ws)}
                                    className="p-1 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 rounded transition-opacity"
                                    title="Remove from saved list"
                                    aria-label={`Remove ${label}`}
                                  >
                                    <X size={12} />
                                  </button>
                                </>
                              )}
                              {isActive && isMultiRoot && (
                                <button
                                  type="button"
                                  onClick={() => removeActiveRoot(ws)}
                                  className="p-1 text-blue-500/70 hover:text-red-500 opacity-0 group-hover:opacity-100 rounded transition-opacity"
                                  title="Remove from active view"
                                  aria-label={`Unmount ${label}`}
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-4 text-center text-xs text-slate-400">
                          No workspaces match &ldquo;{workspaceSearch}&rdquo;
                        </div>
                      )}
                    </div>
                  )}

                  {/* Collapsible Manual Path Entry */}
                  {showManualPath && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        placeholder="e.g. ~/notes or C:\docs"
                        value={docsRootInput}
                        onChange={(e) => setDocsRootInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') switchWorkspace(docsRootInput);
                          if (e.key === 'Escape') setShowManualPath(false);
                        }}
                        className="flex-1 min-w-0 text-xs rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      <button
                        type="button"
                        onClick={() => addWorkspace(docsRootInput)}
                        className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium transition-colors"
                        title="Add alongside active folder(s)"
                      >
                        + Add
                      </button>
                      <button
                        type="button"
                        onClick={() => switchWorkspace(docsRootInput)}
                        className="px-3 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white rounded-lg text-xs font-medium transition-colors"
                      >
                        Open
                      </button>
                    </div>
                  )}

                  {/* Low-Emphasis Footer Links */}
                  <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowManualPath((prev) => !prev)}
                      className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium transition-colors"
                    >
                      {showManualPath ? 'Hide path input' : 'Paste path...'}
                    </button>
                    {hasInactive && (
                      <button
                        type="button"
                        onClick={clearInactiveWorkspaces}
                        className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 font-medium transition-colors"
                        title="Remove all saved workspaces that are not currently active"
                      >
                        Clear inactive ({inactiveCount})
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          <button
            onClick={() => setIsDark((prev) => !prev)}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {activeTab && (
            <>
              <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />
              <button
                onClick={() => setIsEditMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  isEditMode
                    ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {isEditMode ? <Eye size={14} /> : <Edit3 size={14} />}
                <span>{isEditMode ? 'Preview' : 'Edit'}</span>
              </button>
              {isEditMode && (
                <button
                  onClick={saveFile}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isDirty
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Save size={14} />
                  <span>Save{isDirty ? ' *' : ''}</span>
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 overflow-hidden">
        <Group orientation="horizontal" className="h-full w-full">
          {!isSidebarCollapsed && (
            <>
              <Panel defaultSize="20%" minSize="15%" maxSize="35%" className="no-print">
                <Sidebar
                  data={tree}
                  activePath={activeTabId}
                  onSelectFile={openFile}
                  onCollapse={() => setIsSidebarCollapsed(true)}
                  searchStatus={searchStatus}
                  onReindex={handleReindex}
                  isReindexing={isReindexing}
                  onCreateEntry={handleCreateEntry}
                  onRenameEntry={handleRenameEntry}
                  onDeleteEntry={handleDeleteEntry}
                  onRemoveRoot={removeActiveRoot}
                />
              </Panel>
              <Separator className="no-print" />
            </>
          )}

          <Panel>
            <div className="h-full flex flex-col bg-white dark:bg-slate-950">
              {activeTab ? (
                <>
                  <TabBar
                    tabs={tabs}
                    activeTabId={activeTabId}
                    onTabClick={handleTabClick}
                    onCloseTab={closeTab}
                    onCloseOthers={closeOtherTabs}
                    onCloseAll={closeAllTabs}
                  />

                  {isEditMode ? (
                    <Group orientation="horizontal" className="flex-1 min-h-0">
                      <Panel defaultSize="50%" minSize="30%">
                        <CodeEditor
                          value={activeTab.content}
                          onChange={updateContent}
                          onSave={saveFile}
                          isDark={isDark}
                        />
                      </Panel>
                      <Separator />
                      <Panel minSize="30%">
                        <Preview
                          content={activeTab.content}
                          metadata={activeTab}
                          isDark={isDark}
                          showToc={false}
                          onOpenRelativeFile={handleOpenRelativeFile}
                          canGoBack={canGoBack}
                          canGoForward={canGoForward}
                          onGoBack={handleGoBack}
                          onGoForward={handleGoForward}
                          onScrollGetterChange={registerScrollGetter}
                          restoreScroll={restoreScroll}
                          onClearRestoreScroll={() => setRestoreScroll(null)}
                        />
                      </Panel>
                    </Group>
                  ) : (
                    <div className="flex-1 overflow-hidden">
                      <Preview
                        content={activeTab.content}
                        metadata={activeTab}
                        isDark={isDark}
                        showToc={true}
                        searchMatch={activeSearchMatch}
                        onClearSearchMatch={() => setPendingSearchMatch(null)}
                        onOpenRelativeFile={handleOpenRelativeFile}
                        canGoBack={canGoBack}
                        canGoForward={canGoForward}
                        onGoBack={handleGoBack}
                        onGoForward={handleGoForward}
                        onScrollGetterChange={registerScrollGetter}
                        restoreScroll={restoreScroll}
                        onClearRestoreScroll={() => setRestoreScroll(null)}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 bg-gradient-to-b from-slate-50/70 to-white dark:from-slate-950 dark:to-slate-900/60">
                  <div className="max-w-lg w-full text-center">
                    <img
                      src="/favicon.svg"
                      alt="Markdown Reader"
                      className="w-14 h-14 mx-auto mb-5 rounded-2xl shadow-lg shadow-indigo-500/20"
                    />
                    <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-2">
                      Markdown Reader
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                      Fast, local-first documentation for Windows &amp; macOS with live FTS5 search, Mermaid diagrams, GFM, math, and split-view editing.
                    </p>

                    <button
                      onClick={() => setIsPaletteOpen(true)}
                      className="inline-flex items-center gap-2.5 px-5 py-2.5 mb-8 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition-colors"
                    >
                      <Search size={15} />
                      Search or jump to a doc
                      <kbd className="ml-1 px-1.5 py-0.5 text-[10px] bg-white/15 rounded font-mono">
                        ⌘K
                      </kbd>
                    </button>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                          <Sparkles size={13} className="text-blue-500" />
                          Live FTS5 &amp; Auto-Sync
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          BM25 search with jump-to-match highlighting and real-time refresh on external edits.
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                          <Keyboard size={13} className="text-indigo-500" />
                          Shortcuts
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          <span className="font-mono text-[11px]">⌘K</span> search ·{' '}
                          <span className="font-mono text-[11px]">⌘E</span> edit ·{' '}
                          <span className="font-mono text-[11px]">⌘S</span> save
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </Group>
      </div>

      {/* Global Cmd+K Command Palette */}
      {isPaletteOpen && (
        <CommandPalette
          isOpen={isPaletteOpen}
          onClose={() => setIsPaletteOpen(false)}
          tree={tree}
          recentFiles={recentFiles}
          onSelectFile={openFile}
          onSearch={handleSearch}
          searchStatus={searchStatus}
        />
      )}

      {/* Unsaved Changes Confirmation Modal */}
      {pendingClose && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          onClick={() => setPendingClose(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Discard unsaved changes?
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              <span className="font-mono text-slate-800 dark:text-slate-200 font-medium">
                {pendingClose.label}
              </span>{' '}
              {pendingClose.count > 1 ? 'have' : 'has'} unsaved edits. Closing will discard those changes.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingClose(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={confirmPendingClose}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white"
              >
                Discard &amp; close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
