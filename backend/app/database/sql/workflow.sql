CREATE TABLE IF NOT EXISTS live_cases (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    generation INTEGER NOT NULL DEFAULT 0,
    fingerprint TEXT,
    status TEXT NOT NULL,
    result TEXT,
    updated_at TEXT NOT NULL,
    review_decision TEXT,
    reviewed_generation INTEGER
);

CREATE TABLE IF NOT EXISTS case_runs (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    generation INTEGER NOT NULL,
    fingerprint TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    result TEXT,
    UNIQUE(case_id,generation)
);

CREATE TABLE IF NOT EXISTS case_events (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    run_id TEXT,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    sender TEXT NOT NULL,
    recipient TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS case_event_cursor ON case_events(case_id, sequence);
