CREATE TABLE IF NOT EXISTS workspace_records (
    module INTEGER NOT NULL CHECK(module BETWEEN 0 AND 13),
    record_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version > 0),
    updated_at TEXT NOT NULL,
    PRIMARY KEY(module, record_id)
);

CREATE TABLE IF NOT EXISTS workspace_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    module INTEGER NOT NULL,
    record_id TEXT NOT NULL,
    action TEXT NOT NULL,
    version INTEGER NOT NULL
);
