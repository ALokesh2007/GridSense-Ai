from __future__ import annotations
from ..data import ControlledDataService
from ..area_groups import group_by_area
from ..matching import complaint_matches
from ..ml.anomaly_detection import network_anomalies
from ..ml.forecasting import network_weather
import pandas as pd


class RestrictedToolRegistry:
    permissions = {
        "demand_network": {"load_history", "weather", "weather_forecast", "anomalies", "workbook_forecast", "capacity", "forecast", "risk", "model_evaluation", "alerts", "maintenance"},
        "consumer_field": {"complaints", "complaint_clusters", "complaint_summary", "location_asset", "field_evidence", "draft_update", "inspection_priorities"},
    }

    def __init__(self, data_service: ControlledDataService | None = None, workbook=None):
        self.data = data_service or ControlledDataService()
        self.workbook = workbook

    def call(self, agent: str, tool: str, **kwargs):
        if tool not in self.permissions.get(agent, set()):
            raise PermissionError(f"{agent} is not allowed to use {tool}")
        emit = getattr(self, 'emit', None)
        if emit:
            emit('tool.requested', agent, 'controlled_backend', {'tool': tool, 'arguments': kwargs})
        result = self._call(agent, tool, **kwargs)
        if emit:
            emit('tool.completed', 'controlled_backend', agent, {'tool': tool, 'result': result})
        return result

    def _call(self, agent: str, tool: str, **kwargs):
        if tool not in self.permissions.get(agent, set()):
            raise PermissionError(f"{agent} is not allowed to use {tool}")
        if tool == "load_history": return self.data.load_history(kwargs.get("feeder_id", "F-12"))
        if tool == "capacity":
            return self.data.capacity(kwargs.get("feeder_id", "F-12"))
        if tool == "forecast":
            return self.data.forecast(kwargs.get("feeder_id", "F-12"), kwargs.get("horizon", "24h"))
        if tool == "model_evaluation":
            return self.data.model_evaluation(kwargs.get('asset_id', 'F-12')) if hasattr(self.data, 'model_evaluation') else {'calculation': None, 'limitations': 'Model evaluation unavailable for this data service'}
        if tool == 'risk':
            return self.data.risk(kwargs.get('asset_id', 'F-12'), kwargs.get('horizon', '24h')) if hasattr(self.data, 'risk') else {'prediction': None, 'limitations': 'Risk classification unavailable for this data service'}
        if tool == "weather": return self.data.weather() if hasattr(self.data, 'weather') else {"verified_data": {"condition": "hot and dry", "source": "synthetic weather fixture"}}
        if tool == 'weather_forecast':
            asset_id = kwargs['asset_id']
            if asset_id.startswith('workbook:'):
                return self.workbook.weather(asset_id.split(':', 1)[1]) if self.workbook else {'status': 'unavailable'}
            return network_weather(self.data, asset_id)
        if tool == 'workbook_forecast':
            if not self.workbook:
                return None
            try:
                return self.workbook.forecast(kwargs['asset_id'])
            except ValueError:
                return None
        if tool == 'anomalies':
            return network_anomalies(self.data, kwargs['asset_id'])
        if tool == "alerts": return {"verified_data": self.data.alerts()}
        if tool == "maintenance": return {"verified_data": self.data.maintenance()}
        if tool == "complaints":
            return {"verified_data": complaint_matches(kwargs.get("query", ""), self.data.complaints()), "limitations": "text similarity is a review signal, not proof of a common fault"}
        if tool == 'complaint_clusters':
            refs = set(kwargs['source_refs'])
            clusters = group_by_area(self.data.complaints(), include_similarity=False)
            return {
                'groups': [group for group in clusters['groups'] if refs.intersection(group['complaint_ids'])][:8],
                'unresolved': [row for row in clusters['unresolved'] if row['complaint_id'] in refs],
                'grouping_basis': clusters['grouping_basis'],
            }
        if tool == "complaint_summary":
            asset_id = kwargs.get('asset_id', 'F-12')
            mapping = self.data.location_asset()
            feeder_id = next((m['feeder_id'] for m in mapping if m['asset_id'] == asset_id), asset_id)
            records = self.data.complaints()
            related = [r for r in records if r.get('feeder_id') == feeder_id]
            if related:
                frame = pd.DataFrame(related)
                groups = [dict(location=location, asset_id=asset, reports=int(count)) for (location, asset), count in frame.groupby(['location', 'asset_id'], dropna=False).size().items()]
            else:
                groups = []
            return {'verified_data': {'feeder_id': feeder_id, 'report_count': len(related),
                     'unverified_count': sum(not r.get('verified') for r in related),
                     'confirmed_outage_count': sum(r.get('confirmation_state') == 'confirmed_outage' and r.get('verified') for r in related),
                     'confirmed_restoration_count': sum(r.get('confirmation_state') == 'confirmed_restoration' and r.get('verified') for r in related),
                     'groups': groups, 'source_refs': [r['complaint_id'] for r in related],
                     'excluded_other_feeder_refs': [r['complaint_id'] for r in records if r.get('feeder_id') != feeder_id],
                     'verified_at': None, 'simulated': True},
                    'calculation': {'method': 'Pandas groupby on server-controlled complaint rows; no automatic merge'},
                    'limitations': 'Reports are not confirmed outages and text similarity does not prove a shared fault'}
        if tool == "location_asset": return {"verified_data": self.data.location_asset()}
        if tool == "field_evidence": return {"verified_data": self.data.field_evidence()}
        if tool == "draft_update":
            if hasattr(self.data, 'draft_update'):
                return self.data.draft_update(kwargs.get('complaint_id', ''), kwargs.get('language', 'en'))
            return {"draft": "Draft only: staff verification is required before any public update.", "sent": False}
        if tool == "inspection_priorities": return self.data.inspection_priorities() if hasattr(self.data, 'inspection_priorities') else {"recommendation": ["Inspect T-04 after staff approval", "Verify Village B/T-03 versus Village C/T-09 before merging complaints"], "dispatch_requested": False}
        raise KeyError(tool)
