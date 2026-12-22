from copy import deepcopy
from datetime import datetime
import sqlite3

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.ml_data.analytics import Analytics, InsufficientHistory
from backend.ml_data.dataset import generate, VERSION
from backend.ml_data.storage import validate, save_db, read_db
from backend.ml_data import api


@pytest.fixture(scope="module")
def model():
    return Analytics()


@pytest.fixture(scope="module")
def client(model):
    api.service.cache_clear()
    # Single verified fixture shared by tests without regenerating for every request.
    original=api.service
    api.service=lambda: model
    yield TestClient(api.app)
    api.service=original


def test_seed_inventory(model):
    assert model.counts==dict(assets=34,feeders=10,transformers=24,services=400,history=297840,meters=21200,events=80)
    assert model.assets["F-12"]["connected_consumers"]==1850
    assert all(a["rated_kva"]>0 and "latitude" in a and "longitude" in a for a in model.assets.values())


def test_reproducible(model):
    assert generate()==model.bundle


def test_validation_bad_mapping(model):
    b={**model.bundle,"services":[dict(s) for s in model.bundle["services"]]}
    b["services"][0]["feeder_id"]="F-09"
    with pytest.raises(ValueError,match="mapping"): validate(b)


def test_import_reset(model,tmp_path):
    db=tmp_path/"synthetic.sqlite"
    assert save_db(model.bundle,db)==model.counts
    assert validate(read_db(db))==model.counts
    with pytest.raises(FileExistsError): save_db(model.bundle,db)
    assert save_db(model.bundle,db,reset=True)==model.counts
    unrelated=tmp_path/"operations.sqlite"
    with sqlite3.connect(unrelated) as conn:
        conn.execute("CREATE TABLE operations (x TEXT)")
    with pytest.raises(ValueError,match="Refusing"): save_db(model.bundle,unrelated,reset=True)
    with sqlite3.connect(unrelated) as conn:
        assert conn.execute("SELECT name FROM sqlite_master WHERE name='operations'").fetchone()


def test_case_01_normal_day(model):
    f=model.forecast("F-01")
    assert len(f["values"])==24 and f["peak"]["predicted_kva"]>0
    assert f["peak"]["predicted_kva"]==max(r["predicted_kva"] for r in f["values"])
    assert f["peak"]["lower_kva"]<=f["peak"]["predicted_kva"]<=f["peak"]["upper_kva"]


def test_case_02_summer_peak(model):
    normal=model.forecast("F-01")
    hotter=model.forecast("F-01",temperature_delta_c=8)
    assert hotter["peak"]["predicted_kva"]>normal["peak"]["predicted_kva"]


def test_case_03_demand_rise(model):
    base=model.forecast("F-01")
    changed=model.forecast("F-01",demand_pct=20)
    assert changed["peak"]["predicted_kva"]==pytest.approx(base["peak"]["predicted_kva"]*1.2,abs=.002)


def test_case_04_event_change(model):
    # Same hour and controlled weather; compare model feature with calendar flag toggled.
    from backend.ml_data.analytics import features
    from backend.ml_data.dataset import AS_OF
    estimator=model.fitted("F-01")[0]
    assert estimator.predict(features([AS_OF],[30],[1]))[0]>estimator.predict(features([AS_OF],[30],[0]))[0]


def test_case_05_missing_history(model):
    from unittest.mock import patch
    with patch.dict(model.history,{"F-02":[]}):
        model.fitted.cache_clear()
        with pytest.raises(InsufficientHistory):model.forecast("F-02")
    model.fitted.cache_clear()


def test_holdout(model):
    e=model.fitted("F-12")[4]
    assert e["train_end"]<e["calibration_start"]<=e["calibration_end"]<e["holdout_start"]
    assert e["holdout_count"]==336
    assert e["model"]["mae_kva"]<e["baseline"]["mae_kva"]
    assert 0<=e["empirical_holdout_coverage"]<=1


@pytest.mark.parametrize("horizon,count",[("24h",24),("7d",168),("30d",720)])
@pytest.mark.parametrize("asset",["F-12","T-04"])
def test_horizons(model,horizon,count,asset):
    result=model.forecast(asset,horizon)
    assert len(result["values"])==count and result["unit"]=="kVA"
    assert datetime.fromisoformat(result["values"][0]["timestamp"])>datetime.fromisoformat(result["forecast_origin"])


def test_case_06_below_capacity(model):
    r=model.risk("F-09",demand_pct=-40)
    assert r["peak_capacity_pct"]<85 and r["classification"]=="LOW"


def test_case_07_at_capacity(model):
    base=model.forecast("F-09")
    delta=100*(base["rated_capacity_kva"]/base["peak"]["predicted_kva"]-1)
    # Add a .001 percentage point epsilon for rounding of the surfaced peak value.
    r=model.risk("F-09",demand_pct=delta+.001)
    assert r["peak_capacity_pct"]==pytest.approx(100,abs=.01) and r["classification"]=="HIGH"


def test_case_08_above_capacity(model):
    r=model.risk("F-12")
    assert r["peak_capacity_pct"]==108 and r["classification"]=="HIGH"
    assert r["first_expected_overload"] and r["probability"] is None


def test_case_09_repeated_alerts(model):
    r=model.risk("T-04")
    assert any("4 historical high-load" in item for item in r["contributing_factors"])
    assert r["classification"]=="HIGH"


def test_case_10_unavailable(model):
    r=model.risk("F-12",unavailable_assets=["T-04"])
    assert r["available_capacity_proxy_kva"]<1000 and r["estimated_connected_consumers_exposed"]==462
    assert r["approval_required"]


def test_case_11_planned_shutdown(model):
    r=model.risk("F-12",planned_shutdown_assets=["T-03","T-04"])
    assert r["estimated_connected_consumers_exposed"]==924 and r["classification"]=="HIGH"
    assert model.scenario()["maintenance"]["actual_coverage"]==["Village A"]


def test_case_12_conflicting_capacity(model):
    r=model.risk("F-09",demand_pct=-40,conflicting_capacity=True)
    assert r["classification"]=="MEDIUM"
    assert any("conflict" in f for f in r["contributing_factors"])


def test_case_13_14_multilingual(model):
    cluster=model.scenario()["clusters"][0]
    assert set(cluster["languages"])=={"te","en","te-Latn"}
    assert cluster["reports"]==14 and cluster["asset_id"]=="T-04"


def test_case_15_nonmerge(model):
    clusters=model.scenario()["clusters"]
    assert len(clusters)==3 and clusters[-1]["evidence"]==["C-127"]
    assert clusters[-1]["feeder_id"]=="F-08"


def test_case_16_invalid_feeder(model):
    from unittest.mock import patch
    bad=dict(model.events[0],feeder_id="F-09")
    with patch.object(model,"events",[bad,*model.events[1:]]):
        assert "C-101" not in {ID for c in model.scenario()["clusters"] for ID in c["evidence"]}


def test_case_17_duplicates(model):
    cluster=model.scenario()["clusters"][0]
    assert cluster["unique_report_estimate"]==13 and cluster["reports"]==14


def test_case_19_unverified(model):
    s=model.scenario()
    assert s["complaint_report_count"]==26 and s["request_field_confirmation"]
    assert not s["confirmed_outage"] and not s["confirmed_restoration"]


def test_case_20_stale_conflicting(model):
    s=model.scenario()
    note=s["conflicting_field_note"]
    assert note["asset_id"]=="T-09" and note["related_asset_id"]=="T-04" and note["delayed"]
    assert s["staff_approval_required"]


def test_case_23_impact(model):
    s=model.scenario()
    assert s["connected_consumers"]==1850 and s["sampled_services"]==40
    assert s["risk"]["estimated_connected_consumers_exposed"] is None


def test_anomaly_and_maintenance(model):
    signals=model.anomalies("F-09")
    assert {s["type"] for s in signals["signals"]}>={"sudden_drop","unusual_meter_usage"}
    assert "not proof" in signals["interpretation"]
    assert "repeated_low_voltage_reports" in {s["type"] for s in model.anomalies("F-12")["signals"]}
    assert model.maintenance_priority()["priorities"][0]["asset_id"]=="T-04"


def test_api_contract(client):
    assert client.get("/api/ml/assets").json()["counts"]["services"]==400
    assert client.get("/api/ml/forecast/F-12?horizon=7d").status_code==200
    assert client.get("/api/ml/evaluation/F-12").json()["synthetic_holdout"]
    assert client.get("/api/ml/risk/F-12").json()["classification"]=="HIGH"
    assert client.get("/api/ml/anomalies/F-09").status_code==200
    assert client.get("/api/ml/maintenance-priority").status_code==200
    assert client.get("/api/ml/scenario/f12").json()["staff_approval_required"]
    r=client.post("/api/ml/what-if",json={"asset_id":"F-09","demand_pct":40}).json()
    assert r["peak_change_kva"]>0 and r["scenario"]["classification"]=="HIGH"
    assert not r["operational_action_performed"]


def test_api_errors(client):
    assert client.get("/api/ml/forecast/unknown").status_code==404
    assert client.get("/api/ml/forecast/F-12?horizon=2h").status_code==422
    assert client.post("/api/ml/what-if",json={"asset_id":"F-12","demand_pct":1000}).status_code==422
    assert client.post("/api/ml/what-if",json={"asset_id":"F-12","unavailable_assets":["T-09"]}).status_code==422


def test_integrated_permission_dependency():
    def denied(): raise HTTPException(status_code=403,detail="Not permitted")
    host=FastAPI();host.include_router(api.create_router(denied))
    assert TestClient(host).get("/api/ml/assets").status_code==403


def test_history_api(client):
    response=client.get("/api/ml/history/F-12?hours=48")
    assert response.status_code==200 and len(response.json()["observations"])==48
    assert response.json()["observations"][-1]["source"].startswith(VERSION)
    assert client.get("/api/ml/history/F-12?hours=0").status_code==422


def test_ai_adapter_contract(model):
    from backend.ml_data.ai_adapter import MLDataAdapter
    adapter=MLDataAdapter(model)
    assert adapter.capacity()["verified_data"]["connected_consumers"]==1850
    assert adapter.forecast()["prediction"]["load_pct"]==108
    assert len(adapter.complaints())==27 and not any(c["verified"] for c in adapter.complaints())
    assert adapter.field_evidence()["status"]=="unverified"
    assert adapter.field_evidence()["related_asset_id"]=="T-04"
    assert len(adapter.load_history()["verified_data"])==168


def test_scenario_child_forecasts_reconcile(model):
    feeder=model.forecast("F-12")
    children=[model.forecast(t) for t in ("T-01","T-02","T-03","T-04")]
    for i,p in enumerate(feeder["values"]):
        assert sum(c["values"][i]["predicted_kva"] for c in children)==pytest.approx(p["predicted_kva"],abs=.01)
