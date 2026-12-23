# Showing SQLite storage in the demo

Branch: `codex/database-explorer`, starting from main commit `e57e0f8873eb19dd77d313b8f1f960da60835fb3`.

The website is served at `http://127.0.0.1:5173`; FastAPI is at `http://127.0.0.1:8002`. SQLite is a library used by the backend, not a separate website or server. With `start-backend.ps1`, persistent files live in `runtime/` and survive browser refreshes and backend restarts. The database files are ignored by Git and are not uploaded when code is pushed.

Sign in as **admin** and click **Database explorer** at the top of the supplied dashboard or service desk. The connected legacy workspace also has the button. It shows the configured database filenames, whether each store is persistent, main/WAL byte sizes, physical table row counts, columns and SQLite types, and bounded record pages. Refresh updates the catalog; selected rows auto-refresh every five seconds.

## Demonstration sequence

1. Open Database explorer as admin. Select `operations.sqlite`, then `complaints · JSON in operations_state`.
2. In a second service-desk tab, submit a clearly synthetic complaint and note its returned ID.
3. Watch the ID appear in the explorer (or click Refresh database). Show the stored status and creation time.
4. Select the physical `operations_state` table: it has one JSON snapshot row. The complaints view expands records from that saved JSON; it does not pretend they are individual SQL table rows.
5. Select `workspace.sqlite` for versioned workspace rows, `workflow.sqlite` for agent cases/runs/events, or `rag.sqlite` for document source/version/page metadata. The workbook store shows imported asset, service and load rows.
6. Refresh the website. The record remains. For a persistence demonstration, stop and restart the backend using the same database paths and refresh again.

At inspection, the actual workbook database contained **36 assets**, **600 services**, **315,360 load readings**, and **337,860 source records**. Operations had one physical snapshot row, workspace had 2,362 records, and RAG had eight stored chunks. These are observations of the local files at that moment, not fixed values rendered by the frontend.

SQLite can retain recent committed writes in a `-wal` file before checkpointing them into the main file. A small main `.sqlite` file therefore does not mean its records are missing. The explorer reads normal SQLite snapshots, including committed WAL records.

## Read-only contract

- `GET /api/admin/storage`: actual file/table metadata and logical JSON-record counts.
- `GET /api/admin/storage/{database}/{table}?offset=0&limit=20`: whitelisted sample projections; maximum 50 rows per request.
- Both routes require the server's **admin** role. Other roles cannot inspect the stores.
- No request accepts SQL, a filesystem path, or a database write. File connections use `mode=ro` and `PRAGMA query_only=ON`.
- Session and deletion-marker contents are blocked; only counts and column names are displayed. Raw JSON payloads, complaint private text, account contacts, tokens and photo blobs are excluded from sample projections. Service identifiers are masked.
- The counts are per-database snapshots, not an atomic snapshot of all seven files. Changing sources between requests can change totals.
- Missing or in-memory storage is labelled honestly; inspecting a missing file never creates it.

For a terminal demonstration, run `python -m backend.app.database.verify runtime`. This existing verifier opens the configured demo files read-only and checks DDL, SQLite integrity, workbook counts and cross-store record references.

Verification: three backend tests cover actual SQLite commits, refresh visibility, pagination, privacy, path/SQL rejection and admin-only HTTP access. The browser smoke uses isolated SQLite files and proves the selected view refreshes after a committed record, pagination works and authentication contents stay hidden. Supplied TypeScript, ESLint and Vite build pass. No extra runtime dependency is required.

Latest backend run: `python -m pytest backend/tests/test_database_inspector.py -q` — **3 passed in 7.71s**. Browser check: `python frontend/tests/database_explorer_smoke.py` — **PASS**. Frontend checks: `npm run typecheck:supplied`, `npm run lint`, `npm run build` — **PASS**. Existing runtime database verifier — **PASS**, including all seven stores and workbook references. Live port 8002 serves both new routes in OpenAPI and rejects an unauthenticated storage request with HTTP 401.

Changed files: `backend/app/database/inspector.py` implements the fixed read-only projections; `backend/app/main.py` registers the admin routes; `frontend/src/supplied/DatabaseExplorer.tsx` implements the viewer; the supplied `App.tsx`, `ServiceDesk.tsx` and legacy `frontend/src/App.jsx` expose its button for admins. Backend and browser regression coverage live in `backend/tests/test_database_inspector.py` and `frontend/tests/database_explorer_smoke.py`.
