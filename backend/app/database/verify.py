"""Verify the SQLite schemas and record links without updating any database."""
from argparse import ArgumentParser
from contextlib import ExitStack, closing
import json
from pathlib import Path
import re
import sqlite3

from .schema import DEMO_DATABASES, apply_schema


def _schema(connection):
    def tokens(statement):
        return tuple(part if part.startswith(("'", '"')) else part.casefold()
                     for part in re.findall(r"""'(?:''|[^'])*'|"(?:""|[^"])*"|\w+|[^\s]""", statement))

    return {
        (kind, name): tokens(sql)
        for kind, name, sql in connection.execute(
            "SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'"
        )
    }


def _verify_file(connection, kind):
    with closing(sqlite3.connect(':memory:')) as expected:
        apply_schema(expected, kind)
        differences = _schema(expected).items() ^ _schema(connection).items()
    if differences:
        objects = ', '.join(sorted({name for (_, name), _ in differences}))
        raise ValueError(f'Schema differs from {kind}.sql for {objects}')
    if connection.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise ValueError('SQLite integrity check failed')
    if connection.execute('PRAGMA foreign_key_check').fetchone():
        raise ValueError('SQLite foreign key check failed')
    tables = connection.execute(
        "SELECT COUNT(*) FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    ).fetchone()[0]
    return tables


def _verify_links(databases):
    operations = databases['operations']
    row = operations.execute('SELECT payload FROM operations_state WHERE id=1').fetchone()
    if row is None:
        raise ValueError('Operations state has not been initialized')
    state = json.loads(row[0])
    complaints = state['complaints']
    for key in ('tasks', 'reviews'):
        if not isinstance(state[key], dict):
            raise ValueError(f'Operations {key} must be a record dictionary')
    if not isinstance(state['audit'], list):
        raise ValueError('Operations audit must be a list')
    expected_photos = {(photo['id'], complaint_id) for complaint_id, complaint in complaints.items()
                       for photo in (complaint.get('journey') or {}).get('photos', [])}
    actual_photos = set(databases['photos'].execute('SELECT id, complaint FROM photos'))
    if expected_photos != actual_photos:
        raise ValueError('Operations complaint photo references do not match the photo store')

    workflow = databases['workflow']
    if workflow.execute("""
        SELECT 1 FROM case_runs AS run
        LEFT JOIN live_cases AS live ON live.id=run.case_id
        WHERE live.id IS NULL
        UNION ALL
        SELECT 1 FROM case_events AS event
        LEFT JOIN live_cases AS live ON live.id=event.case_id
        LEFT JOIN case_runs AS run ON run.id=event.run_id AND run.case_id=event.case_id
        WHERE live.id IS NULL OR (event.run_id IS NOT NULL AND run.id IS NULL)
        LIMIT 1
    """).fetchone():
        raise ValueError('Workflow run or event has a missing case reference')

    workbook = databases['workbook']
    reports = workbook.execute('SELECT payload FROM metadata').fetchall()
    if len(reports) != 1:
        raise ValueError('Workbook database requires one import report')
    metadata = json.loads(reports[0][0])
    totals = {name: workbook.execute(query).fetchone()[0] for name, query in {
        'assets': 'SELECT COUNT(*) FROM assets',
        'services': 'SELECT COUNT(*) FROM services',
        'hourly_readings': 'SELECT COUNT(*) FROM loads',
    }.items()}
    if any(metadata.get(key) != count for key, count in totals.items()):
        raise ValueError('Workbook import report does not match the stored row counts')
    return {'photos': len(actual_photos), **totals}


def verify(directory: Path, ml_path: Path | None = None) -> dict:
    paths = {kind: directory / name for kind, name in DEMO_DATABASES.items()}
    if ml_path is not None:
        paths['ml'] = ml_path
    with ExitStack() as stack:
        databases = {
            kind: stack.enter_context(closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True)))
            for kind, path in paths.items()
        }
        return {
            'tables': {kind: _verify_file(connection, kind) for kind, connection in databases.items()},
            'linked_records': _verify_links(databases),
        }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='Directory with the seven demo SQLite files')
    parser.add_argument('--ml', type=Path, help='Optional separately generated ML fixture')
    args = parser.parse_args()
    try:
        report = verify(args.directory, args.ml)
    except (sqlite3.Error, ValueError, KeyError, TypeError, AttributeError) as exc:
        parser.exit(1, f'SQLite verification failed: {exc}\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
