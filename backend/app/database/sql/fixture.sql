CREATE TABLE IF NOT EXISTS load_history (
    feeder_id TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    load_pct REAL NOT NULL,
    source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capacity (
    feeder_id TEXT PRIMARY KEY,
    capacity_pct REAL NOT NULL,
    connected_consumers INTEGER NOT NULL,
    source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS forecasts (
    feeder_id TEXT NOT NULL,
    horizon TEXT NOT NULL,
    load_pct REAL NOT NULL,
    uncertainty_pct REAL NOT NULL,
    method TEXT NOT NULL,
    source TEXT NOT NULL,
    PRIMARY KEY(feeder_id, horizon)
);

CREATE TABLE IF NOT EXISTS complaints (
    complaint_id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    language TEXT NOT NULL,
    location TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    feeder_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    verified INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS field_evidence (
    evidence_id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL,
    related_asset_id TEXT,
    note TEXT NOT NULL,
    status TEXT NOT NULL,
    verified_at TEXT
);
