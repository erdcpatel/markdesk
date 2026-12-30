import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  Search,
  X,
  RefreshCw,
  PanelLeftClose,
  FilePlus,
  FolderPlus,
  Pencil,
  Trash2,
  Check,
  Clock,
  ArrowUpDown,
} from 'lucide-react';
import { HighlightedText } from '../utils/highlight';

const SHOW_DATES_STORAGE_KEY = 'markdesk_show_tree_dates';
const TREE_SORT_STORAGE_KEY = 'mdReader.treeSort';
const SORT_MODES = [
  { id: 'name', label: 'Name (A–Z)' },
  { id: 'modified', label: 'Modified (newest)' },
  { id: 'created', label: 'Created (newest)' },
];

function sortTreeNodes(nodes = [], sortMode = 'name') {
  if (!Array.isArray(nodes) || nodes.length === 0) return nodes;
  const sorted = nodes.map((node) => {
    if (node.type === 'directory' && Array.isArray(node.children)) {
      return { ...node, children: sortTreeNodes(node.children, sortMode) };
    }
    return node;
  });
  sorted.sort((a, b) => {
    if (a.is_root && b.is_root) return 0; // Keep mounted root order stable
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
    if (sortMode === 'modified') {
      return (b.modified_at || 0) - (a.modified_at || 0);
    }
    if (sortMode === 'created') {
      return (b.created_at || 0) - (a.created_at || 0);
    }
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });
  return sorted;
}

function formatFullDateTime(unixSeconds) {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return '';
  }
}

function formatCompactDate(unixSeconds) {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return '';
  const date = new Date(unixSeconds * 1000);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMs >= 0 && diffMin < 1) return 'Now';
  if (diffMs >= 0 && diffMin < 60) return `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffMs >= 0 && diffHours < 24 && date.toDateString() === now.toDateString()) {
    return `${diffHours}h`;
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  try {
    if (sameYear) {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
      }).format(date);
    }
    const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date);
    return `${shortMonth} '${String(date.getFullYear()).slice(-2)}`;
  } catch {
    return '';
  }
}

function buildEntryTooltip(item) {
  const lines = [item.name];
  const created = formatFullDateTime(item.created_at);
  const modified = formatFullDateTime(item.modified_at);
  if (created) lines.push(`Created: ${created}`);
  if (modified) lines.push(`Modified: ${modified}`);
  return lines.join('\n');
}

function filterTreeByName(nodes = [], query = '') {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const result = [];
  for (const node of nodes) {
    const nameMatch = node.name.toLowerCase().includes(q);
    if (node.type === 'directory') {
      if (nameMatch) {
        result.push(node);
      } else {
        const filteredChildren = filterTreeByName(node.children || [], q);
        if (filteredChildren.length > 0) {
          result.push({ ...node, children: filteredChildren });
        }
      }
    } else if (nameMatch || (node.relative_path || '').toLowerCase().includes(q)) {
      result.push(node);
    }
  }
  return result;
}

const FileItem = ({
  item,
  level,
  activePath,
  filterQuery = '',
  showDates = false,
  onSelect,
  onRenameEntry,
  onRequestDelete,
  onStartCreateInRoot,
  onRemoveRoot,
}) => {
  const [isOpen, setIsOpen] = useState(level < 1);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(item.name);
  const isDir = item.type === 'directory';
  const isRoot = Boolean(item.is_root);
  const isExpanded = Boolean(filterQuery.trim()) || isOpen;
  const isActive = !isDir && item.path === activePath;
  const paddingLeft = `${level * 14 + 12}px`;
  const compactCreated = showDates ? formatCompactDate(item.created_at) : '';
  const entryTooltip = useMemo(() => {
    const base = buildEntryTooltip(item);
    return isRoot ? `${item.path}\n${base.split('\n').slice(1).join('\n')}`.trim() : base;
  }, [item, isRoot]);

  const handleClick = (e) => {
    e.stopPropagation();
    if (isRenaming) return;
    if (isDir) {
      setIsOpen((prev) => !prev);
    } else {
      onSelect(item);
    }
  };

  const commitRename = async (e) => {
    if (e) e.stopPropagation();
    const trimmed = renameValue.trim();
    setIsRenaming(false);
    if (!trimmed || trimmed === item.name) {
      setRenameValue(item.name);
      return;
    }
    await onRenameEntry(item, trimmed);
  };

  return (
    <div>
      <div
        className={`w-full flex items-center py-1.5 pr-1.5 text-left text-[13px] rounded-md transition-colors group cursor-pointer ${
          isActive
            ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-medium'
            : isRoot
            ? 'text-slate-800 dark:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 font-semibold mt-1 first:mt-0'
            : isDir
            ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
        style={{ paddingLeft }}
        title={isRenaming ? undefined : entryTooltip}
        onClick={handleClick}
      >
        <span className="mr-1.5 w-4 flex items-center justify-center shrink-0 text-slate-400">
          {isDir ? (
            isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
          ) : null}
        </span>
        <span className="mr-2 shrink-0">
          {isDir ? (
            isExpanded ? (
              <FolderOpen size={15} className="text-blue-500 dark:text-blue-400" />
            ) : (
              <Folder size={15} className="text-slate-400 dark:text-slate-500" />
            )
          ) : (
            <FileText
              size={14}
              className={
                isActive
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
              }
            />
          )}
        </span>

        {isRenaming ? (
          <div className="flex items-center gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(e);
                if (e.key === 'Escape') {
                  setRenameValue(item.name);
                  setIsRenaming(false);
                }
              }}
              onBlur={commitRename}
              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-slate-950 border border-blue-500 text-slate-900 dark:text-slate-100 focus:outline-none"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={commitRename}
              className="p-0.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded"
              aria-label="Confirm rename"
            >
              <Check size={13} />
            </button>
          </div>
        ) : (
          <>
            <span className="truncate flex-1 min-w-0">
              {filterQuery.trim() ? (
                <HighlightedText text={item.name} terms={[filterQuery.trim()]} />
              ) : (
                item.name
              )}
            </span>
            {compactCreated && (
              <span
                className="ml-2 text-[10px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0 group-hover:hidden"
                aria-label={`Created ${formatFullDateTime(item.created_at)}`}
              >
                {compactCreated}
              </span>
            )}
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0 ml-1">
              {isRoot ? (
                <>
                  {onStartCreateInRoot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartCreateInRoot(item.path, item.name);
                      }}
                      className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                      title={`New file in ${item.name}`}
                      aria-label={`New file in ${item.name}`}
                    >
                      <FilePlus size={12} />
                    </button>
                  )}
                  {onRemoveRoot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRoot(item.path);
                      }}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded"
                      title={`Remove ${item.name} from active folders`}
                      aria-label={`Remove ${item.name} from active folders`}
                    >
                      <X size={12} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenameValue(item.name);
                      setIsRenaming(true);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded"
                    title="Rename"
                    aria-label={`Rename ${item.name}`}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDelete(item);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded"
                    title="Delete"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {isDir && isExpanded && item.children && (
        <div>
          {item.children.map((child) => (
            <FileItem
              key={child.path}
              item={child}
              level={level + 1}
              activePath={activePath}
              filterQuery={filterQuery}
              showDates={showDates}
              onSelect={onSelect}
              onRenameEntry={onRenameEntry}
              onRequestDelete={onRequestDelete}
              onStartCreateInRoot={onStartCreateInRoot}
              onRemoveRoot={onRemoveRoot}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default function Sidebar({
  data,
  activePath,
  onSelectFile,
  onCollapse,
  searchStatus,
  onReindex,
  isReindexing,
  onCreateEntry,
  onRenameEntry,
  onDeleteEntry,
  onRemoveRoot,
}) {
  const [filterQuery, setFilterQuery] = useState('');
  const [createMode, setCreateMode] = useState(null); // "file" | "directory" | null
  const [createPath, setCreatePath] = useState('');
  const [createRoot, setCreateRoot] = useState(null); // optional target root path when multi-root
  const [createRootLabel, setCreateRootLabel] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [showDates, setShowDates] = useState(() => {
    try {
      return window.localStorage.getItem(SHOW_DATES_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [sortMode, setSortMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem(TREE_SORT_STORAGE_KEY);
      return SORT_MODES.some((m) => m.id === saved) ? saved : 'name';
    } catch {
      return 'name';
    }
  });

  const cycleSortMode = () => {
    setSortMode((prev) => {
      const idx = SORT_MODES.findIndex((m) => m.id === prev);
      const next = SORT_MODES[(idx + 1) % SORT_MODES.length].id;
      try {
        window.localStorage.setItem(TREE_SORT_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const currentSortLabel = SORT_MODES.find((m) => m.id === sortMode)?.label || 'Name (A–Z)';

  const toggleShowDates = () => {
    setShowDates((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_DATES_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors (e.g. private browsing restrictions)
      }
      return next;
    });
  };

  const filteredData = useMemo(() => {
    const filtered = filterTreeByName(data || [], filterQuery);
    return sortTreeNodes(filtered, sortMode);
  }, [data, filterQuery, sortMode]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const trimmed = createPath.trim();
    if (!trimmed || !createMode) return;
    const ok = await onCreateEntry(trimmed, createMode, createRoot);
    if (ok) {
      setCreateMode(null);
      setCreatePath('');
      setCreateRoot(null);
      setCreateRootLabel('');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await onDeleteEntry(pendingDelete);
    setPendingDelete(null);
  };

  if (!data) {
    return (
      <div className="h-full bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex items-center justify-center no-print">
        <div className="text-center p-4">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-slate-300 border-t-blue-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500 dark:text-slate-400">Loading files...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-slate-50/70 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 overflow-hidden no-print">
      {/* Explorer Header */}
      <div className="px-3 pt-3 pb-2.5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Explorer
          </h3>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={cycleSortMode}
              className={`p-1 rounded transition-colors ${
                sortMode !== 'name'
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
              title={`Sort: ${currentSortLabel} (click to cycle)`}
              aria-label={`Sort: ${currentSortLabel}`}
            >
              <ArrowUpDown size={13} />
            </button>
            <button
              type="button"
              onClick={toggleShowDates}
              aria-pressed={showDates}
              className={`p-1 rounded transition-colors ${
                showDates
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
              title={showDates ? 'Hide created dates' : 'Show created dates'}
              aria-label={showDates ? 'Hide created dates' : 'Show created dates'}
            >
              <Clock size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode('file');
                setCreatePath('');
                setCreateRoot(null);
                setCreateRootLabel('');
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded transition-colors"
              title="New markdown file"
              aria-label="New markdown file"
            >
              <FilePlus size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode('directory');
                setCreatePath('');
                setCreateRoot(null);
                setCreateRootLabel('');
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded transition-colors"
              title="New folder"
              aria-label="New folder"
            >
              <FolderPlus size={14} />
            </button>
            <button
              type="button"
              onClick={onCollapse}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded transition-colors"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>
        </div>

        {/* Inline New File / Folder Form */}
        {createMode && (
          <form onSubmit={handleCreateSubmit} className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={createPath}
              onChange={(e) => setCreatePath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCreateMode(null);
                  setCreatePath('');
                }
              }}
              placeholder={
                createRootLabel
                  ? `${createRootLabel}/new-doc.md`
                  : createMode === 'file'
                  ? 'guides/new-doc.md'
                  : 'new-folder'
              }
              className="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-blue-500 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              className="p-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md"
              aria-label="Create"
            >
              <Check size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode(null);
                setCreatePath('');
              }}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md"
              aria-label="Cancel"
            >
              <X size={13} />
            </button>
          </form>
        )}

        {/* Instant File Name Filter */}
        <div className="relative">
          <Search
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            size={13}
          />
          <input
            type="text"
            placeholder="Filter files..."
            className="w-full bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 placeholder-slate-400 rounded-lg py-1.5 pl-8 pr-7 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition-all"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFilterQuery('');
            }}
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Clear filter"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Filtered File Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {filteredData.length > 0 ? (
          <div className="space-y-0.5">
            {filteredData.map((item) => (
              <FileItem
                key={item.path}
                item={item}
                level={0}
                activePath={activePath}
                filterQuery={filterQuery}
                showDates={showDates}
                onSelect={(file) => onSelectFile(file)}
                onRenameEntry={onRenameEntry}
                onRequestDelete={setPendingDelete}
                onStartCreateInRoot={(rootPath, rootName) => {
                  setCreateMode('file');
                  setCreatePath('');
                  setCreateRoot(rootPath);
                  setCreateRootLabel(rootName);
                }}
                onRemoveRoot={onRemoveRoot}
              />
            ))}
          </div>
        ) : filterQuery.trim() ? (
          <div className="px-4 py-8 text-center text-slate-400">
            <Search className="mx-auto mb-2 opacity-40" size={26} />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No matching files
            </p>
            <p className="text-[11px] mt-0.5">
              Use <span className="font-mono">⌘K</span> to search inside docs
            </p>
          </div>
        ) : (
          <div className="px-4 py-10 text-center">
            <FileText className="mx-auto mb-2 text-slate-300 dark:text-slate-600" size={28} />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No markdown files found
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Click + above to create your first doc
            </p>
          </div>
        )}
      </div>

      {/* Footer status & reindex button */}
      <div className="px-3 py-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              searchStatus?.fts5_available ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
          />
          <span
            className="truncate"
            title={
              searchStatus?.fts5_available
                ? `Indexed with SQLite FTS5 (${searchStatus.indexed_files} docs)${searchStatus.watcher_active ? ' · Live auto-sync active' : ''}`
                : 'Searching files directly on disk'
            }
          >
            {searchStatus?.fts5_available
              ? `${
                  (searchStatus?.root_count || 1) > 1
                    ? `${searchStatus.root_count} folders · `
                    : ''
                }${searchStatus.indexed_files} ${searchStatus.indexed_files === 1 ? 'doc' : 'docs'}${searchStatus.watcher_active ? ' · Live' : ''}`
              : 'Live file scan'}
          </span>
        </div>
        {searchStatus?.fts5_available && onReindex && (
          <button
            type="button"
            onClick={onReindex}
            disabled={isReindexing}
            className="p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded transition-colors disabled:opacity-50"
            title="Rebuild search index"
            aria-label="Rebuild search index"
          >
            <RefreshCw size={12} className={isReindexing ? 'animate-spin' : ''} />
          </button>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          onClick={() => setPendingDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Delete {pendingDelete.type === 'directory' ? 'folder' : 'file'}?
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              This will permanently remove{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200 font-medium">
                {pendingDelete.name}
              </span>
              {pendingDelete.type === 'directory' ? ' and all its contents' : ''} from disk.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 hover:bg-red-700 text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
