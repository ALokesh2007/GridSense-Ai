CREATE TABLE IF NOT EXISTS rag_chunks (
    source_id TEXT NOT NULL,
    title TEXT NOT NULL,
    version TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    page_or_row TEXT,
    text TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    trusted INTEGER NOT NULL,
    PRIMARY KEY(source_id, page_or_row)
);
