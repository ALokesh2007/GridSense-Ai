"""Canonical SQLite DDL used by startup and the importers."""
from functools import lru_cache
from pathlib import Path
import sqlite3


# Workbook and ML are optional imports. The small fallback dataset lives in memory.
DEMO_DATABASES = {
    'operations': 'operations.sqlite',
    'sessions': 'sessions.sqlite',
    'workspace': 'workspace.sqlite',
    'workflow': 'workflow.sqlite',
    'rag': 'rag.sqlite',
    'photos': 'complaint-photos.sqlite',
    'workbook': 'supplied-electricity.sqlite',
}
SCHEMAS = frozenset((*DEMO_DATABASES, 'ml', 'fixture'))


@lru_cache(maxsize=len(SCHEMAS))
def schema_sql(name: str) -> str:
    if name not in SCHEMAS:
        raise ValueError(f'Unknown database schema: {name}')
    return (Path(__file__).with_name('sql') / f'{name}.sql').read_text(encoding='utf-8')


def apply_schema(connection: sqlite3.Connection, name: str) -> None:
    """Apply DDL atomically on a connection that is being initialized."""
    if connection.in_transaction:
        raise RuntimeError('Initialize the schema before starting data writes')
    try:
        connection.executescript(f'BEGIN;\n{schema_sql(name)}\nCOMMIT;')
    except sqlite3.Error:
        connection.rollback()
        raise
