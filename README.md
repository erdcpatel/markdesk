# MarkDesk

A local-first Markdown documentation viewer and editor for macOS, Windows, and Linux with instant search, multi-folder workspaces, Mermaid diagrams, and offline split-view editing.

[![PyPI version](https://img.shields.io/pypi/v/markdesk)](https://pypi.org/project/markdesk/)
[![Python versions](https://img.shields.io/pypi/pyversions/markdesk)](https://pypi.org/project/markdesk/)
[![License](https://img.shields.io/github/license/erdcpatel/markdesk)](https://github.com/erdcpatel/markdesk/blob/main/LICENSE)

## Why MarkDesk?

- **Instant search across folders:** Search one or multiple local doc folders simultaneously with BM25 ranking, jump-to-match highlighting, and a `⌘K` Command Palette (`Instant Search`).
- **Seamless single ↔ multi-folder workspaces:** Open one folder cleanly or mount multiple folders side by side with native OS folder picking, persistent folder restoration, and live `watchdog` + SSE sync.
- **Rich, safe Markdown rendering:** GitHub Flavored Markdown, callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), extended task markers (`[!]`, `[?]`, `[/]`, `[-]`), KaTeX math, syntax-highlighted code blocks, and Mermaid diagrams with zoomable fullscreen views.
- **Built for daily reading & editing:** Bundled offline Monaco split-view editor, Back/Forward navigation history (`⌘[` / `⌘]`) with scroll restoration, reading width toggle (`Standard` / `Wide` / `Full`), resizable/collapsible Table of Contents, and unsaved-changes protection.
- **Zero-Node install & PWA support:** Ships with the prebuilt UI and demo docs inside the Python wheel—install as a standalone desktop window in Chrome, Edge, or Safari.

## Installation

```bash
pip install markdesk
```

For `uvx` zero-install usage, upgrading, running from a Git checkout, developer setup, and troubleshooting, see the [Installation Guide](https://github.com/erdcpatel/markdesk/blob/main/docs/installation.md).

## Quickstart

Launch the bundled interactive demo workspace or point MarkDesk at your own folder:

```bash
# Try all features in a temporary demo workspace
markdesk --demo

# Open your own Markdown docs folder (defaults to current directory)
markdesk --docs /path/to/your/docs
```

Or run with zero installation using [`uvx`](https://docs.astral.sh/uv/):

```bash
uvx markdesk --demo
```

## Documentation

- [Installation Guide](https://github.com/erdcpatel/markdesk/blob/main/docs/installation.md) — `uvx`, upgrades, running from source, dev mode, and troubleshooting
- [Usage & Features Guide](https://github.com/erdcpatel/markdesk/blob/main/docs/usage.md) — CLI options, multi-folder workspaces, keyboard shortcuts, PWA install, and security
- [Releases](https://github.com/erdcpatel/markdesk/releases) — version history and release notes
- [Issue Tracker](https://github.com/erdcpatel/markdesk/issues) — bug reports and feature requests

## License

Licensed under the MIT License. See [LICENSE](https://github.com/erdcpatel/markdesk/blob/main/LICENSE) for details.
