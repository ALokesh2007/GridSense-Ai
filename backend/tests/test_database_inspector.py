import json
import sqlite3
from threading import RLock
import pytest
from backend.app.database.inspector import DatabaseInspector,TABLES
from backend.app.database.schema import apply_schema


def fixture_inspector(tmp_path):
    sources={key:(None,None,RLock()) for key in TABLES}
    for key in ('operations','sessions','workbook'):
        path=tmp_path/(key+'.sqlite')
        with sqlite3.connect(path) as db:
            apply_schema(db,key)
        sources[key]=(None,path,RLock())
    return DatabaseInspector(sources)


def save_complaints(inspector,rows):
    with sqlite3.connect(inspector.sources['operations'][1]) as db:
        db.execute("INSERT OR REPLACE INTO operations_state VALUES (1, ?, '2026-12-22')",(json.dumps({'complaints':rows,'tasks':{},'reviews':{},'audit':[]}),))


def test_real_sqlite_counts_and_later_commit_appear_without_exposing_payload(tmp_path):
    inspector=fixture_inspector(tmp_path)
    save_complaints(inspector,{'C-1':{'id':'C-1','type':'Low voltage','status':'Unverified','description':'Private customer text','owner_id':'secret-owner','service_number':'123456789012'}})
    operations=next(s for s in inspector.catalog()['databases'] if s['id']=='operations')
    assert operations['persistent'] and operations['available']
    assert operations['tables'][0]['rows']==1
    assert next(v for v in operations['views'] if v['name']=='complaints')['rows']==1
    sample=inspector.sample('operations','complaints')
    assert sample['rows'][0]['id']=='C-1'
    assert sample['storage']=='JSON records inside operations_state.payload'
    assert 'Private customer' not in json.dumps(sample)
    assert 'secret-owner' not in json.dumps(sample)
    assert '123456789012' not in json.dumps(sample)
    save_complaints(inspector,{'C-1':{'id':'C-1'},'C-2':{'id':'C-2','updated_at':'2026-12-22'}})
    latest=inspector.sample('operations','complaints',limit=1)
    assert latest['total']==2 and latest['rows'][0]['id']=='C-2'
    assert inspector.sample('operations','complaints',offset=1,limit=1)['rows'][0]['id']=='C-1'


def test_session_content_hidden_unknown_queries_denied_and_services_masked(tmp_path):
    inspector=fixture_inspector(tmp_path)
    with sqlite3.connect(inspector.sources['sessions'][1]) as db:
        db.execute("INSERT INTO sessions VALUES ('DO-NOT-EXPOSE-HASH','secret-user','2026-12-23')")
    catalog=json.dumps(inspector.catalog())
    assert 'DO-NOT-EXPOSE-HASH' not in catalog and 'secret-user' not in catalog
    with pytest.raises(PermissionError):inspector.sample('sessions','sessions')
    with pytest.raises(KeyError):inspector.sample('../../sessions','sessions')
    with pytest.raises(KeyError):inspector.sample('operations','operations_state; DROP TABLE operations_state')
    with pytest.raises(ValueError):inspector.sample('operations','complaints',limit=51)
    with sqlite3.connect(inspector.sources['workbook'][1]) as db:
        db.execute("INSERT INTO services VALUES ('123456789012','CON-1','T-04','F-12','Village A','Market',2,'matched')")
    sample=inspector.sample('workbook','services')
    assert sample['rows'][0]['service']=='••••9012'
    with sqlite3.connect(inspector.sources['workbook'][1]) as db:
        assert db.execute('SELECT service FROM services').fetchone()[0]=='123456789012'


def test_explorer_endpoint_requires_admin(monkeypatch,tmp_path):
    monkeypatch.setenv('GRID_SENSE_USERS_JSON','')
    monkeypatch.setenv('GRID_SENSE_LOCAL_PASSWORD','grid-sense-local')
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE','sqlite')
    monkeypatch.setenv('GRID_SENSE_EMAIL_VERIFICATION','0')
    monkeypatch.setenv('GRID_SENSE_DEMO_WARMUP','0')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_MODEL','')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_REQUIRED','0')
    for name in ('SESSION','OPERATIONS','WORKSPACE','WORKFLOW','RAG','PHOTOS'):
        monkeypatch.setenv(f'GRID_SENSE_{name}_DB',str(tmp_path/(name.lower()+'.sqlite')))
    monkeypatch.setenv('GRID_SENSE_WORKBOOK_DB','')
    from backend.app.main import create_app
    from fastapi.testclient import TestClient
    client=TestClient(create_app())
    assert client.get('/api/admin/storage').status_code==401
    for role in ['consumer','support','engineer','technician','manager']:
        assert client.post('/api/auth/login',json={'username':role,'password':'grid-sense-local'}).status_code==200
        assert client.get('/api/admin/storage').status_code==403
        assert client.get('/api/admin/storage/operations/complaints').status_code==403
    assert client.post('/api/auth/login',json={'username':'admin','password':'grid-sense-local'}).status_code==200
    assert client.get('/api/admin/storage').status_code==200
    assert client.get('/api/admin/storage/operations/complaints').json()['total']>=3
    assert client.get('/api/admin/storage/sessions/sessions').status_code==403
    assert client.get('/api/admin/storage/operations/complaints?limit=51').status_code==422
    assert client.get('/api/admin/storage/operations/unknown').status_code==404
