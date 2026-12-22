import json
from urllib.error import URLError

import pytest
from fastapi.testclient import TestClient

from backend.app import email_verification
from backend.app.main import create_app
from backend.app.operations import AuthService


@pytest.fixture
def verification_client(monkeypatch, tmp_path):
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE', 'sqlite')
    monkeypatch.setenv('GRID_SENSE_DEMO_WARMUP', '0')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_MODEL', '')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_REQUIRED', '0')
    monkeypatch.setenv('GRID_SENSE_USERS_JSON', json.dumps([
        {'username': 'admin', 'role': 'admin', 'password': 'test-password',
         'email': 'admin@example.test'},
    ]))
    monkeypatch.setenv('GRID_SENSE_SESSION_DB', str(tmp_path / 'sessions.sqlite'))
    for key in ('OPERATIONS_DB', 'WORKSPACE_DB', 'WORKFLOW_DB', 'PHOTOS_DB', 'RAG_DB', 'WORKBOOK_DB'):
        monkeypatch.delenv(f'GRID_SENSE_{key}', raising=False)
    monkeypatch.setenv('GRID_SENSE_EMAIL_VERIFICATION', '1')
    for key in ('SERVICE_ID', 'TEMPLATE_ID', 'PUBLIC_KEY', 'PRIVATE_KEY'):
        monkeypatch.setenv(f'EMAILJS_{key}', f'test-{key.lower()}')
    sent = []

    class Accepted:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return None

    def deliver(request, timeout):
        assert request.full_url == 'https://api.emailjs.com/api/v1.0/email/send'
        assert request.get_method() == 'POST' and timeout == 8
        sent.append(json.loads(request.data))
        return Accepted()

    monkeypatch.setattr(email_verification, 'urlopen', deliver)
    with TestClient(create_app()) as client:
        yield client, sent


def password_step(client, password='test-password'):
    return client.post('/api/auth/login', json={
        'username': 'admin', 'password': password, 'email': 'untrusted@example.test',
    })


def test_email_verification_gates_session_and_uses_account_email(verification_client):
    client, sent = verification_client
    assert password_step(client, 'wrong-password').status_code == 401
    assert not sent
    result = password_step(client)
    assert result.status_code == 202
    assert 'gridsense_session' not in client.cookies
    assert client.get('/api/auth/me').status_code == 401
    assert password_step(client).status_code == 429
    assert len(sent) == 1
    assert sent[0]['accessToken'] == 'test-private_key'
    params = sent[0]['template_params']
    assert params['to_email'] == 'admin@example.test'
    challenge = result.json()
    assert challenge['masked_email'] == 'a***@example.test'
    assert challenge['expires_in'] == 300
    assert set(challenge) == {'verification_required', 'challenge_id', 'masked_email', 'expires_in'}
    body = {'challenge_id': challenge['challenge_id'], 'code': params['verification_code']}
    verified = client.post('/api/auth/verify-email', json=body)
    assert verified.status_code == 200 and verified.json()['role'] == 'admin'
    assert client.get('/api/auth/me').json()['role'] == 'admin'
    csrf = {'X-CSRF-Token': client.cookies['gridsense_csrf']}
    assert client.post('/api/auth/logout', headers=csrf).status_code == 204
    assert client.post('/api/auth/verify-email', json=body).status_code == 400


@pytest.mark.parametrize('expired', [False, True])
def test_code_is_rejected_after_attempt_limit_or_expiry(verification_client, monkeypatch, expired):
    client, sent = verification_client
    challenge_id = password_step(client).json()['challenge_id']
    code = sent[0]['template_params']['verification_code']
    if expired:
        now = email_verification.monotonic()
        monkeypatch.setattr(email_verification, 'monotonic', lambda: now + 301)
    else:
        wrong = str((int(code) + 1) % 1_000_000).zfill(6)
        for _ in range(5):
            assert client.post('/api/auth/verify-email', json={'challenge_id': challenge_id, 'code': wrong}).status_code == 400
    assert client.post('/api/auth/verify-email', json={'challenge_id': challenge_id, 'code': code}).status_code == 400
    assert client.get('/api/auth/me').status_code == 401


def test_email_service_failure_does_not_create_a_session(verification_client, monkeypatch):
    client, _ = verification_client

    def unavailable(*_args, **_kwargs):
        raise URLError('test error')

    monkeypatch.setattr(email_verification, 'urlopen', unavailable)
    assert password_step(client).status_code == 503
    assert client.get('/api/auth/me').status_code == 401


def test_password_only_sessions_cannot_be_resumed_with_email_verification_enabled(verification_client):
    client, _ = verification_client
    auth = AuthService()
    token, _ = auth.create_session(auth.users['admin'])
    client.cookies.set('gridsense_session', token)
    assert client.get('/api/auth/me').status_code == 401
