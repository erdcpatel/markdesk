import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, FileText, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';

export default function TabBar({
  tabs,
  activeTabId,
  onTabClick,
  onCloseTab,
  onCloseOthers,
  onCloseAll,
}) {
  const scrollContainerRef = useRef(null);
  const menuRef = useRef(null);
  const [showMenu, setShowMenu] = useState(false);

  const scrollTabs = (direction) => {
    if (scrollContainerRef.current) {
      const scrollAmount = 220;
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  useEffect(() => {
    const activeElement = scrollContainerRef.current?.querySelector('[data-tab-active="true"]');
    if (activeElement) {
      activeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [activeTabId]);

  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setShowMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showMenu]);

  // Detect duplicate tab filenames so we can show a subtle parent/root hint
  const nameCounts = useMemo(() => {
    const map = new Map();
    for (const t of tabs) {
      map.set(t.name, (map.get(t.name) || 0) + 1);
    }
    return map;
  }, [tabs]);

  const getTabDisambiguator = (tab) => {
    if ((nameCounts.get(tab.name) || 0) <= 1) return '';
    if (tab.root_name) return tab.root_name;
    const parts = (tab.relative_path || tab.path || '').split(/[\\/]/).filter(Boolean);
    parts.pop(); // drop filename
    return parts.pop() || '';
  };

  return (
    <div className="flex bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 h-10 items-center relative shrink-0 no-print">
      {tabs.length > 5 && (
        <button
          onClick={() => scrollTabs('left')}
          className="h-full px-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors border-r border-slate-200 dark:border-slate-800"
          aria-label="Scroll tabs left"
        >
          <ChevronLeft size={15} />
        </button>
      )}

      <div
        ref={scrollContainerRef}
        className="flex overflow-x-auto scrollbar-hide flex-1 h-full"
      >
        {tabs.map((tab) => {
          const isActive = tab.path === activeTabId;
          const isDirty = tab.content !== tab.originalContent;
          const hint = getTabDisambiguator(tab);
          const tooltip = tab.root_name
            ? `${tab.root_name}/${tab.relative_path || tab.name}`
            : tab.relative_path || tab.path;
          return (
            <div
              key={tab.path}
              data-tab-active={isActive}
              onClick={() => onTabClick(tab.path)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.path);
                }
              }}
              role="tab"
              aria-selected={isActive}
              title={tooltip}
              className={`group relative flex items-center px-3.5 h-full border-r border-slate-200/80 dark:border-slate-800 min-w-[130px] max-w-[240px] cursor-pointer text-[13px] select-none transition-colors shrink-0 ${
                isActive
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-0 right-0 h-[2px] bg-blue-500" />
              )}
              <FileText
                size={13}
                className={`mr-2 shrink-0 ${
                  isActive ? 'text-blue-500 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span className="truncate flex-1 min-w-0">
                {tab.name}
                {hint && (
                  <span className="ml-1 text-[10.5px] font-normal text-slate-400 dark:text-slate-500">
                    · {hint}
                  </span>
                )}
              </span>
              {isDirty && (
                <span
                  className="ml-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                  title="Unsaved changes"
                />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.path);
                }}
                aria-label={`Close ${tab.name}`}
                className={`ml-1.5 p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity ${
                  isActive ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-70 hover:opacity-100'
                }`}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>

      {tabs.length > 5 && (
        <button
          onClick={() => scrollTabs('right')}
          className="h-full px-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors border-l border-slate-200 dark:border-slate-800"
          aria-label="Scroll tabs right"
        >
          <ChevronRight size={15} />
        </button>
      )}

      {tabs.length > 1 && (onCloseOthers || onCloseAll) && (
        <div className="relative h-full border-l border-slate-200 dark:border-slate-800 shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setShowMenu((prev) => !prev)}
            className="h-full px-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            title="Tab actions"
            aria-label="Tab actions"
            aria-expanded={showMenu}
          >
            <MoreHorizontal size={15} />
          </button>
          {showMenu && (
            <div className="absolute right-1 top-full mt-1 w-36 py-1 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 z-30">
              {onCloseOthers && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onCloseOthers();
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Close others
                </button>
              )}
              {onCloseAll && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    onCloseAll();
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                >
                  Close all
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
