import json
import pytest
from fastapi.testclient import TestClient
from backend.app.main import create_app
from backend.app.operations import AuthService


@pytest.fixture
def account_app(monkeypatch,tmp_path):
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE','sqlite')
    monkeypatch.setenv('GRID_SENSE_DEMO_WARMUP','0')
    monkeypatch.setenv('GRID_SENSE_EMAIL_VERIFICATION','0')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_MODEL','')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_REQUIRED','0')
    monkeypatch.setenv('GRID_SENSE_USERS_JSON',json.dumps([
        {'username':'alice','role':'consumer','password':'test-password'},
        {'username':'bob','role':'manager','password':'test-password'},
    ]))
    for name in ('SESSION','OPERATIONS','WORKSPACE','WORKFLOW','RAG','PHOTOS'):
        monkeypatch.setenv(f'GRID_SENSE_{name}_DB',str(tmp_path / (name.lower()+'.sqlite')))
    monkeypatch.delenv('GRID_SENSE_WORKBOOK_DB',raising=False)
    return create_app()


def login(client,username='alice'):
    assert client.post('/api/auth/login',json={'username':username,'password':'test-password'}).status_code==200
    client.headers['X-CSRF-Token']=client.cookies['gridsense_csrf']


def delete(client,**changes):
    return client.request('DELETE','/api/auth/account',json={'password':'test-password','confirmation':'DELETE',**changes})


def test_delete_requires_session_password_confirmation_and_csrf(account_app):
    client=TestClient(account_app)
    assert delete(client).status_code==401
    login(client)
    csrf=client.headers.pop('X-CSRF-Token')
    assert delete(client).status_code==403
    client.headers['X-CSRF-Token']=csrf
    assert delete(client,confirmation='delete').status_code==422
    assert delete(client,password='wrong-password').status_code==401
    assert delete(client,user_id='USR-bob').status_code==422
    assert client.get('/api/auth/me').status_code==200


def test_deletion_revokes_all_sessions_survives_restart_and_retains_evidence(account_app):
    first=TestClient(account_app)
    second=TestClient(account_app)
    bob=TestClient(account_app)
    login(first);login(second);login(bob,'bob')
    auth=account_app.state.auth
    second_token=second.cookies['gridsense_session']
    cached_service=AuthService()
    assert cached_service.resolve(second_token)
    before=len(account_app.state.operations.list_complaints())
    response=delete(first)
    assert response.status_code==204,response.text
    assert 'gridsense_session' not in first.cookies
    assert first.get('/api/auth/me').status_code==401
    assert second.get('/api/auth/me').status_code==401
    assert cached_service.resolve(second_token) is None
    assert bob.get('/api/auth/me').status_code==200
    assert auth.authenticate('alice','test-password') is None
    assert AuthService().authenticate('alice','test-password') is None
    assert len(account_app.state.operations.list_complaints())==before
    assert any(row['action']=='auth.account.deleted' for row in account_app.state.operations.audit)
    assert not any(row[0]=='USR-alice' for row in auth._session_db.execute('SELECT user_id FROM sessions').fetchall())


def test_password_attempts_are_throttled(account_app):
    client=TestClient(account_app);login(client)
    for _ in range(5):
        assert delete(client,password='wrong-password').status_code==401
    assert delete(client).status_code==429
    assert client.get('/api/auth/me').status_code==200
