/**
 * Copy a slim, Markdown-only subset of `monaco-editor/min/vs` into `public/monaco/vs`
 * so MarkDesk Edit mode works 100% offline with minimal bundle/wheel size (~1 MB zipped).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const srcRoot = path.join(frontendDir, 'node_modules', 'monaco-editor', 'min', 'vs');
const destRoot = path.join(frontendDir, 'public', 'monaco', 'vs');

if (!fs.existsSync(srcRoot)) {
  console.error('monaco-editor/min/vs not found at:', srcRoot);
  process.exit(1);
}

// Clean previous copy so stale hashed files never accumulate on upgrade
fs.rmSync(destRoot, { recursive: true, force: true });
fs.mkdirSync(destRoot, { recursive: true });

function shouldCopy(relPosix) {
  // Always skip heavy non-Markdown worker bundles inside assets/ and non-English NLS packs
  if (relPosix.startsWith('nls/')) return false;
  if (
    relPosix.startsWith('assets/') &&
    !relPosix.startsWith('assets/editor.worker-') &&
    !relPosix.startsWith('assets/editorWebWorkerMain-')
  ) {
    return false;
  }

  return (
    relPosix === 'loader.js' ||
    relPosix === 'editor.js' ||
    relPosix === 'nls.messages-loader.js' ||
    relPosix === 'basic-languages/monaco.contribution.js' ||
    relPosix.startsWith('editor/') ||
    (relPosix.startsWith('editor-') && relPosix.endsWith('.js')) ||
    (relPosix.startsWith('markdown-') && relPosix.endsWith('.js')) ||
    (relPosix.startsWith('toggleHighContrast-') && relPosix.endsWith('.js')) ||
    (relPosix.startsWith('monaco.contribution-') && relPosix.endsWith('.js')) ||
    (relPosix.startsWith('index-') && relPosix.endsWith('.js')) ||
    (relPosix.endsWith('.js') && relPosix.includes('.worker-') && !relPosix.includes('/')) ||
    relPosix.startsWith('assets/editor.worker-') ||
    relPosix.startsWith('assets/editorWebWorkerMain-') ||
    relPosix.startsWith('basic-languages/markdown/')
  );
}

let count = 0;
let totalBytes = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }
    const relPosix = path.relative(srcRoot, fullPath).split(path.sep).join('/');
    if (!shouldCopy(relPosix)) continue;
    const outPath = path.join(destRoot, relPosix);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.copyFileSync(fullPath, outPath);
    totalBytes += fs.statSync(fullPath).size;
    count += 1;
  }
}

walk(srcRoot);
console.log(
  `Copied slim Markdown-only Monaco: ${count} files (${(totalBytes / (1024 * 1024)).toFixed(2)} MB raw) -> public/monaco/vs`
);
