CREATE TABLE metadata (
    payload TEXT NOT NULL
);

CREATE TABLE records (
    sheet TEXT,
    row_num INTEGER,
    id TEXT,
    asset TEXT,
    feeder TEXT,
    area TEXT,
    at TEXT,
    payload TEXT,
    PRIMARY KEY(sheet,row_num)
);

CREATE TABLE assets (
    id TEXT PRIMARY KEY,
    kind TEXT,
    feeder TEXT,
    area TEXT,
    capacity REAL,
    unit TEXT,
    row_num INTEGER
);

CREATE TABLE services (
    service TEXT PRIMARY KEY,
    id TEXT,
    asset TEXT,
    feeder TEXT,
    area TEXT,
    locality TEXT,
    row_num INTEGER,
    mapping_status TEXT
);

CREATE TABLE loads (
    asset TEXT,
    at TEXT,
    kw REAL,
    rating REAL,
    reported_pct REAL,
    row_num INTEGER,
    sheet TEXT,
    PRIMARY KEY(asset,at)
);

CREATE INDEX records_asset ON records(sheet,asset,at);

CREATE INDEX loads_asset ON loads(asset,at);
