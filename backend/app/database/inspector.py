"""Bounded, read-only database projections for the admin demonstration screen."""
from contextlib import contextmanager
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from ..safety import mask_pii

# Only these fixed projections can be read. Callers never supply SQL or paths.
TABLES = {
 'operations': {'operations_state':'id, updated_at, length(payload) AS json_characters'},
 'sessions': {'sessions':None, 'deleted_accounts':None, 'registered_users':None},
 'workspace': {'workspace_records':'module,record_id,version,updated_at', 'workspace_audit':'id,at,actor_role,module,record_id,action,version'},
 'workflow': {'live_cases':'id,asset_id,generation,status,created_at,updated_at,review_decision', 'case_runs':'id,case_id,generation,status,started_at,finished_at', 'case_events':'sequence,case_id,run_id,at,kind,sender,recipient'},
 'rag': {'rag_chunks':'source_id,title,version,effective_date,page_or_row,kind,status,trusted'},
 'photos': {'photos':'id,complaint,length(content) AS stored_bytes'},
 'workbook': {'metadata':'length(payload) AS json_characters', 'records':'sheet,row_num,id,asset,feeder,area,at', 'assets':'id,kind,feeder,area,capacity,unit,row_num', 'services':'service,id,asset,feeder,area,locality,row_num,mapping_status', 'loads':'asset,at,kw,rating,reported_pct,row_num,sheet'},
}
ORDER = {'workspace_records':'updated_at DESC,record_id', 'workspace_audit':'id DESC', 'live_cases':'updated_at DESC,id', 'case_runs':'started_at DESC,id', 'case_events':'sequence DESC', 'records':'sheet,row_num', 'assets':'id', 'services':'id', 'loads':'asset,at DESC', 'rag_chunks':'source_id,page_or_row', 'photos':'id', 'operations_state':'id'}
JSON_VIEWS = {
 'complaints':('id','type','village','asset','feeder','status','priority','verification','created_at','updated_at'),
 'tasks':('id','asset','status','urgency','verification','updated_at'),
 'reviews':('id','status','verification','decision','created_at','decided_at'),
 'audit':('at','actor_role','action','outcome','target'),
}


class DatabaseInspector:
    def __init__(self, sources):
        self.sources = sources

    @contextmanager
    def _open(self, key):
        if key not in TABLES:
            raise KeyError(key)
        connection, path, lock = self.sources[key]
        with lock:
            if path and str(path) != ':memory:':
                path = Path(path)
                if not path.is_file():
                    raise FileNotFoundError(key)
                db = sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True, timeout=3)
                try:
                    db.execute('PRAGMA query_only=ON')
                    db.execute('BEGIN')
                    yield db
                finally:
                    db.close()
            elif connection is not None:
                yield connection
            else:
                raise FileNotFoundError(key)

    def catalog(self):
        stores = []
        for key in TABLES:
            connection,path,_ = self.sources[key]
            persistent = bool(path and str(path) != ':memory:')
            item = {'id':key, 'file':Path(path).name if persistent else ':memory:', 'persistent':persistent,
                    'available':False,'tables':[], 'views':[], 'file_bytes':0, 'wal_bytes':0}
            try:
                with self._open(key) as db:
                    available = {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
                    for table, projection in TABLES[key].items():
                        if table not in available:
                            continue
                        count = db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0]
                        columns = [{'name':r[1], 'type':r[2]} for r in db.execute('PRAGMA table_info('+table+')')]
                        item['tables'].append({'name':table,'rows':count,'columns':columns,'sample_allowed':projection is not None})
                    if key == 'operations' and 'operations_state' in available:
                        row = db.execute('SELECT payload FROM operations_state WHERE id=1').fetchone()
                        payload = json.loads(row[0]) if row else {}
                        item['views'] = [{'name':view,'rows':len(payload.get(view,{})), 'stored_in':'operations_state.payload'} for view in JSON_VIEWS]
                    item['available'] = True
                if persistent:
                    item['file_bytes'] = Path(path).stat().st_size
                    wal = Path(str(path)+'-wal')
                    item['wal_bytes'] = wal.stat().st_size if wal.exists() else 0
            except (sqlite3.Error, OSError, ValueError, TypeError):
                item['error'] = 'Database unavailable or not configured for this server.'
            stores.append(item)
        return {'databases':stores,'read_only':True,'checked_at':datetime.now(timezone.utc).isoformat(),
                'flow':['Browser form','Authorised FastAPI route','SQLite commit','Agent/RAG reads','Dashboard refresh'],
                'notes':['Counts and samples are read from the configured SQLite stores, not frontend fixtures.',
                         'Each request reads a per-database snapshot; files are not one shared transaction.',
                         'WAL bytes may hold recent commits before checkpointing.',
                         'Session and deletion-marker contents are hidden. Only their row counts and schema are shown.']}

    def sample(self, key, table, offset=0, limit=20):
        if key not in TABLES or table not in TABLES[key] and not (key=='operations' and table in JSON_VIEWS):
            raise KeyError(table)
        if key=='sessions':
            raise PermissionError('Authentication table contents are not exposed')
        if offset < 0 or limit < 1 or limit > 50:
            raise ValueError('Invalid page')
        with self._open(key) as db:
            if key=='operations' and table in JSON_VIEWS:
                stored=db.execute('SELECT payload FROM operations_state WHERE id=1').fetchone()
                values=json.loads(stored[0]).get(table,{}) if stored else {}
                rows=list(values.values()) if isinstance(values,dict) else list(values)
                if table=='audit':
                    rows=rows[::-1]
                else:
                    rows.sort(key=lambda row:(row.get('updated_at') or row.get('created_at') or '',row.get('id','')),reverse=True)
                count=len(rows)
                columns=list(JSON_VIEWS[table])
                rows=[{col:row.get(col) for col in columns} for row in rows[offset:offset+limit]]
                storage='JSON records inside operations_state.payload'
            else:
                projection=TABLES[key][table]
                count=db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0]
                cursor=db.execute('SELECT '+projection+' FROM '+table+(' ORDER BY '+ORDER[table] if table in ORDER else '')+' LIMIT ? OFFSET ?', (limit,offset))
                columns=[description[0] for description in cursor.description]
                rows=[dict(zip(columns,row)) for row in cursor.fetchall()]
                storage='SQLite table'
        for row in rows:
            if row.get('service'):
                row['service']='••••'+str(row['service'])[-4:]
            for column in ('title', 'area', 'locality', 'village', 'sheet', 'target'):
                if isinstance(row.get(column), str):
                    row[column] = mask_pii(row[column])[:500]
            # Whitelisted projections exclude payload text, names, contacts,
            # session hashes, raw service identifiers and photo bytes.
        return {'database':key,'table':table,'storage':storage,'columns':columns,'rows':rows,'total':count,'offset':offset,'limit':limit,'read_only':True,'checked_at':datetime.now(timezone.utc).isoformat()}


def sqlite_path(connection):
    if connection is None:
        return None
    return connection.execute('PRAGMA database_list').fetchone()[2] or None
