# Account settings and deletion

Branch starts at `bf00f07` (`codex/central-rag`); account changes are isolated on `codex/account-settings`.

Settings now includes **Delete my account** in the supplied dashboard account menu, the service desk, manager Profile Settings, consumer Profile & Settings and connected workspace header. The confirmation requires the current password and exact text `DELETE`. Cancellation clears entered values. Server errors keep the form open and clear the password. After success the browser returns to the signed-out page.

`DELETE /api/auth/account` accepts `{"password":"<current password>","confirmation":"DELETE"}`. It derives identity from the current server session, rejects additional fields such as another user ID, and requires the existing CSRF header for cookie authentication. Five failed password attempts are throttled for one minute.

The sessions schema adds `deleted_accounts` with account ID, username and deletion time. Deletion and removal of all persisted sessions occur in one SQLite transaction. The active process removes the account credentials and cached sessions; cached AuthService instances also check the deletion marker before resolving sessions or authenticating. Startup filters deleted usernames from the configured fixtures, preventing automatic recreation. Pending email verification cannot create a new session for a deleted account.

Operational complaints, field records and audit records are retained. The UI states this explicitly: this deletes the sign-in account, not an electricity service or the operational records. The configured account entry in local environment configuration is not rewritten; the deletion marker prevents its use. This is account deletion for the local application's existing identity model, not a claim that all historical personal information has been erased.

Use the existing persistent `GRID_SENSE_SESSION_DB` configuration (`start-backend.ps1` sets `runtime/sessions.sqlite`) to retain deletions after restart. As with existing session tests, an unset path uses process memory only.

Tests: `backend/tests/test_account_deletion.py` covers authentication, CSRF, password reauthentication, confirmation text, cross-account rejection, all-session revocation including another cached auth instance, persisted deletion after restarting auth, retained operational evidence and password throttling. `frontend/tests/account_settings_smoke.py` mocks account APIs to verify the UI and cancellation without deleting a real account.

No new dependency is required. Browser checking uses the existing Playwright test tooling.

Verification: **22 backend tests passed** across account deletion, email verification and existing operations/session tests. **18 frontend tests passed**; TypeScript, ESLint and Vite build passed. Browser smoke passed confirmation gating, cancellation, password clearing and server-error display using mocked account APIs; no real account was deleted.
