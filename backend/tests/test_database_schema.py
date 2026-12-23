from contextlib import closing
import json
import sqlite3

import pytest

from backend.app.database.schema import DEMO_DATABASES, SCHEMAS, apply_schema
from backend.app.database.verify import verify


def test_all_schema_files_can_initialize_sqlite():
    table_count = 0
    for name in SCHEMAS:
        with closing(sqlite3.connect(':memory:')) as connection:
            apply_schema(connection, name)
            table_count += connection.execute(
                "SELECT count(*) FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ).fetchone()[0]
    assert table_count == 27


def test_session_schema_preserves_account_deletion_markers():
    with closing(sqlite3.connect(':memory:')) as connection:
        apply_schema(connection, 'sessions')
        connection.execute("INSERT INTO deleted_accounts VALUES ('USR-test', 'test', '2026-12-22')")
        connection.commit()
        apply_schema(connection, 'sessions')
        assert connection.execute('SELECT user_id,username FROM deleted_accounts').fetchall() == [('USR-test', 'test')]


def test_verifier_rejects_a_photo_without_a_matching_complaint(tmp_path):
    for kind, filename in DEMO_DATABASES.items():
        with closing(sqlite3.connect(tmp_path / filename)) as connection, connection:
            apply_schema(connection, kind)
            if kind == 'operations':
                state = {'complaints': {}, 'tasks': {}, 'reviews': {}, 'audit': []}
                connection.execute("INSERT INTO operations_state VALUES (1, ?, '2026-01-01')", (json.dumps(state),))
            if kind == 'workbook':
                connection.execute('INSERT INTO metadata VALUES (?)', (
                    json.dumps({'assets': 0, 'services': 0, 'hourly_readings': 0}),
                ))
    assert verify(tmp_path)['linked_records']['photos'] == 0
    with closing(sqlite3.connect(tmp_path / DEMO_DATABASES['photos'])) as connection, connection:
        connection.execute('INSERT INTO photos VALUES (?, ?, ?)', ('P-1', 'missing', b'image'))
    with pytest.raises(ValueError, match='complaint photo references'):
        verify(tmp_path)
