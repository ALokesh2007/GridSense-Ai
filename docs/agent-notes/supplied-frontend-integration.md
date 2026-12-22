# Supplied frontend integration

Starting main commit: `fdb3432`. Branch: `feature/connected-supplied-frontend`.

The user supplied `C:/Users/Admin/Downloads/code/`, a React/Tailwind Figma Make prototype. Its visual system uses Manrope/Outfit, ivory cards, charcoal text, sky blue and yellow accents, rounded panels and compact metric tiles. We adapted those design tokens to the connected **F-12 case center** in the GridSense React app. The original source is unchanged.

The supplied prototype's Kinetiq solar-generation home page, in-browser `seedWorkspace`, hash-based role switching and local form updates do not correspond to authorised distribution operations. Importing those records as if they were backend measurements would misstate the PS03 case. The connected GridSense app remains the runnable demo; the new page is in manager and admin navigation. It requires a real server session. Preview-only mode shows an introduction and cannot call the privileged API.

## Connected path

1. Log in with the existing demo manager/admin account. Frontend session and CSRF handling remain in `frontend/src/api.js`, and the backend derives role from the cookie.
2. Open **F-12 case center**. `CaseCenter.jsx` calls `api.chat` with the canonical combined F-12 question and shows a loading/error state. The FastAPI coordinator routes a shared RAG snapshot through demand/network and consumer/field restricted agents and returns `case_brief`.
3. The page shows 24h/7d/30d forecasts and uncertainty, typical versus predicted peak, model holdout/baseline errors, mapped complaint groups and excluded other-feeder references, maintenance coverage, a field-asset contradiction, stale/conflicting policy review gates, source chips and English/Telugu unsent drafts.
4. **Open citations and agent handoffs** takes the user to the existing assistant, where full source title, date/version, page/row, tool permissions and the structured handoff trace are visible.

The page never generates SQL, changes permissions, merges tickets, switches equipment, dispatches a crew, sends public text or asserts restoration. `backend/app/agents.py`, `caseflow.py`, `retrieval.py`, `tools.py` and `backend/ml_data/` already supply this backend flow without a provider key. See `core-caseflow.md` and `ai-rag-agents.md` for model, ingestion, optional Gemini and safety limitations. The synthetic F-12 stress peak is a scenario assumption, not a calibrated outage probability. Fonts can fall back to system sans when Google Fonts are unavailable.

## Files and run

Changed frontend files: `src/CaseCenter.jsx`, `src/App.jsx`, `src/model.js`, `src/styles.css`, and `tests/connected_smoke.py`. No new dependency was added. From the repository root run `./start-backend.ps1`; from `frontend/` run `npm ci` then `npm run dev`. Open `http://127.0.0.1:5173/`, sign in as `manager` with the local demo password in the README, and open **F-12 case center**. The first ML forecast may take longer while models warm their cache.

Verification on this branch: `npm run lint`, `npm run build` and `npm test` passed (18 frontend tests); 21 focused backend integration/AI tests passed; `python -u tests/connected_smoke.py` passed all six signed-in roles and checked the manager case page. The inspected manager screenshot showed 108% predicted peak, 26 mapped reports in the 14/12 asset split, separate C-127, M-12 Village A coverage, FE-12/T-09 conflict, all five policy categories, three cited draft steps and an unsent consumer update. The backend's complete 102-test suite passed on main before this frontend-only change; it was not rerun here.
