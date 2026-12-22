CREATE TABLE ml_fixture (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE ml_assets (
    asset_id TEXT PRIMARY KEY,
    feeder_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    rated_kva REAL NOT NULL,
    connected_consumers INTEGER NOT NULL,
    data TEXT NOT NULL
);

CREATE TABLE ml_services (
    service_id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL REFERENCES ml_assets(asset_id),
    data TEXT NOT NULL
);

CREATE TABLE ml_history (
    asset_id TEXT NOT NULL REFERENCES ml_assets(asset_id),
    timestamp TEXT NOT NULL,
    load_kva REAL NOT NULL,
    temperature_c REAL NOT NULL,
    calendar_event INTEGER NOT NULL,
    PRIMARY KEY(asset_id,timestamp)
);

CREATE TABLE ml_meters (
    service_id TEXT NOT NULL REFERENCES ml_services(service_id),
    timestamp TEXT NOT NULL,
    usage_kwh REAL NOT NULL,
    PRIMARY KEY(service_id,timestamp)
);

CREATE TABLE ml_events (
    event_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    asset_id TEXT REFERENCES ml_assets(asset_id),
    data TEXT NOT NULL
);
