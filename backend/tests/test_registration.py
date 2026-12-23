import json
import sqlite3
import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def app(monkeypatch,tmp_path):
    for key in ('SESSION','OPERATIONS','WORKSPACE','WORKFLOW','RAG','PHOTOS'):
        monkeypatch.setenv(f'GRID_SENSE_{key}_DB',str(tmp_path/(key.lower()+'.sqlite')))
    for key,value in {'WORKBOOK_DB':'','DATA_SERVICE':'sqlite','LLM_PROVIDER':'none','EMBEDDING_MODEL':'','EMBEDDING_REQUIRED':'0','DEMO_WARMUP':'0','EMAIL_VERIFICATION':'0','USERS_JSON':'','LOCAL_PASSWORD':'grid-sense-local','DEMO_ACCOUNTS':'1','ALLOW_REGISTRATION':'1'}.items():
        monkeypatch.setenv('GRID_SENSE_'+key,value)
    from backend.app.main import create_app
    return create_app()


def payload(**extra):
    return {'username':'new.consumer','display_name':'Sample Consumer','email':'sample@example.com','password':'a-test-password-123',**extra}


def login(client,name='new.consumer',password='a-test-password-123'):
    response=client.post('/api/auth/login',json={'username':name,'password':password})
    assert response.status_code==200,response.text
    client.headers['X-CSRF-Token']=client.cookies['gridsense_csrf']
    return response


def test_registered_account_is_consumer_persistent_and_password_is_hashed(app):
    client=TestClient(app)
    response=client.post('/api/auth/register',json=payload())
    assert response.status_code==201,response.text
    assert response.json()['account']['role']=='consumer'
    assert client.get('/api/auth/me').status_code==401
    auth=app.state.auth
    stored=auth._session_db.execute('SELECT password_hash FROM registered_users').fetchone()[0]
    assert stored.startswith('pbkdf2_sha256$') and payload()['password'] not in stored
    from backend.app.operations import AuthService
    reopened=AuthService()
    assert reopened.authenticate('new.consumer',payload()['password'])['role']=='consumer'
    login(client)
    assert client.post('/api/chat',json={'question':'all complaints'}).status_code==403
    assert client.get('/api/admin/storage').status_code==403


def test_signup_cannot_choose_staff_role_or_claim_existing_service(app):
    client=TestClient(app)
    assert client.post('/api/auth/register',json=payload(role='admin')).status_code==422
    assert client.post('/api/auth/register',json=payload(service_number='CON-531')).status_code==422
    assert client.post('/api/auth/register',json=payload()).status_code==201
    login(client)
    snapshot=client.get('/api/workspace').json()
    assert all(not rows for rows in snapshot['modules'])
    assert client.get('/api/complaints/mine').json()['items']==[]
    assert client.get('/api/complaints/C-101').status_code==403
    assert client.get('/api/service-desk/context').json()['sample_service']==''
    stolen=client.post('/api/complaints',json={'type':'Low voltage','location':'Village A','description':'Trying another service binding','service_number':'CON-531'})
    assert stolen.status_code==403
    own=client.post('/api/complaints',json={'type':'Low voltage','location':'Village A','description':'My own new unverified supply observation'})
    assert own.status_code==200
    assert [row['id'] for row in client.get('/api/complaints/mine').json()['items']]==[own.json()['id']]


def test_duplicate_and_reserved_names_are_rejected(app):
    client=TestClient(app)
    assert client.post('/api/auth/register',json=payload()).status_code==201
    assert client.post('/api/auth/register',json=payload(username='NEW.CONSUMER')).status_code==409
    assert client.post('/api/auth/register',json=payload(username='demo-admin')).status_code==409
    assert client.post('/api/auth/register',json=payload(username='admin')).status_code==409


def test_registration_validation_disable_and_rate_limit(app,monkeypatch):
    client=TestClient(app)
    assert client.post('/api/auth/register',json=payload(password='short')).status_code==422
    assert client.post('/api/auth/register',json=payload(display_name='  ')).status_code==422
    assert client.post('/api/auth/register',json=payload(email='invalid')).status_code==422
    monkeypatch.setenv('GRID_SENSE_ALLOW_REGISTRATION','0')
    assert not client.get('/api/auth/options').json()['registration_enabled']
    assert client.post('/api/auth/register',json=payload()).status_code==403
    monkeypatch.setenv('GRID_SENSE_ALLOW_REGISTRATION','1')
    for _ in range(5):assert client.post('/api/auth/register',json=payload(username='admin')).status_code==409
    assert client.post('/api/auth/register',json=payload()).status_code==429


def test_demo_credentials_are_explicit_sample_accounts_only(app,monkeypatch):
    client=TestClient(app)
    options=client.get('/api/auth/options').json()
    assert options['demo_password']=='grid-sense-demo'
    assert {row['username'] for row in options['demo_accounts']}=={'demo-'+role for role in ('admin','manager','engineer','support','technician','consumer')}
    assert login(client,'demo-admin','grid-sense-demo').json()['role']=='admin'
    monkeypatch.setenv('GRID_SENSE_DEMO_ACCOUNTS','0')
    from backend.app.main import create_app
    hidden=TestClient(create_app()).get('/api/auth/options').json()
    assert hidden['demo_accounts']==[] and hidden['demo_password'] is None


def test_deleted_registered_account_cannot_return_after_restart(app):
    client=TestClient(app)
    assert client.post('/api/auth/register',json=payload()).status_code==201
    login(client)
    assert client.request('DELETE','/api/auth/account',json={'password':payload()['password'],'confirmation':'DELETE'}).status_code==204
    assert app.state.auth._session_db.execute('SELECT COUNT(*) FROM registered_users').fetchone()[0]==0
    from backend.app.operations import AuthService
    assert AuthService().authenticate('new.consumer',payload()['password']) is None
    client.headers.pop('X-CSRF-Token',None)
    assert client.post('/api/auth/register',json=payload()).status_code==409


def test_demo_login_does_not_weaken_normal_email_verification(monkeypatch,tmp_path):
    for key in ('OPERATIONS','WORKSPACE','WORKFLOW','RAG','PHOTOS'):
        monkeypatch.setenv(f'GRID_SENSE_{key}_DB',str(tmp_path/(key.lower()+'.sqlite')))
    monkeypatch.setenv('GRID_SENSE_WORKBOOK_DB','')
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE','sqlite')
    monkeypatch.setenv('GRID_SENSE_LLM_PROVIDER','none')
    monkeypatch.setenv('GRID_SENSE_SESSION_DB',str(tmp_path/'email.sqlite'))
    monkeypatch.setenv('GRID_SENSE_DEMO_ACCOUNTS','1')
    monkeypatch.setenv('GRID_SENSE_EMAIL_VERIFICATION','1')
    monkeypatch.setenv('GRID_SENSE_DEMO_WARMUP','0')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_MODEL','')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_REQUIRED','0')
    monkeypatch.setenv('GRID_SENSE_USERS_JSON',json.dumps([{'username':'real-manager','role':'manager','password':'private-test-password','email':'test@example.com'}]))
    for key in ('SERVICE_ID','TEMPLATE_ID','PUBLIC_KEY','PRIVATE_KEY'):monkeypatch.setenv('EMAILJS_'+key,'test')
    from backend.app.email_verification import EmailVerification
    calls=[]
    monkeypatch.setattr(EmailVerification,'_send',lambda self,recipient,code:calls.append(recipient))
    from backend.app.main import create_app
    client=TestClient(create_app())
    assert client.post('/api/auth/login',json={'username':'demo-manager','password':'grid-sense-demo'}).status_code==200
    assert calls==[]
    assert client.get('/api/auth/me').json()['role']=='manager'
    client.headers['X-CSRF-Token']=client.cookies['gridsense_csrf']
    assert client.post('/api/auth/logout').status_code==204
    result=client.post('/api/auth/login',json={'username':'real-manager','password':'private-test-password'})
    assert result.status_code==202 and calls==['test@example.com']
    assert client.get('/api/auth/me').status_code==401
    assert 'private-test-password' not in client.get('/api/auth/options').text
