from __future__ import annotations
from datetime import datetime, timezone

from .data import ControlledDataService
from .matching import complaint_matches


class RestrictedToolRegistry:
    permissions = {
        "demand_network": {"load_history", "weather", "capacity", "forecast", "alerts", "maintenance"},
        "consumer_field": {"complaints", "location_asset", "field_evidence", "draft_update", "inspection_priorities"},
        "coordinator": set(),
    }

    def __init__(self, data_service: ControlledDataService | None = None):
        self.data = data_service or ControlledDataService()

    def call(self, agent: str, tool: str, **kwargs):
        if tool not in self.permissions.get(agent, set()):
            raise PermissionError(f"{agent} is not allowed to use {tool}")
        if tool == "load_history": return self.data.load_history(kwargs.get("feeder_id", "F-12"))
        if tool == "capacity":
            return self.data.capacity(kwargs.get("feeder_id", "F-12"))
        if tool == "forecast":
            return self.data.forecast(kwargs.get("feeder_id", "F-12"), kwargs.get("horizon", "24h"))
        if tool == "weather": return self.data.weather() if hasattr(self.data, 'weather') else {"verified_data": {"condition": "hot and dry", "source": "synthetic weather fixture"}}
        if tool == "alerts": return {"verified_data": self.data.alerts()}
        if tool == "maintenance": return {"verified_data": self.data.maintenance()}
        if tool == "complaints":
            return {"verified_data": complaint_matches(kwargs.get("query", ""), self.data.complaints()), "limitations": "text similarity is a review signal, not proof of a common fault"}
        if tool == "location_asset": return {"verified_data": self.data.location_asset()}
        if tool == "field_evidence": return {"verified_data": self.data.field_evidence()}
        if tool == "draft_update": return {"draft": "Draft only: staff verification is required before any public update.", "sent": False}
        if tool == "inspection_priorities": return self.data.inspection_priorities() if hasattr(self.data, 'inspection_priorities') else {"recommendation": ["Inspect T-04 after staff approval", "Verify Village B/T-03 versus Village C/T-09 before merging complaints"], "dispatch_requested": False}
        raise KeyError(tool)
