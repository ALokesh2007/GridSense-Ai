"""A1: demand forecasting and network risk."""
import re

from ..orchestration.state import AgentResult
from .agent_tools import RestrictedToolRegistry


class DemandNetworkAgent:
    name = "demand_network"

    def __init__(self, tools: RestrictedToolRegistry):
        self.tools = tools

    @staticmethod
    def reconcile(network_handoff: dict, field_handoff: dict) -> dict:
        summary = field_handoff.get('summary') or {}
        conflict = bool(field_handoff.get('field_asset_conflict'))
        return {'asset_id': network_handoff['asset_id'], 'report_count': summary.get('report_count'),
                'field_asset_conflict': conflict, 'review_required': conflict or bool(network_handoff.get('review_required')),
                'reason': 'Field observation references a different feeder; verify mapping before acting.' if conflict else 'Review forecast and field evidence together.'}

    def run(self, question: str, evidence: list[dict]) -> AgentResult:
        workbook_asset = re.search(r'\bworkbook:([FT]-\d{2})\b', question, re.I)
        if workbook_asset:
            asset_id = workbook_asset.group(1).upper()
            forecast = self.tools.call(self.name, 'workbook_forecast', asset_id=asset_id)
            weather = self.tools.call(self.name, 'weather_forecast', asset_id='workbook:' + asset_id)
            forecasts = forecast['horizons'] if forecast else []
            return AgentResult(
                self.name, evidence, [], [], forecasts, ['Review the workbook forecast and validate the asset rating.'],
                True, ['Workbook evidence is historical and synthetic.'],
                {'asset_id': 'workbook:' + asset_id, 'workbook_forecast': forecast, 'weather_forecast': weather,
                 'peak_24h_pct': forecasts[0]['peak_utilization_pct'] if forecasts else None,
                 'forecast_origin': forecast['as_of'] if forecast else None,
                 'dataset_name': forecast['dataset_name'] if forecast else None,
                 'forecast_horizons': [{
                     'horizon': row['horizon'], 'peak_load': row['predicted_peak_kw'], 'unit': 'kW',
                     'utilization_pct': row['peak_utilization_pct'], 'peak_at': row['peak_date'],
                     'risk': row['risk'], 'first_expected_overload': row['first_expected_overload'],
                     'capacity': forecast['capacity'] if forecast['utilization_comparable'] else None,
                     'source': forecast['source'],
                 } for row in forecasts],
                 'review_required': True},
            )
        selected = re.search(r'\b[FT]-\d{2}\b', question.upper())
        feeder = selected.group() if selected else 'F-12'
        load = self.tools.call(self.name, "load_history", feeder_id=feeder)
        capacity = self.tools.call(self.name, "capacity", feeder_id=feeder)
        forecasts = [self.tools.call(self.name, "forecast", feeder_id=feeder, horizon=h) for h in ("24h", "7d", "30d")]
        risks = {
            forecast['prediction']['horizon']: self.tools.call(
                self.name, 'risk', asset_id=feeder, horizon=forecast['prediction']['horizon'],
            ).get('prediction') or {}
            for forecast in forecasts if forecast.get('prediction')
        }
        evaluation = self.tools.call(self.name, 'model_evaluation', asset_id=feeder)
        alerts = self.tools.call(self.name, "alerts")
        weather = self.tools.call(self.name, 'weather_forecast', asset_id=feeder)
        anomalies = self.tools.call(self.name, 'anomalies', asset_id=feeder)
        maintenance = self.tools.call(self.name, "maintenance")
        peak = max((f["prediction"] or {}).get("load_pct", 0) for f in forecasts)
        risk = any(not f.get('prediction') for f in forecasts) or not capacity.get('verified_data') or peak >= 100 or bool((capacity.get("verified_data") or {}).get("capacity_pct", 0) <= peak)
        risk = risk or any(result.get('classification') == 'HIGH' for result in risks.values())
        first = forecasts[0].get('prediction') or {}
        risk_prediction = risks.get('24h') or None
        horizon_summary = []
        for forecast in forecasts:
            prediction = forecast.get('prediction')
            if not prediction:
                continue
            model_risk = risks[prediction['horizon']]
            horizon_summary.append({
                'horizon': prediction['horizon'], 'peak_load': prediction.get('predicted_peak_kva'),
                'unit': 'kVA', 'utilization_pct': prediction['load_pct'], 'peak_at': prediction.get('peak_at'),
                'risk': model_risk.get('classification'), 'first_expected_overload': model_risk.get('first_expected_overload'),
                'capacity': model_risk.get('available_capacity_kva'), 'factors': model_risk.get('factors', []),
                'source': prediction['source'], 'risk_sources': model_risk.get('evidence', []),
            })
        return AgentResult(
            self.name, evidence, [load, capacity, alerts, maintenance], [load["calculation"]] + ([evaluation['calculation']] if evaluation.get('calculation') else []),
            [f["prediction"] for f in forecasts if f.get("prediction")] + ([risk_prediction] if risk_prediction else []),
            [f"Verify {feeder} capacity, alerts and maintenance coverage before an operational decision."] if risk else ["Continue monitored review."],
            risk,
            ["Forecast is synthetic and uncertain; it does not authorize switching or dispatch.", "Weather and maintenance fixtures are simulated."],
            {'asset_id': feeder, 'peak_24h_pct': first.get('load_pct'), 'typical_peak_pct': first.get('typical_peak_pct'),
             'peak_at': first.get('peak_at'), 'uncertainty_pct': first.get('uncertainty_pct'),
             'forecast_origin': first.get('forecast_origin'), 'forecast_horizons': horizon_summary,
             'dataset_name': 'PS03 scripted sample',
             'forecast_source': first.get('source'), 'model_method': first.get('method'),
             'capacity_source': (capacity.get('verified_data') or {}).get('source'),
             'connected_consumers': (capacity.get('verified_data') or {}).get('connected_consumers'),
             'model_evaluation_source': (evaluation.get('calculation') or {}).get('source'),
             'model_metrics': evaluation.get('calculation'),
             'risk': risk_prediction, 'weather_forecast': weather, 'anomalies': anomalies, 'alerts': alerts.get('verified_data') or [],
             'maintenance': maintenance.get('verified_data') or [],
             'review_required': risk},
        )
