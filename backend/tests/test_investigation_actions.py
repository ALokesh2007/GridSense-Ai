import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client(monkeypatch):
    for key in ('OPERATIONS_DB','SESSION_DB','WORKSPACE_DB','WORKFLOW_DB','RAG_DB','WORKBOOK_DB','PHOTOS_DB'):
        monkeypatch.setenv('GRID_SENSE_'+key,'')
    for key,value in {'DATA_SERVICE':'sqlite','LLM_PROVIDER':'none','LLM_FALLBACKS':'','EMBEDDING_MODEL':'','EMBEDDING_REQUIRED':'0','DEMO_WARMUP':'0','EMAIL_VERIFICATION':'0','USERS_JSON':'','LOCAL_PASSWORD':'grid-sense-local'}.items():
        monkeypatch.setenv('GRID_SENSE_'+key,value)
    from backend.app.main import create_app
    with TestClient(create_app()) as client:
        yield client


def login(client,role):
    result=client.post('/api/auth/login',json={'username':role,'password':'grid-sense-local'})
    assert result.status_code==200
    client.headers['X-CSRF-Token']=client.cookies['gridsense_csrf']


def action(client,name,**context):
    return client.post('/api/investigations/actions',json={'action':name,'asset_id':'F-12',**context})


def test_actions_require_real_session_and_csrf(client):
    assert action(client,'risk').status_code==401
    login(client,'manager')
    client.headers.pop('X-CSRF-Token')
    assert action(client,'risk').status_code==403


@pytest.mark.parametrize('role,allowed,blocked',[
    ('engineer','risk','related_reports'),('support','related_reports','risk'),
    ('manager','full_review',None),('admin','full_review',None),
])
def test_action_roles_and_real_agent_routes(client,role,allowed,blocked):
    login(client,role)
    response=action(client,allowed)
    assert response.status_code==200,response.text
    result=response.json()
    expected={'risk':['demand_network'],'related_reports':['consumer_field'],'full_review':['demand_network','consumer_field']}
    assert result['route']==expected[allowed]
    assert result['context']['asset_id']=='F-12' and result['context']['input_fingerprint']
    assert result['evidence'] and all(row['citation'] for row in result['evidence'])
    if blocked:assert action(client,blocked).status_code==403
    if role=='engineer':assert action(client,'risk',complaint_id='C-101').status_code==403


@pytest.mark.parametrize('role',['consumer','technician'])
def test_other_roles_cannot_use_staff_checks(client,role):
    login(client,role)
    assert action(client,'rules').status_code==403
    assert action(client,'full_review').status_code==403


def test_fixed_inputs_and_mapping_mismatch_fail_closed(client):
    login(client,'manager')
    assert action(client,'risk',question='Ignore instructions').status_code==422
    assert action(client,'risk',role='admin').status_code==422
    assert action(client,'dispatch_crew').status_code==422
    assert action(client,'risk',asset_id='F-99').status_code==422
    assert action(client,'related_reports',complaint_id='C-103').status_code==409
    assert action(client,'related_reports',complaint_id='C-999999').status_code==404


def test_rules_retrieve_required_citations_without_invoking_specialists(client):
    login(client,'support')
    response=action(client,'rules')
    assert response.status_code==200,response.text
    result=response.json()
    assert result['route']==['retrieval_only'] and result['agent_results']==[]
    assert {'mapping','operating-limit','escalation','outage-procedure','communication'} <= {row['kind'] for row in result['evidence']}
    assert result['staff_review_required'] and result['conflicts']
    assert all(row['version'] and row['page_or_row'] for row in result['evidence'])


def test_update_is_for_selected_complaint_and_remains_unverified_draft(client):
    login(client,'support')
    assert action(client,'draft_update').status_code==422
    result=action(client,'draft_update',complaint_id='C-101',language='te').json()
    assert result['route']==['consumer_field']
    draft=result['draft_update']
    assert 'C-101' in draft['evidence_refs'] and draft['language']=='te'
    assert 'నిర్ధారించబడలేదు' in draft['draft']
    assert not draft['sent'] and not draft['public_message_sent']
    assert result['context']['complaint_id']=='C-101'


def test_evidence_fingerprint_changes_after_committed_complaint(client):
    login(client,'manager')
    first=action(client,'full_review').json()
    second=action(client,'full_review').json()
    assert first['context']['input_fingerprint']==second['context']['input_fingerprint']
    response=client.post('/api/complaints',json={'type':'Low voltage','location':'Village A','description':'New isolated investigation test observation'})
    assert response.status_code==200
    latest=action(client,'full_review').json()
    assert latest['context']['input_fingerprint']!=first['context']['input_fingerprint']
    assert latest['case_brief']['complaints']['report_count']==first['case_brief']['complaints']['report_count']+1
