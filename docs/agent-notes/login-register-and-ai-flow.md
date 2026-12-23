# Login, registration and the complete AI flow

The initial page is now a dedicated **Sign in / Register** screen. After sign-in, staff return to the existing Kinetiq dashboard; consumers and technicians can open their role workspaces. The existing dashboard was not replaced. Use the **Sign in / Register** navigation link to switch accounts. An already signed-in user must explicitly sign out before creating or using another account.

## Ready-to-use local credentials

Run `./start-demo.ps1` instead of `./start-backend.ps1` for the local presentation, then run the frontend as before (`cd frontend`, `npm run dev`). Open `http://127.0.0.1:5173/`. Click a role on the login page to fill its credentials, then click **Sign in**.

| Username | Password | Role |
| --- | --- | --- |
| demo-admin | grid-sense-demo | Admin |
| demo-manager | grid-sense-demo | Manager |
| demo-engineer | grid-sense-demo | Engineer |
| demo-support | grid-sense-demo | Support |
| demo-technician | grid-sense-demo | Technician |
| demo-consumer | grid-sense-demo | Consumer |

These are deliberately public, synthetic sample accounts, generated only with `GRID_SENSE_DEMO_ACCOUNTS=1`. They are distinct from the user's configured accounts. The public options API never publishes configured account passwords. `start-demo.ps1` enables sample accounts for that process, preserves existing configured users and their email verification, and uses the cached embedding model offline. First download the model using the existing embedding setup if it is not already cached. A cloud API key is not required for the local fallback.

The explicitly enabled sample accounts skip email delivery so a presentation does not depend on a real inbox. Normal configured and newly registered accounts still follow `GRID_SENSE_EMAIL_VERIFICATION` when enabled. Disable sample accounts for any shared deployment. The backend remains bound to loopback in the supplied start script.

## Registration

Register with a name, email, username and matching password of at least ten characters. Registration creates **only a consumer**, stores the existing salted PBKDF2 password hash in SQLite, and asks the user to sign in. It does not issue a session before password sign-in and configured verification.

The additive `registered_users` table lives in the configured sessions database. Configured staff identities take precedence when loading accounts. Duplicate/reserved names, staff-role fields and client-supplied service ownership are rejected. Requests are bounded and rate-limited. Deleting a registered account removes its stored identity/password row, revokes sessions and retains the existing deletion marker and operational evidence.

A new account has no verified service connection. It does not inherit seeded consumer rows or someone else's complaints. It can report an issue through the service desk and track its own records. Linking a real electricity connection requires a separate staff verification process; automatic service linking is not implemented. The portal states this limitation instead of displaying another consumer's sample connection.

API contracts:

- `GET /api/auth/options`: whether registration is enabled, whether normal sign-in uses email verification, and only explicitly enabled public sample credentials.
- `POST /api/auth/register`: `{ "username": "new.consumer", "display_name": "Sample Consumer", "email": "sample@example.com", "password": "your-own-password" }`. Returns 201 with the consumer profile and sign-in instructions. Extra fields are forbidden. Disabled/unconfigured storage returns 403, conflicts 409, invalid fields 422 and excessive requests 429.
- Existing login, verification, logout and account-deletion contracts remain in use. Cookies and CSRF checks are preserved; passwords/tokens are not placed in browser storage.

The Database explorer shows authentication table names/counts only. It cannot expose registered emails or password hashes. Before updating the normal account schema, a SQLite backup was saved locally under `runtime/backups/`; no account database is committed to Git.

## End-to-end RAG, agents and optional LLM

1. Sign-in establishes a server session and role. A selected asset or complaint sets the investigation scope.
2. The backend validates the request and permitted actions. It reads controlled SQLite/ML services; the model cannot submit arbitrary SQL.
3. Shared retrieval combines persisted policy passages and current structured sample evidence. Local BGE-M3 embeddings and Qdrant improve semantic retrieval. No-key deterministic matching is also supported. Citations retain source identity, version, date and page/row.
4. The coordinator routes a simple request to one permitted specialist or a combined request to both. Demand and Network Risk uses load/capacity/forecast/weather/alert/maintenance tools. Consumer and Field uses complaint/mapping/field/draft/priority tools. Network findings are passed into field analysis as structured context; outputs are reconciled.
5. Conflicting maps, old rules, missing verification and untrusted instructions remain explicit review issues. Uploaded text cannot grant permissions or trigger operations.
6. If configured, Gemini (or the existing fallback providers) explains selected aggregate findings. It does not receive credentials or arbitrary database access. The authoritative numbers and citations remain those from backend services. When unavailable or disabled, local findings remain usable and the UI labels that mode honestly.
7. The **How this result was made** panel displays actual routes, cited-passage count, embedding metadata, language-provider state and staff-review requirement. A cloud explanation is shown as draft wording.
8. Saved live cases store tool/agent events and evidence versions. New complaints, documents or field observations trigger another run and live frontend updates. Old evidence versions cannot be approved. Operational actions and public messages remain drafts.

The code has two restricted specialist agents and central coordinating workflow logic, not three unrestricted chatbots.

## Changed files

Backend: `operations.py`, `main.py`, `workspace.py`, authentication SQL and inspector metadata; `test_registration.py` and schema-count validation. Frontend: `AuthGate.tsx`, `auth.css`, `AiFlow.tsx`, root gate/navigation, result views, and the unlinked-consumer empty state. `.env.example` documents the two flags; `start-demo.ps1` enables public sample accounts locally. Browser scripts now sign in before using a dashboard, and `login_register_smoke.py` covers real signup and scoped complaint persistence.

## Actual checks

- Seven new backend registration tests verify persistence/hashing, consumer-only registration, ownership isolation, input/role rejection, name conflicts, throttling, deletion and restart, explicit sample credentials, and preservation of real-account email verification. The initial registration/account/schema run passed **13 tests**.
- `login_register_smoke.py` passed against isolated persistent SQLite data: credential prefill, password sign-in, previous dashboard, full local AI flow, password mismatch, persistent registration, no inherited service access, own complaint creation and reload.
- `classic_demo_smoke.py` passed with the new login gate: both specialists, required citations, Telugu draft, live complaint/document generations, rejected obsolete review, session revocation and actual SQLite record inspection.
- `investigation_auth_smoke.py` passed: verification challenge and invalid code, no private reads before verification, and a late anonymous response cannot undo a successful sign-in. Email delivery was mocked for this test.
- The normal localhost backend and browser also passed a real request using **BGE-M3 at 1,024 dimensions, both specialist agents, 17 cited evidence items and a successful Gemini explanation**. Only safe status metadata was saved in `runtime/demo-llm-status.json`; the desktop capture is `runtime/live-gemini-flow-desktop.png`. No API key was printed or committed.
- Frontend TypeScript, ESLint, **37 unit tests** and the Vite build passed. Read-only runtime database verification passed all seven stores, including the new authentication table and existing photo/workbook references.

The latest full backend and ML regression run passed **158 tests in 498.11 seconds**. Machine-readable results: `runtime/login-registration-tests.xml`. Tests requiring mutations used isolated data under `runtime/auth-flow-qa-*`. The normal-site Gemini check was read-only apart from normal login/audit records. Cloud availability and forecast accuracy on real utility data are not guaranteed by this synthetic demo.
