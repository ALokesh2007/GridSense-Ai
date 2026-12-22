"""Read-only adapter for the published AI/RAG RestrictedToolRegistry contract.

Inject as RestrictedToolRegistry(data_service=MLDataAdapter(analytics)).
The host still owns authorization, policy retrieval, and action permissions.
Legacy verified_data means fixture observations only, never verified field events.
"""
from collections import Counter
from .dataset import VERSION, stamp


class MLDataAdapter:
    def __init__(self, analytics):
        self.analytics=analytics

    def _as_of(self):
        return stamp(self.analytics.as_of)

    def load_history(self,feeder_id="F-12"):
        h=self.analytics.observed_history(feeder_id,168)
        rated=h["rated_capacity_kva"]
        records=[dict(observed_at=r["timestamp"],load_pct=round(100*r["load_kva"]/rated,3),
                      source=r["source"],simulated=True) for r in h["observations"]]
        return {"verified_data":records,"calculation":{
            "mean_load_pct":round(sum(r["load_pct"] for r in records)/len(records),3) if records else None,
            "latest_load_pct":records[-1]["load_pct"] if records else None},
            "unit":"% rated capacity","verified_at":self._as_of(),"simulated":True}

    def capacity(self,feeder_id="F-12"):
        a=self.analytics.asset(feeder_id)
        return {"verified_data":{"feeder_id":feeder_id,"capacity_pct":100,
                                  "rated_kva":a["rated_kva"],"connected_consumers":a["connected_consumers"],
                                  "source":f"{VERSION}:asset:{feeder_id}","simulated":True},
                "verified_at":self._as_of(),"simulated":True}

    def forecast(self,feeder_id="F-12",horizon="24h"):
        f=self.analytics.forecast(feeder_id,horizon)
        p=f["peak"]
        return {"prediction":{"horizon":horizon,"load_pct":f["peak_capacity_pct"],
                              "typical_peak_pct":round(100*f['observed']['typical_daily_peak_kva']/f['rated_capacity_kva'],2),
                              "uncertainty_pct":round(100*(p["upper_kva"]-p["predicted_kva"])/f["rated_capacity_kva"],2),
                              "method":"; ".join(f["assumptions"]),"source":f["evidence"][0],
                              "peak_at":p["timestamp"],"forecast_origin":f["forecast_origin"],
                              "predicted_peak_kva":p["predicted_kva"],"synthetic":True},
                "verified_at":self._as_of(),"simulated":True}

    def risk(self, asset_id="F-12", horizon="24h"):
        result = self.analytics.risk(asset_id, horizon)
        return {"prediction": {"classification": result['classification'],
                               "first_expected_overload": result['first_expected_overload'],
                               "available_capacity_kva": result['available_capacity_proxy_kva'],
                               "factors": result['contributing_factors'],
                               "evidence": result['evidence'], "probability": result['probability'],
                               "source": f"{VERSION}:risk:{asset_id}", "simulated": True},
                "limitations": result['limitations']}

    def model_evaluation(self, asset_id="F-12"):
        evaluation = self.analytics.fitted(asset_id)[4]
        return {"calculation": {"asset_id": asset_id, "model": "Ridge regression",
                                "model_mae_kva": evaluation['model']['mae_kva'],
                                "baseline_mae_kva": evaluation['baseline']['mae_kva'],
                                "holdout_start": evaluation['holdout_start'],
                                "holdout_end": evaluation['holdout_end'],
                                "empirical_holdout_coverage": evaluation['empirical_holdout_coverage'],
                                "uncertainty_half_width_kva": evaluation['uncertainty_half_width_kva'],
                                "source": f"{VERSION}:model-evaluation:{asset_id}"},
                "simulated": True, "limitations": "Time-ordered synthetic holdout; not validated on live utility demand."}

    def complaints(self):
        return [dict(complaint_id=e["event_id"],text=e["text"],language=e["language"],
                     location=e["village"],asset_id=e["asset_id"],feeder_id=e["feeder_id"],
                     created_at=e["observed_at"],verified=False,duplicate_of=e["duplicate_of"],simulated=True)
                for e in self.analytics.events if e["kind"]=="complaint"]

    def location_asset(self):
        return [dict(location=a["village"],asset_id=a["asset_id"],feeder_id=a["feeder_id"],simulated=True)
                for a in self.analytics.assets.values() if a["kind"]=="transformer"]

    def alerts(self):
        counts=Counter(e["asset_id"] for e in self.analytics.events if e["kind"]=="alert")
        return [dict(asset_id=ID,type="repeat_high_load",count=n,source=f"{VERSION}:alerts:{ID}",simulated=True)
                for ID,n in counts.items()]

    def maintenance(self):
        return [dict(village=e["village"],asset_id=e["asset_id"],status=e["status"],source=e["event_id"],
                     actual_coverage=e.get("actual_coverage"),simulated=True)
                for e in self.analytics.events if e["kind"]=="maintenance"]

    def field_evidence(self):
        e=next(e for e in self.analytics.events if e["event_id"]=="FE-12")
        return dict(evidence_id=e["event_id"],asset_id=e["asset_id"],related_asset_id=e["related_asset_id"],
                    note="Field note references a different transformer: "+e["text"],
                    status="unverified",verified_at=None,observed_at=e["observed_at"],delayed=e.get('delayed', False),simulated=True)
