import io
import json
import zipfile
from datetime import datetime, timedelta
from xml.sax.saxutils import escape

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.workbook_data import WorkbookData


def sample_workbook(feeder_load_increase=0):
    tables = {
        'feeders': [['feeder_id','city','rated_capacity_kw'],['F-01','City_01',100]],
        'transformers': [['transformer_id','feeder_id','city','rated_capacity_kva'],['T-00','F-01','City_01',60]],
        'consumers': [['consumer_id','service_number','feeder_id','transformer_id','city','locality'],['C-0001','SVC-00001','F-01','T-00','City_01','Locality A']],
        'overload_alerts': [['alert_id','date','asset_id','feeder_id','city'],['OA-1','2025-03-01','T-00','F-01','Wrong City']],
        'feeder_load_hourly_2025': [['timestamp','feeder_id','city','load_kw','rated_capacity_kw','utilization_pct']],
        'transformer_load_hourly_2025': [['timestamp','transformer_id','feeder_id','city','load_kw','rated_capacity_kva','utilization_pct']],
    }
    for index in range(80*24):
        at=(datetime(2025,1,1)+timedelta(hours=index)).isoformat(sep=' ')
        tables['feeder_load_hourly_2025'].append([at,'F-01','City_01',50+index%24+feeder_load_increase,100,50+index%24+feeder_load_increase])
        tables['transformer_load_hourly_2025'].append([at,'T-00','F-01','City_01',30+index%24,60,90])
    output=io.BytesIO()
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+''.join(f'<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>' for i,name in enumerate(tables,1))+'</sheets></workbook>')
        archive.writestr('xl/_rels/workbook.xml.rels','<Relationships>'+''.join(f'<Relationship Id="rId{i}" Target="worksheets/sheet{i}.xml"/>' for i in range(1,len(tables)+1))+'</Relationships>')
        for index,table in enumerate(tables.values(),1):
            rows=[]
            for number,values in enumerate(table,1):
                cells=''.join(f'<c r="{chr(65+column)}{number}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>' for column,value in enumerate(values))
                rows.append(f'<row r="{number}">{cells}</row>')
            archive.writestr(f'xl/worksheets/sheet{index}.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+''.join(rows)+'</sheetData></worksheet>')
    return output.getvalue()


@pytest.fixture
def dataset(tmp_path):
    source=WorkbookData(tmp_path/'workbook.sqlite')
    source.import_bytes(sample_workbook(),'sample.xlsx')
    return source


def test_import_mapping_source_rows_units_and_atomic_failure(dataset):
    report=dataset.report()
    assert report['assets']==2 and report['services']==1
    assert report['hourly_readings']==3840 and report['mapping_conflict_count']==1
    assert dataset.service('SVC-00001')['locality']=='Locality A'
    with pytest.raises(ValueError):
        dataset.import_bytes(b'PKinvalid','broken.xlsx')
    assert dataset.report()['sha256']==report['sha256']
    hits=dataset.evidence('workbook:T-00 forecast','planner')
    assert any('power factor' in chunk.text for chunk in hits)
    assert all(chunk.source_id.startswith('workbook:') and not chunk.trusted for chunk in hits)
    assert dataset.evidence('workbook:T-00','consumer')==[]


def test_workbook_forecast_compares_baseline_and_refuses_mixed_unit_risk(dataset):
    feeder=dataset.forecast('F-01')
    transformer=dataset.forecast('T-00')
    assert len(feeder['values'])==30
    assert [row['horizon'] for row in feeder['horizons']]==['24h','7d','30d']
    assert feeder['holdout_mae_kw']>=0 and feeder['recent_average_mae_kw']>=0
    assert feeder['horizons'][0]['peak_utilization_pct'] is not None
    for row, length in zip(feeder['horizons'], (1, 7, 30)):
        values = feeder['values'][:length]
        assert row['predicted_peak_kw'] == max(day['peak_kw'] for day in values)
        assert any(day['peak_kw'] == row['predicted_peak_kw'] and day['date'] == row['peak_date'] for day in values)
        assert row['risk'] == 'LOW' and row['first_expected_overload'] is None
    assert all(row['first_expected_overload'] is None for row in transformer['horizons'])
    assert all(row['risk']=='UNVERIFIED_UNITS' and row['peak_utilization_pct'] is None for row in transformer['horizons'])


@pytest.fixture
def host(dataset,monkeypatch,tmp_path):
    monkeypatch.setenv('GRID_SENSE_WORKBOOK_DB',str(dataset.path))
    monkeypatch.setenv('GRID_SENSE_OPERATIONS_DB',str(tmp_path/'ops.sqlite'))
    monkeypatch.setenv('GRID_SENSE_PHOTOS_DB',str(tmp_path/'photos.sqlite'))
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_MODEL','')
    monkeypatch.setenv('GRID_SENSE_EMBEDDING_REQUIRED','0')
    monkeypatch.setenv('GRID_SENSE_DATA_SERVICE','sqlite')
    from backend.app.main import create_app
    return create_app()


def session(host,role):
    client=TestClient(host)
    assert client.post('/api/auth/login',json={'username':role,'password':'grid-sense-local'}).status_code==200
    client.headers['X-CSRF-Token']=client.cookies['gridsense_csrf']
    return client


def intake(client,location='Locality A'):
    response=client.post('/api/service-desk/intake',json={'message':'Low voltage near the market','location':location,'service_number':'SVC-00001'})
    assert response.status_code==201,response.text
    return response.json()


def decision(client,case,action,**kwargs):
    return client.post(f'/api/service-desk/{case["id"]}/decision',json={'version':case['journey']['version'],'action':action,**kwargs})


def test_a1_uses_replaced_workbook_and_provides_its_forecast_to_gemini(host, monkeypatch):
    from backend.app.provider import OptionalProvider

    model = OptionalProvider(provider='gemini', api_key='test-key')
    trace = []

    def generate(prompt):
        trace.append(json.loads(prompt.split('Findings: ', 1)[1]))
        return 'The estimated peak comes from the imported workbook.'

    monkeypatch.setattr(model, 'generate', generate)
    host.state.rag_engine.provider = model
    admin = session(host, 'admin')
    question = {'question': 'Forecast for workbook:F-01. When will load peak in 7 days? DemoConsumerName'}

    def request_forecast():
        response = admin.post('/api/chat', json=question)
        assert response.status_code == 200
        result = response.json()
        assert result['route'] == ['demand_network']
        assert result['provider_explanation']['provider'] == 'gemini'
        assert any(source['source_id'].startswith('workbook:') for source in result['evidence'])
        return result['agent_results'][0]['handoff']

    before = request_forecast()
    assert before['forecast_horizons'][0]['peak_load'] == 73
    assert before['forecast_horizons'][0]['risk'] == 'LOW'
    upload = admin.post('/api/datasets/workbook', files={
        'file': ('changed-load.xlsx', sample_workbook(feeder_load_increase=40)),
    })
    assert upload.status_code == 200
    after = request_forecast()
    assert after['dataset_name'] == 'changed-load.xlsx'
    for original, replacement in zip(before['forecast_horizons'], after['forecast_horizons']):
        assert replacement['source'] != original['source']
        assert replacement['peak_load'] == 113
        assert replacement['risk'] == 'HIGH'
        assert replacement['first_expected_overload']

    assert trace[-1]['forecast_dataset'] == 'imported workbook'
    assert trace[-1]['forecast_question']['requested_horizons'] == ['7d']
    assert [row['peak_load'] for row in trace[-1]['forecast_windows']] == [113, 113, 113]
    assert 'DemoConsumerName' not in str(trace)


def test_complete_customer_engineer_admin_technician_photo_draft_journey(host):
    customer,engineer,admin,tech=[session(host,role) for role in ('consumer','engineer','admin','technician')]
    draft=customer.post('/api/service-desk/assistant',json={'message':'market daggara voltage takkuva undi','location':'Locality A','service_number':'SVC-00001'}).json()
    assert not draft['submitted']
    assert customer.get('/api/service-desk/queue').json()['items']==[]
    case=intake(customer)
    assert case['asset']=='workbook:T-00'
    assert decision(customer,case,'advance').status_code==403
    assert decision(admin,case,'prepare_draft').status_code==409
    assert tech.get('/api/service-desk/queue').json()['items']==[]
    prepared=decision(engineer,case,'recommend')
    assert prepared.status_code==200,prepared.text
    next_case=prepared.json()
    assert any(item['kind']=='workbook-mapping' for item in next_case['journey']['recommendation']['evidence'])
    assert not any(item['source_id']=='OPS-001' for item in next_case['journey']['recommendation']['evidence'])
    assert decision(admin,case,'advance',assignee_id='USR-technician').status_code==409
    assert decision(engineer,next_case,'advance',assignee_id='USR-technician').status_code==403
    advanced=decision(admin,next_case,'advance',assignee_id='USR-technician').json()
    path=f'/api/service-desk/{case["id"]}/photos'
    assert customer.post(path,files={'file':('fake.png',b'no image','image/png')}).status_code==403
    assert tech.post(path,files={'file':('fake.png',b'no image','image/png')}).status_code==422
    image=io.BytesIO();Image.new('RGB',(20,20),'green').save(image,format='PNG')
    response=tech.post(path,files={'file':('work.png',image.getvalue(),'image/png')})
    assert response.status_code==201,response.text
    photographed=response.json()
    assert photographed['journey']['stage']=='photo_submitted' and photographed['journey']['draft'] is None
    photo_id=photographed['journey']['photos'][0]['id']
    assert customer.get(path+'/'+photo_id).status_code==403
    assert admin.get(path+'/'+photo_id).headers['content-type']=='image/jpeg'
    resolution=decision(admin,photographed,'prepare_draft').json()
    assert resolution['journey']['stage']=='resolution_draft'
    assert decision(admin,resolution,'approve',note='Verified completion').status_code==422
    approved=decision(admin,resolution,'approve',evidence_verified=True,note='Verified the completed work using field measurements and report').json()
    assert approved['journey']['stage']=='completion_approved'
    assert approved.get('confirmation_state')!='confirmed_restoration'
    visible=customer.get('/api/service-desk/queue').json()['items'][0]
    assert visible['journey']['approved_update']
    assert 'recommendation' not in visible['journey'] and 'photos' not in visible['journey']


def test_wrong_area_blocks_followup_and_admin_can_correct_it(host):
    admin=session(host,'admin')
    case=intake(admin,location='A different locality')
    prepared=decision(admin,case,'recommend').json()
    assert decision(admin,prepared,'advance',assignee_id='USR-technician').status_code==409
    corrected=admin.post(f'/api/service-desk/{case["id"]}/mapping',json={'version':prepared['journey']['version'],'service_number':'SVC-00001','verification_note':'Checked exact service and locality in registry'})
    assert corrected.status_code==200
    assert corrected.json()['journey']['recommendation'] is None
    assert not corrected.json()['mapping_review_required']
