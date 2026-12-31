import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import mermaid from 'mermaid';
import {
  X,
  Maximize2,
  Copy,
  Check,
  Clock,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Printer,
  Share,
  Link2,
  MoveHorizontal,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertTriangle,
  HelpCircle,
  MinusCircle,
  Info,
  Lightbulb,
  AlertCircle,
  ShieldAlert,
  ArrowLeft,
  ArrowRight,
  ListTree,
  Hash,
} from 'lucide-react';

const EXTENDED_TASK_MARKERS = {
  '!': {
    Icon: AlertTriangle,
    className: 'text-amber-500 dark:text-amber-400',
    title: 'Important',
    strike: false,
  },
  '?': {
    Icon: HelpCircle,
    className: 'text-blue-500 dark:text-blue-400',
    title: 'Question / needs review',
    strike: false,
  },
  '/': {
    Icon: Clock,
    className: 'text-amber-500 dark:text-amber-400',
    title: 'In progress',
    strike: false,
  },
  '-': {
    Icon: MinusCircle,
    className: 'text-slate-400 dark:text-slate-500',
    title: 'Cancelled / skipped',
    strike: true,
  },
};

const CALLOUT_STYLES = {
  NOTE: {
    Icon: Info,
    label: 'Note',
    box: 'border-l-blue-500 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60',
    title: 'text-blue-700 dark:text-blue-300',
  },
  TIP: {
    Icon: Lightbulb,
    label: 'Tip',
    box: 'border-l-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60',
    title: 'text-emerald-700 dark:text-emerald-300',
  },
  IMPORTANT: {
    Icon: AlertCircle,
    label: 'Important',
    box: 'border-l-violet-500 bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900/60',
    title: 'text-violet-700 dark:text-violet-300',
  },
  WARNING: {
    Icon: AlertTriangle,
    label: 'Warning',
    box: 'border-l-amber-500 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60',
    title: 'text-amber-700 dark:text-amber-300',
  },
  CAUTION: {
    Icon: ShieldAlert,
    label: 'Caution',
    box: 'border-l-red-500 bg-red-50/70 dark:bg-red-950/30 border border-red-200/70 dark:border-red-900/60',
    title: 'text-red-700 dark:text-red-300',
  },
};
import {
  extractHeadings,
  resolveImageSrc,
  resolveMarkdownLink,
  slugifyHeading,
} from '../utils/markdown';
import TableOfContents from './TableOfContents';

class PreviewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Preview render error:', error, info);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 bg-red-50 dark:bg-red-950/40 rounded-xl border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
          <h3 className="font-semibold mb-2">Failed to render preview</h3>
          <pre className="whitespace-pre-wrap text-xs font-mono">{String(this.state.error)}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const ImageModal = ({ src, alt, isDiagram = false, isDark = false, onClose }) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      if (e.key === '-') setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
      if (e.key === '0') setZoom(1);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleWheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom((z) => Math.min(3, Math.max(0.5, +(z + delta).toFixed(2))));
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col p-4 sm:p-6 backdrop-blur-sm ${
        isDark ? 'bg-slate-950/85' : 'bg-slate-900/55'
      }`}
      onClick={onClose}
      onWheel={handleWheel}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-3 mb-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3 py-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-sm truncate">
          {alt || 'Preview'}
        </div>
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-sm">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Zoom out (-)"
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>
          <span className="min-w-[46px] text-center text-xs font-mono font-medium text-slate-700 dark:text-slate-200 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Zoom in (+)"
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Reset zoom (0)"
              aria-label="Reset zoom"
            >
              <RotateCcw size={14} />
            </button>
          )}
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 transition-colors"
            title="Close (Esc)"
            aria-label="Close fullscreen preview"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Diagram / Image Canvas */}
      <div
        className={`flex-1 min-h-0 overflow-auto rounded-2xl border shadow-2xl flex p-6 sm:p-10 ${
          isDiagram
            ? isDark
              ? 'bg-slate-900 border-slate-700'
              : 'bg-white border-slate-200'
            : isDark
            ? 'bg-slate-900/90 border-slate-700'
            : 'bg-white/95 border-slate-200'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={src}
          alt={alt}
          style={{
            width: isDiagram ? `${Math.round(zoom * 100)}%` : undefined,
            transform: !isDiagram && zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: 'center center',
          }}
          className={
            isDiagram
              ? 'm-auto max-w-none h-auto min-w-[280px] transition-[width] duration-150'
              : 'm-auto max-w-full max-h-full object-contain rounded-lg transition-transform duration-150'
          }
        />
      </div>
    </div>
  );
};

const CodeBlock = ({ language, rawCode, children }) => {
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fontSize, setFontSize] = useState(14);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
      if (e.key === '+' || e.key === '=') setFontSize((s) => Math.min(22, s + 1));
      if (e.key === '-') setFontSize((s) => Math.max(11, s - 1));
      if (e.key === '0') setFontSize(14);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isFullscreen]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <>
      <div className="my-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-sm">
        <div className="flex items-center justify-between px-4 py-2 bg-slate-800/80 border-b border-slate-700/80 text-xs">
          <span className="font-mono text-slate-300 lowercase">
            {language || 'text'}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-white transition-colors"
              title="View code fullscreen"
              aria-label="View code fullscreen"
            >
              <Maximize2 size={13} />
            </button>
          </div>
        </div>
        <pre className="!border-0 !rounded-none !m-0">{children}</pre>
      </div>

      {isFullscreen && (
        <div
          className="fixed inset-0 z-50 flex flex-col p-4 sm:p-6 bg-slate-950/85 backdrop-blur-sm no-print"
          onClick={() => setIsFullscreen(false)}
        >
          <div
            className="flex items-center justify-between gap-3 mb-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 lowercase shadow-sm">
              {language || 'text'}
            </div>
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-700 shadow-sm">
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(11, s - 1))}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition-colors"
                title="Decrease font size (-)"
                aria-label="Decrease font size"
              >
                <ZoomOut size={15} />
              </button>
              <span className="min-w-[40px] text-center text-xs font-mono text-slate-200 tabular-nums">
                {fontSize}px
              </span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(22, s + 1))}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition-colors"
                title="Increase font size (+)"
                aria-label="Increase font size"
              >
                <ZoomIn size={15} />
              </button>
              {fontSize !== 14 && (
                <button
                  type="button"
                  onClick={() => setFontSize(14)}
                  className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition-colors"
                  title="Reset font size (0)"
                  aria-label="Reset font size"
                >
                  <RotateCcw size={14} />
                </button>
              )}
              <div className="w-px h-4 bg-slate-700 mx-0.5" />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-200 hover:bg-slate-800 transition-colors"
              >
                {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-red-950/60 hover:text-red-400 transition-colors"
                title="Close (Esc)"
                aria-label="Close fullscreen code"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 overflow-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: `${fontSize}px`, lineHeight: 1.65 }}>
              {children}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const MermaidBlock = ({ code, isDark, onImageClick }) => {
  const ref = useRef(null);
  const [svg, setSvg] = useState('');
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const trimmedCode = (code || '').trim();

  useEffect(() => {
    if (!trimmedCode) return;

    let cancelled = false;
    const id = 'mermaid-' + Math.random().toString(36).slice(2, 11);

    const cleanupMermaidTemp = () => {
      document.getElementById(`d${id}`)?.remove();
      document.getElementById(id)?.remove();
    };

    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      theme: isDark ? 'dark' : 'default',
      securityLevel: 'strict',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
    });

    mermaid
      .render(id, trimmedCode)
      .then(({ svg: rendered }) => {
        cleanupMermaidTemp();
        if (!cancelled) {
          setSvg(rendered);
          setError(null);
        }
      })
      .catch((e) => {
        cleanupMermaidTemp();
        if (!cancelled) {
          setSvg('');
          const msg = e?.message || String(e) || 'Invalid Mermaid syntax';
          setError(msg.split('\n')[0].slice(0, 220));
        }
      });

    return () => {
      cancelled = true;
      cleanupMermaidTemp();
    };
  }, [trimmedCode, isDark]);

  const displayError = trimmedCode ? error : 'Empty Mermaid diagram block.';
  const handleFullscreen = () => {
    if (displayError) return;
    const svgElement = ref.current?.querySelector('svg');
    if (!svgElement) return;
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgElement);
    const svgDataUrl =
      'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));
    onImageClick({ src: svgDataUrl, alt: 'Mermaid Diagram', isDiagram: true });
  };

  const handleCopySource = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  if (displayError) {
    return (
      <div className="my-5 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 border-b border-amber-200 dark:border-amber-800/60 text-xs">
          <span className="font-semibold text-amber-800 dark:text-amber-300">
            Mermaid syntax error
          </span>
          <button
            type="button"
            onClick={handleCopySource}
            className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 hover:underline"
            aria-label="Copy diagram source"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy source'}
          </button>
        </div>
        <div className="px-4 py-2 text-xs text-amber-900/90 dark:text-amber-200/90 font-mono">
          {displayError}
        </div>
        {code?.trim() && (
          <pre className="!m-0 !rounded-none !border-0 !border-t !border-amber-200/80 dark:!border-amber-800/60 !text-xs">
            <code>{code}</code>
          </pre>
        )}
      </div>
    );
  }

  return (
    <div className="mermaid-diagram my-6 p-5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:shadow-md transition-all group relative">
      <div
        className="w-full overflow-x-auto cursor-pointer"
        ref={ref}
        dangerouslySetInnerHTML={{ __html: svg }}
        onClick={handleFullscreen}
      />
      <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={handleCopySource}
          className="p-1.5 bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 shadow-sm"
          title="Copy diagram source"
          aria-label="Copy diagram source"
        >
          {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
        </button>
        <button
          type="button"
          onClick={handleFullscreen}
          className="p-1.5 bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 shadow-sm"
          title="View fullscreen"
          aria-label="View diagram fullscreen"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
};

function extractTextFromChildren(children) {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(extractTextFromChildren).join('');
  }
  if (React.isValidElement(children) && children.props?.children) {
    return extractTextFromChildren(children.props.children);
  }
  return '';
}

const READING_WIDTH_KEY = 'mdReader.readingWidth';
const TOC_COLLAPSED_KEY = 'mdReader.tocCollapsed';
const READING_WIDTH_OPTIONS = [
  { id: 'standard', label: 'Standard', maxWidth: 'max-w-4xl', title: 'Standard reading width (896px) — click for Wide' },
  { id: 'wide', label: 'Wide', maxWidth: 'max-w-6xl', title: 'Wide reading width (1152px) — click for Full' },
  { id: 'full', label: 'Full', maxWidth: 'max-w-none', title: 'Full screen width — click for Standard' },
];

export default function Preview({
  content,
  metadata = null,
  isDark = false,
  showToc = true,
  searchMatch = null,
  onClearSearchMatch = null,
  onOpenRelativeFile = null,
  canGoBack = false,
  canGoForward = false,
  onGoBack = null,
  onGoForward = null,
  onScrollGetterChange = null,
  restoreScroll = null,
  onClearRestoreScroll = null,
}) {
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [activeHeadingId, setActiveHeadingId] = useState(null);
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [copiedHeadingId, setCopiedHeadingId] = useState(null);
  const [isTocCollapsed, setIsTocCollapsed] = useState(() => {
    try {
      return localStorage.getItem(TOC_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [readingWidth, setReadingWidth] = useState(() => {
    try {
      const saved = localStorage.getItem(READING_WIDTH_KEY);
      return READING_WIDTH_OPTIONS.some((o) => o.id === saved) ? saved : 'standard';
    } catch {
      return 'standard';
    }
  });
  const scrollRef = useRef(null);
  const articleRef = useRef(null);
  const exportMenuRef = useRef(null);

  // Expose live scroll position getter so parent can save it before navigation jumps
  useEffect(() => {
    if (!onScrollGetterChange) return;
    onScrollGetterChange(() => scrollRef.current?.scrollTop ?? 0);
    return () => {
      onScrollGetterChange(null);
    };
  }, [onScrollGetterChange]);

  // Restore scroll position when navigating Back / Forward across files
  useEffect(() => {
    if (!restoreScroll || !metadata?.path || restoreScroll.path !== metadata.path) return;
    const targetTop = restoreScroll.scrollTop ?? 0;
    const raf1 = requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = targetTop;
      }
      if (onClearRestoreScroll) onClearRestoreScroll();
    });
    return () => cancelAnimationFrame(raf1);
  }, [restoreScroll, metadata?.path, onClearRestoreScroll]);

  const currentWidthOption =
    READING_WIDTH_OPTIONS.find((o) => o.id === readingWidth) || READING_WIDTH_OPTIONS[0];

  const cycleReadingWidth = () => {
    const idx = READING_WIDTH_OPTIONS.findIndex((o) => o.id === readingWidth);
    const next = READING_WIDTH_OPTIONS[(idx + 1) % READING_WIDTH_OPTIONS.length];
    setReadingWidth(next.id);
    try {
      localStorage.setItem(READING_WIDTH_KEY, next.id);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!showExportMenu) return;
    const handleClickOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setShowExportMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setShowExportMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showExportMenu]);

  const handleCopyRelativePath = async () => {
    if (!metadata?.relative_path) return;
    try {
      await navigator.clipboard.writeText(metadata.relative_path);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const headings = useMemo(() => extractHeadings(content), [content]);

  // Jump-to-match & briefly pulse the matching block when opened from search
  useEffect(() => {
    if (!searchMatch || !articleRef.current) return;

    let bestEl = null;
    const findAndScroll = (applyHighlight) => {
      const container = articleRef.current;
      if (!container) return;

      if (!bestEl || !container.contains(bestEl)) {
        const terms = (searchMatch.highlights || []).map((t) => t.toLowerCase()).filter(Boolean);
        const headingSlug = searchMatch.heading ? slugifyHeading(searchMatch.heading) : null;
        const candidates = container.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, td, pre');

        if (terms.length > 0) {
          for (const el of candidates) {
            const text = (el.textContent || '').toLowerCase();
            if (terms.every((t) => text.includes(t))) {
              bestEl = el;
              break;
            }
          }
          if (!bestEl) {
            for (const el of candidates) {
              const text = (el.textContent || '').toLowerCase();
              if (terms.some((t) => text.includes(t))) {
                bestEl = el;
                break;
              }
            }
          }
        }

        if (!bestEl && headingSlug) {
          bestEl = container.querySelector(`#${CSS.escape(headingSlug)}`);
        }
      }

      if (bestEl) {
        bestEl.scrollIntoView({ behavior: applyHighlight ? 'smooth' : 'auto', block: 'center' });
        if (applyHighlight) {
          bestEl.classList.remove('search-match-highlight');
          void bestEl.offsetWidth;
          bestEl.classList.add('search-match-highlight');
        }
      }
    };

    const timer1 = setTimeout(() => findAndScroll(true), 120);
    // Re-center once async Mermaid SVGs finish expanding
    const timer2 = setTimeout(() => {
      findAndScroll(false);
      if (onClearSearchMatch) onClearSearchMatch();
    }, 520);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [searchMatch, content, onClearSearchMatch]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(content || '');
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  // Track active heading while scrolling
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || headings.length === 0) return;

    const handleScroll = () => {
      const containerTop = container.getBoundingClientRect().top;
      let current = headings[0]?.id || null;
      for (const h of headings) {
        const el = container.querySelector(`#${CSS.escape(h.id)}`);
        if (el) {
          const offset = el.getBoundingClientRect().top - containerTop;
          if (offset <= 80) {
            current = h.id;
          }
        }
      }
      setActiveHeadingId(current);
    };

    handleScroll();
    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [headings]);

  const handleNavigate = useCallback((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveHeadingId(id);
    }
  }, []);

  const toggleTocCollapsed = () => {
    setIsTocCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TOC_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Heading ID de-duplication tracker per render pass
  const headingSeen = new Map();
  const makeHeadingComponent = (Tag) => {
    return function Heading({ children, ...props }) {
      const text = extractTextFromChildren(children);
      const base = slugifyHeading(text) || 'section';
      const count = headingSeen.get(base) || 0;
      headingSeen.set(base, count + 1);
      const id = count === 0 ? base : `${base}-${count}`;
      const isCopied = copiedHeadingId === id;
      return (
        <Tag id={id} className="group/heading scroll-mt-4" {...props}>
          {children}
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              handleNavigate(id);
              try {
                await navigator.clipboard.writeText(`#${id}`);
                setCopiedHeadingId(id);
                setTimeout(() => setCopiedHeadingId((curr) => (curr === id ? null : curr)), 1500);
              } catch {
                // Clipboard unavailable
              }
            }}
            className="ml-2 inline-flex items-center align-middle opacity-0 group-hover/heading:opacity-100 focus:opacity-100 text-slate-400 hover:text-blue-500 dark:hover:text-blue-400 transition-opacity no-print"
            title={isCopied ? 'Copied anchor!' : `Copy link to #${id}`}
            aria-label={`Copy link to ${text}`}
          >
            {isCopied ? <Check size={14} className="text-emerald-500" /> : <Hash size={14} />}
          </button>
        </Tag>
      );
    };
  };

  const components = {
    h1: makeHeadingComponent('h1'),
    h2: makeHeadingComponent('h2'),
    h3: makeHeadingComponent('h3'),
    pre({ children }) {
      const childArray = React.Children.toArray(children);
      const child = childArray[0];
      if (React.isValidElement(child)) {
        const className = child.props?.className || '';
        const match = /language-([\w-]+)/.exec(className);
        const language = match ? match[1] : '';
        const rawCode = extractTextFromChildren(child.props?.children).replace(/\n$/, '');

        const looksLikeMermaid =
          !language &&
          /^(graph |flowchart |sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie |gitGraph)/.test(
            rawCode.trim()
          );

        if (language === 'mermaid' || looksLikeMermaid) {
          return (
            <MermaidBlock
              code={rawCode.trim()}
              isDark={isDark}
              onImageClick={setFullscreenImage}
            />
          );
        }

        return (
          <CodeBlock language={language} rawCode={rawCode}>
            <pre>{child}</pre>
          </CodeBlock>
        );
      }
      return <pre>{children}</pre>;
    },
    a({ href, children, ...props }) {
      const resolved = resolveMarkdownLink(href, metadata?.relative_path || '');
      if (resolved) {
        return (
          <a
            href={href}
            onClick={(e) => {
              e.preventDefault();
              if (resolved.isAnchorOnly && resolved.hash) {
                handleNavigate(slugifyHeading(resolved.hash));
              } else if (onOpenRelativeFile) {
                onOpenRelativeFile(resolved.relativePath, resolved.hash, metadata?.root_path || '');
              }
            }}
            {...props}
          >
            {children}
          </a>
        );
      }
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
          {children}
        </a>
      );
    },
    img({ src, alt, ...props }) {
      const resolvedSrc = resolveImageSrc(src, metadata?.relative_path || '', metadata?.root_path || '');
      return (
        <span className="relative inline-block group my-4">
          <img
            src={resolvedSrc}
            alt={alt}
            className="max-w-full h-auto rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer transition-all hover:shadow-lg"
            onClick={() => setFullscreenImage({ src: resolvedSrc, alt })}
            {...props}
          />
          <button
            type="button"
            onClick={() => setFullscreenImage({ src: resolvedSrc, alt })}
            className="absolute top-2.5 right-2.5 p-1.5 bg-slate-900/70 hover:bg-slate-900 rounded-lg text-white opacity-0 group-hover:opacity-100 transition-opacity"
            title="View fullscreen"
          >
            <Maximize2 size={14} />
          </button>
        </span>
      );
    },
    li({ children, className, ...props }) {
      const childArray = React.Children.toArray(children);
      if (childArray.length > 0 && typeof childArray[0] === 'string') {
        const match = /^\[([!?/-])\]\s+([\s\S]*)$/.exec(childArray[0]);
        if (match) {
          const marker = EXTENDED_TASK_MARKERS[match[1]];
          const { Icon } = marker;
          const restFirst = match[2];
          const remaining = [restFirst, ...childArray.slice(1)];
          return (
            <li
              className={`!list-none -ml-5 flex items-start gap-2 ${
                marker.strike ? 'line-through text-slate-400 dark:text-slate-500' : ''
              } ${className || ''}`}
              {...props}
            >
              <Icon
                size={15}
                className={`mt-1 shrink-0 ${marker.className}`}
                title={marker.title}
                aria-label={marker.title}
              />
              <span className="flex-1 min-w-0">{remaining}</span>
            </li>
          );
        }
      }
      return (
        <li className={className} {...props}>
          {children}
        </li>
      );
    },
    blockquote({ children, ...props }) {
      const childArray = React.Children.toArray(children);
      const firstParaIdx = childArray.findIndex(
        (c) => React.isValidElement(c) && c.props?.children != null
      );
      const firstPara = firstParaIdx >= 0 ? childArray[firstParaIdx] : null;
      if (firstPara) {
        const paraChildren = React.Children.toArray(firstPara.props.children);
        const firstText = paraChildren[0];
        if (typeof firstText === 'string') {
          const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?([\s\S]*)$/i.exec(firstText);
          if (match) {
            const type = match[1].toUpperCase();
            const style = CALLOUT_STYLES[type];
            const { Icon } = style;
            const afterTag = match[2];
            const newParaChildren = afterTag
              ? [afterTag, ...paraChildren.slice(1)]
              : paraChildren.slice(1);
            const hasBodyInFirstPara = newParaChildren.length > 0;
            const restBlocks = childArray.slice(firstParaIdx + 1);

            return (
              <div
                className={`my-5 rounded-xl border-l-4 px-4 py-3 text-sm not-italic ${style.box}`}
                role="note"
              >
                <div className={`flex items-center gap-2 font-semibold text-xs uppercase tracking-wide mb-1.5 ${style.title}`}>
                  <Icon size={14} className="shrink-0" />
                  <span>{style.label}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-200 [&>p:last-child]:mb-0">
                  {hasBodyInFirstPara && <p className="mb-2">{newParaChildren}</p>}
                  {restBlocks}
                </div>
              </div>
            );
          }
        }
      }
      return <blockquote {...props}>{children}</blockquote>;
    },
  };

  const breadcrumbs = metadata?.relative_path
    ? metadata.relative_path.split(/[\\/]/)
    : [];

  return (
    <div className="h-full w-full flex overflow-hidden bg-white dark:bg-slate-950">
      <div
        ref={scrollRef}
        className="flex-1 h-full overflow-y-auto px-6 sm:px-10 lg:px-14 py-8 print-container"
      >
        <div className={`${currentWidthOption.maxWidth} mx-auto transition-[max-width] duration-200`}>
          {/* Document Meta Strip */}
          {metadata && (
            <div className="mb-6 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 no-print">
              <div className="flex items-center gap-1 flex-wrap font-mono text-[11.5px] min-w-0">
                {(onGoBack || onGoForward) && (
                  <div className="inline-flex items-center gap-0.5 mr-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onGoBack}
                      disabled={!canGoBack}
                      className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      title="Back (⌘[ or Alt+←)"
                      aria-label="Go back"
                    >
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={onGoForward}
                      disabled={!canGoForward}
                      className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      title="Forward (⌘] or Alt+→)"
                      aria-label="Go forward"
                    >
                      <ArrowRight size={13} />
                    </button>
                    <span className="w-px h-3.5 bg-slate-200 dark:bg-slate-700 ml-1" />
                  </div>
                )}
                {breadcrumbs.map((segment, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && <ChevronRight size={12} className="text-slate-300 dark:text-slate-600" />}
                    <span
                      className={
                        i === breadcrumbs.length - 1
                          ? 'text-slate-800 dark:text-slate-200 font-medium'
                          : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      {segment}
                    </span>
                  </React.Fragment>
                ))}
              </div>
              <div className="flex items-center gap-2.5">
                {metadata.word_count != null && (
                  <span className="inline-flex items-center gap-1">
                    <BookOpen size={12} />
                    {metadata.word_count} words
                  </span>
                )}
                {metadata.reading_time_min != null && (
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} />
                    {metadata.reading_time_min} min read
                  </span>
                )}
                <span className="w-px h-3.5 bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  onClick={cycleReadingWidth}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                  title={currentWidthOption.title}
                  aria-label={`Reading width: ${currentWidthOption.label}. Click to change.`}
                >
                  <MoveHorizontal size={12} />
                  <span className="hidden sm:inline">{currentWidthOption.label}</span>
                </button>
                {showToc && isTocCollapsed && headings.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleTocCollapsed}
                    className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                    title="Show On This Page panel"
                    aria-label="Show On This Page panel"
                  >
                    <ListTree size={12} />
                    <span>Outline</span>
                  </button>
                )}
                <span className="w-px h-3.5 bg-slate-200 dark:bg-slate-700" />
                <div className="relative" ref={exportMenuRef}>
                  <button
                    type="button"
                    onClick={() => setShowExportMenu((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                      showExportMenu
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title="Export or copy options"
                    aria-expanded={showExportMenu}
                  >
                    <Share size={12} />
                    <span className="hidden sm:inline">Export</span>
                    <ChevronDown size={11} />
                  </button>
                  {showExportMenu && (
                    <div className="absolute right-0 mt-1.5 w-48 py-1 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 z-30">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleCopyMarkdown();
                          setTimeout(() => setShowExportMenu(false), 350);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                      >
                        {copiedMd ? <Check size={13} className="text-emerald-500 shrink-0" /> : <Copy size={13} className="text-slate-400 shrink-0" />}
                        <span>{copiedMd ? 'Copied!' : 'Copy Markdown'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          window.print();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                      >
                        <Printer size={13} className="text-slate-400 shrink-0" />
                        <span>Print / Save PDF</span>
                      </button>
                      {metadata.relative_path && (
                        <button
                          type="button"
                          onClick={async () => {
                            await handleCopyRelativePath();
                            setTimeout(() => setShowExportMenu(false), 350);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                        >
                          {copiedPath ? <Check size={13} className="text-emerald-500 shrink-0" /> : <Link2 size={13} className="text-slate-400 shrink-0" />}
                          <span>{copiedPath ? 'Path copied!' : 'Copy relative path'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div ref={articleRef} className="markdown-body">
            <PreviewErrorBoundary resetKey={metadata?.path || content?.slice(0, 64)}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeHighlight, [rehypeKatex, { throwOnError: false, strict: false }]]}
                components={components}
              >
                {content}
              </ReactMarkdown>
            </PreviewErrorBoundary>
          </div>
        </div>
      </div>

      {showToc && !isTocCollapsed && (
        <TableOfContents
          headings={headings}
          activeId={activeHeadingId}
          onNavigate={handleNavigate}
          onCollapse={toggleTocCollapsed}
        />
      )}

      {fullscreenImage && (
        <ImageModal
          src={fullscreenImage.src}
          alt={fullscreenImage.alt}
          isDiagram={Boolean(fullscreenImage.isDiagram)}
          isDark={isDark}
          onClose={() => setFullscreenImage(null)}
        />
      )}
    </div>
  );
}
