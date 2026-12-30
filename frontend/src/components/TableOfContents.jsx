import React, { useEffect, useRef, useState } from 'react';
import { ListTree, WrapText, PanelRightClose } from 'lucide-react';

const TOC_WIDTH_KEY = 'mdReader.tocWidth';
const TOC_WRAP_KEY = 'mdReader.tocWrap';
const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 200;
const MAX_WIDTH = 460;

export default function TableOfContents({ headings, activeId, onNavigate, onCollapse }) {
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(TOC_WIDTH_KEY));
      if (Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH) return saved;
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_WIDTH;
  });
  const [wrapText, setWrapText] = useState(() => {
    try {
      return localStorage.getItem(TOC_WRAP_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(DEFAULT_WIDTH);

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseMove = (e) => {
      const delta = startXRef.current - e.clientX;
      const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidthRef.current + delta));
      setWidth(next);
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setWidth((curr) => {
        try {
          localStorage.setItem(TOC_WIDTH_KEY, String(Math.round(curr)));
        } catch {
          // Ignore storage errors
        }
        return curr;
      });
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const toggleWrap = () => {
    setWrapText((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TOC_WRAP_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  if (!headings || headings.length === 0) return null;

  return (
    <aside
      className="hidden xl:flex flex-col shrink-0 relative border-l border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-5 overflow-y-auto no-print"
      style={{ width: `${width}px` }}
    >
      {/* Drag-to-resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize On This Page panel"
        title="Drag to resize (double-click to reset)"
        onMouseDown={(e) => {
          e.preventDefault();
          startXRef.current = e.clientX;
          startWidthRef.current = width;
          setIsDragging(true);
        }}
        onDoubleClick={() => {
          setWidth(DEFAULT_WIDTH);
          try {
            localStorage.setItem(TOC_WIDTH_KEY, String(DEFAULT_WIDTH));
          } catch {
            // Ignore storage errors
          }
        }}
        className={`absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 cursor-col-resize z-10 transition-colors ${
          isDragging ? 'bg-blue-500/60' : 'hover:bg-blue-500/40'
        }`}
      />

      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 min-w-0">
          <ListTree size={13} className="shrink-0" />
          <span className="truncate">On This Page</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={toggleWrap}
            aria-pressed={wrapText}
            title={wrapText ? 'Truncate long headings' : 'Wrap long headings'}
            aria-label={wrapText ? 'Truncate long headings' : 'Wrap long headings'}
            className={`p-1 rounded transition-colors shrink-0 ${
              wrapText
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <WrapText size={13} />
          </button>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Hide On This Page panel"
              aria-label="Hide On This Page panel"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <PanelRightClose size={13} />
            </button>
          )}
        </div>
      </div>

      <nav className="space-y-1">
        {headings.map((h) => {
          const isActive = h.id === activeId;
          const indent = h.level === 1 ? 'pl-0' : h.level === 2 ? 'pl-3' : 'pl-6';
          return (
            <button
              key={h.id}
              onClick={() => onNavigate(h.id)}
              className={`w-full text-left text-[12.5px] leading-snug py-1 pr-2 rounded-r transition-colors border-l-2 ${indent} ${
                isActive
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400 font-medium'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title={h.text}
            >
              <span className={wrapText ? 'block break-words' : 'block truncate'}>{h.text}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
