# GridSense AI frontend

React + Vite role-based electricity distribution decision-support prototype for PS03. Everything is synthetic; no equipment control, public messages or automatic dispatch.

## Run the frontend

From the repository root, with Node.js 18+:

```sh
cd frontend && npm ci && npm run dev
```

Open the Vite URL (normally http://localhost:5173). Choose any of six demo roles. The network page can switch to the labelled fixture if ML is not running. Draft and preview actions never claim a server persisted a record.

## Services

The inspected ML branch exposes a local synthetic API:

```sh
# In the ML owner's checkout
python -m pip install -r backend/ml_data/requirements.txt
python -m uvicorn backend.ml_data.api:app --host 127.0.0.1 --port 8001
```

For separate local ML preview, copy .env.example to .env and set `GRIDSENSE_ML_API_TARGET=http://127.0.0.1:8001`. Run the AI team's standalone service only for synthetic local demonstration. Its current isolated principal is operator/F-12; engineer demo role is compatible. Other roles require the authenticated, integrated host rather than role impersonation.

For authenticated connected mode the operations, ML and AI modules must be present in a combined integration checkout. Install each team's requirements and seed a **new synthetic database** using `python -m backend.operations.seed --help` and the operations setup instructions. Start `python -m uvicorn backend.operations.integrated:app --host 127.0.0.1 --port 8000`. Configure `GRIDSENSE_API_TARGET=http://127.0.0.1:8000` and leave `GRIDSENSE_ML_API_TARGET` empty to send all requests to the same authenticated host. Login uses the server-generated synthetic credentials, takes the user's role from /api/auth/me, and uses an HTTP-only server cookie. Never use live credentials or real consumer data.

**Known integration issue:** manager AI requests fail in the latest local combined backend because the operations host has not adopted the AI coordinator's server-issued Principal contract. The frontend exposes the error, not an invented result. Do not disable authentication or substitute a different role. Other connected read flows were verified. See coverage notes.

For sample generation, the ML owner's `python -m backend.ml_data.storage export sample.json.gz` generates and validates the complete synthetic dataset. `python -m backend.ml_data.storage import sample.json.gz synthetic.sqlite3` imports into a fresh database. The UI supports local uncompressed synthetic JSON schema preview (not server persistence); backend import is handled by the CLI.

## Checks

```sh
npm run lint && npm test && npm run build
```

Browser checks require Python Playwright, an installed Chromium browser and running Vite/services, with CHROMIUM_PATH set to the executable:

- `python tests/ps03_browser.py` — demo UI + actual synthetic ML service.
- `GRIDSENSE_TEST_PASSWORD=... python tests/ps03_connected.py` — disposable test database with the same synthetic test password for all seeded accounts; no HTTP mocks. Default expects manager AI to work. Set `GRIDSENSE_EXPECT_AI_BLOCKER=1` only to verify the known error and remaining roles; this does not pass AI acceptance.
- `tests/smoke.py` — older baseline smoke, separate AI/ML services and mocked operations contracts; prior test assumptions documented in historical handoff.

See [PS03 requirements and evaluation matrix](../docs/agent-notes/frontend-ps03-completion.md) for scope, architecture, expected/actual scenarios, actual tests, limitations and team integration tasks.
