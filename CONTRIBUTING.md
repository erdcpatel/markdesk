# Contributing to MarkDesk

Thank you for considering contributing to **MarkDesk**!

## Code of Conduct

By participating in this project, you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security Reports

Please **do not** open public issues for security vulnerabilities. Follow [SECURITY.md](SECURITY.md) for private reporting.

## Prerequisites

- **Python 3.13+**
- **Node.js 22.12+** and npm *(only needed when modifying `frontend/`)*
- **Git**

## Development Setup

```bash
git clone https://github.com/YOUR_USERNAME/markdesk.git
cd markdesk
git remote add upstream https://github.com/erdcpatel/markdesk.git

# Backend dependencies
pip install -r backend/requirements.txt

# Frontend dependencies (only if changing UI)
cd frontend && npm ci && cd ..

# Start FastAPI (--reload on 8765) + Vite dev server (5178) together
python run.py --dev
```

## Development Workflow

1. Create a branch from `main` (e.g., `feat/short-description`, `fix/short-description`, `docs/short-description`).
2. Keep changes focused and follow repository rules in [AGENTS.md](AGENTS.md).
3. If you edit anything in `frontend/src/`, `frontend/index.html`, or `frontend/public/`, run `cd frontend && npm run build` and commit the updated `frontend/dist/`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
5. Never commit runtime artifacts (`.search_index/`, `.pids/`, `logs/`, `__pycache__/`, `.pytest_cache/`, `node_modules/`).

## Verification Before Opening a PR

```bash
# Backend syntax & tests
python -m py_compile src/markdesk/main.py src/markdesk/cli.py src/markdesk/search_index.py src/markdesk/watcher.py
cd backend && python -m pytest -v

# Frontend production build (updates committed dist/)
cd ../frontend && npm run build

# Package build check (optional, runs in CI)
cd .. && python -m build && twine check dist/*
```

When validating UI changes, check **Light Mode**, **Dark Mode**, **`⌘K` Command Palette**, and zero console/network errors.

## Reporting Bugs & Suggesting Features

Use our GitHub issue templates:
- [Bug Report](https://github.com/erdcpatel/markdesk/issues/new?template=bug_report.yml)
- [Feature Request](https://github.com/erdcpatel/markdesk/issues/new?template=feature_request.yml)

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
