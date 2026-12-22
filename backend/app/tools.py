from __future__ import annotations
from datetime import datetime, timezone
import pandas as pd


class RestrictedToolRegistry:
    permissions = {
        "demand_network": {"load_history", "weather", "capacity", "forecast", "alerts", "maintenance"},
        "consumer_field": {"complaints", "location_asset", "field_evidence", "draft_update", "inspection_priorities"},
        "coordinator": set(),
    }

    def __init__(self):
        self.complaint_records = [
            {"complaint_id": "C-101", "text": "Low voltage near market", "location": "Village A", "asset_id": "T-04", "verified": False},
            {"complaint_id": "C-102", "text": "కరెంట్ వోల్టేజ్ తక్కువ market", "location": "Village A", "asset_id": "T-04", "verified": False},
            {"complaint_id": "C-103", "text": "low voltage near market", "location": "Village B", "asset_id": "T-09", "verified": False},
        ]

    def call(self, agent: str, tool: str, **kwargs):
        if tool not in self.permissions.get(agent, set()):
            raise PermissionError(f"{agent} is not allowed to use {tool}")
        if tool == "load_history":
            df = pd.DataFrame({"date": pd.date_range(end=pd.Timestamp.now(tz="UTC"), periods=7), "load_pct": [72, 78, 81, 84, 86, 91, 94]})
            return {"verified_data": df.to_dict("records"), "calculation": {"mean_load_pct": round(float(df.load_pct.mean()), 2), "latest_load_pct": int(df.load_pct.iloc[-1])}, "unit": "% capacity", "verified_at": datetime.now(timezone.utc).isoformat()}
        if tool == "capacity":
            return {"verified_data": {"feeder_id": kwargs.get("feeder_id", "F-12"), "capacity_pct": 100, "connected_consumers": 1850}, "verified_at": datetime.now(timezone.utc).isoformat()}
        if tool == "forecast":
            horizon = kwargs.get("horizon", "24h")
            value = {"24h": 108, "7d": 101, "30d": 96}.get(horizon, 108)
            return {"prediction": {"horizon": horizon, "load_pct": value, "uncertainty_pct": 8}, "method": "deterministic synthetic baseline", "verified_at": datetime.now(timezone.utc).isoformat()}
        if tool == "weather": return {"verified_data": {"condition": "hot and dry", "source": "synthetic weather fixture"}}
        if tool == "alerts": return {"verified_data": [{"asset_id": "T-04", "type": "repeat_high_load", "count": 3}]}
        if tool == "maintenance": return {"verified_data": [{"village": "Village A", "asset_id": "T-04", "status": "planned"}]}
        if tool == "complaints":
            from .matching import complaint_matches
            return {"verified_data": complaint_matches(kwargs.get("query", ""), self.complaint_records), "limitations": "text similarity is a review signal, not proof of a common fault"}
        if tool == "location_asset":
            return {"verified_data": [{"location": "Village A", "asset_id": "T-04", "feeder_id": "F-12"}, {"location": "Village B", "asset_id": "T-09", "feeder_id": "F-08"}]}
        if tool == "field_evidence": return {"verified_data": {"status": "unverified", "note": "field note references a different transformer", "last_verified": None}}
        if tool == "draft_update": return {"draft": "Draft only: staff verification is required before any public update.", "sent": False}
        if tool == "inspection_priorities": return {"recommendation": ["Inspect T-04 after staff approval", "Verify Village B mapping before merging complaints"], "dispatch_requested": False}
        raise KeyError(tool)
