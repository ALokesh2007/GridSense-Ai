from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.app.area_groups import group_by_area
from backend.app.main import create_app
from backend.app import matching
import numpy as np


def _row(reference, feeder, asset, area, at, status='service_match'):
    return {'complaint_id': reference, 'feeder_id': feeder, 'asset_id': asset, 'location': area,
            'issue': 'Low voltage', 'text': 'Voltage is low near market', 'created_at': at,
            'mapping_status': status}


def test_area_asset_time_gates_prevent_false_incident_grouping():
    now = datetime.now(timezone.utc)
    recent = now.isoformat()
    old = (now - timedelta(days=5)).isoformat()
    records = [_row('C-1', 'F-12', 'T-04', 'Village A', recent),
               _row('C-2', 'F-12', 'T-04', 'Village A', recent),
               _row('C-3', 'F-08', 'T-09', 'Village C', recent),
               _row('C-4', 'F-12', 'T-04', 'Village A', old),
               _row('C-5', 'F-12', 'T-04', 'Village C', recent, 'location_conflict')]
    result = group_by_area(records)
    assert next(g for g in result['groups'] if g['report_count'] == 2)['complaint_ids'] == ['C-1', 'C-2']
    assert len(result['groups']) == 3
    assert result['unresolved'] == [{'complaint_id': 'C-5', 'reason': 'location_conflict'}]
    assert all(not g['outage_confirmed'] for g in result['groups'])


def _login(client, role):
    assert client.post('/api/auth/login', json={'username': role, 'password': 'grid-sense-local'}).status_code == 200
    client.headers['X-CSRF-Token'] = client.cookies['gridsense_csrf']


def test_connection_mapping_groups_and_consumer_timeline(monkeypatch):
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE', 'ml')
    app = create_app()
    consumer = TestClient(app)
    _login(consumer, 'consumer')
    payload = {'type': 'Low voltage', 'location': 'Patamata · Main road',
               'description': 'Voltage drops every evening near market', 'service_number': 'CON-531'}
    created = consumer.post('/api/complaints', json=payload)
    assert created.status_code == 200, created.text
    row = created.json()
    assert (row['asset'], row['feeder'], row['area'], row['mapping_status']) == ('workspace:TRF-728', 'workspace:FDR-610', 'NTR', 'service_match')
    snapshot = consumer.get('/api/workspace').json()
    assert any(item['id'] == row['id'] and item['connectionId'] == 'CON-531' for item in snapshot['modules'][3])
    timeline = consumer.get(f"/api/complaints/{row['id']}/timeline").json()
    assert [event['stage'] for event in timeline['events']] == ['received', 'location_checked', 'staff_review']
    assert not timeline['outage_confirmed'] and not timeline['restoration_confirmed']
    wrong = consumer.post('/api/complaints', json={**payload, 'service_number': 'CON-542'})
    assert wrong.status_code == 403
    staff = TestClient(app)
    _login(staff, 'support')
    groups = staff.get('/api/complaints/area-groups').json()
    assert any(row['id'] in group['complaint_ids'] for group in groups['groups'])


def test_conflicting_location_is_not_grouped(monkeypatch):
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE', 'ml')
    app = create_app()
    staff = TestClient(app)
    _login(staff, 'support')
    created = staff.post('/api/complaints', json={'type': 'Low voltage', 'location': 'Village C',
        'description': 'Same words near another area', 'service_number': 'S-01-001'}).json()
    assert created['mapping_status'] == 'location_conflict'
    result = staff.get('/api/complaints/area-groups').json()
    assert any(x['complaint_id'] == created['id'] for x in result['unresolved'])


def test_optional_local_embedding_scores_are_used(monkeypatch):
    class LocalModel:
        def encode(self, texts, normalize_embeddings=True):
            assert normalize_embeddings
            vectors = {'low voltage': [1.0, 0.0], 'వోల్టేజ్ తక్కువ': [0.9, 0.1], 'meter billing': [0.0, 1.0]}
            return np.array([vectors[text] for text in texts])
    monkeypatch.setattr(matching, '_embedding_model', lambda: LocalModel())
    scores, method = matching.semantic_scores('low voltage', ['వోల్టేజ్ తక్కువ', 'meter billing'])
    assert method == 'local multilingual sentence embeddings'
    assert scores[0] > scores[1]
