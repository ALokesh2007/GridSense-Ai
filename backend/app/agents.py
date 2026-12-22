from __future__ import annotations

from dataclasses import asdict, dataclass
import re

from .provider import OptionalProvider
from .caseflow import REQUIRED_POLICIES, build_case_brief
from .retrieval import DocumentStore
from .safety import mask_pii, safety_review
from .tools import RestrictedToolRegistry


@dataclass
class AgentResult:
    agent: str
    evidence: list[dict]
    verified_data: list[dict]
    calculations: list[dict]
    predictions: list[dict]
    recommendations: list[str]
    review_required: bool = False
    limitations: list[str] | None = None
    handoff: dict | None = None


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
        selected = re.search(r'\b[FT]-\d{2}\b', question.upper())
        feeder = selected.group() if selected else 'F-12'
        load = self.tools.call(self.name, "load_history", feeder_id=feeder)
        capacity = self.tools.call(self.name, "capacity", feeder_id=feeder)
        forecasts = [self.tools.call(self.name, "forecast", feeder_id=feeder, horizon=h) for h in ("24h", "7d", "30d")]
        risk_model = self.tools.call(self.name, 'risk', asset_id=feeder)
        evaluation = self.tools.call(self.name, 'model_evaluation', asset_id=feeder)
        alerts = self.tools.call(self.name, "alerts")
        weather = self.tools.call(self.name, "weather")
        maintenance = self.tools.call(self.name, "maintenance")
        peak = max((f["prediction"] or {}).get("load_pct", 0) for f in forecasts)
        risk = any(not f.get('prediction') for f in forecasts) or not capacity.get('verified_data') or peak >= 100 or bool((capacity.get("verified_data") or {}).get("capacity_pct", 0) <= peak)
        risk = risk or (risk_model.get('prediction') or {}).get('classification') == 'HIGH'
        first = forecasts[0].get('prediction') or {}
        risk_prediction = risk_model.get('prediction')
        return AgentResult(
            self.name, evidence, [load, capacity, alerts, weather, maintenance], [load["calculation"]] + ([evaluation['calculation']] if evaluation.get('calculation') else []),
            [f["prediction"] for f in forecasts if f.get("prediction")] + ([risk_prediction] if risk_prediction else []),
            [f"Verify {feeder} capacity, alerts and maintenance coverage before an operational decision."] if risk else ["Continue monitored review."],
            risk,
            ["Forecast is synthetic and uncertain; it does not authorize switching or dispatch.", "Weather and maintenance fixtures are simulated."],
            {'asset_id': feeder, 'peak_24h_pct': first.get('load_pct'), 'typical_peak_pct': first.get('typical_peak_pct'),
             'peak_at': first.get('peak_at'), 'uncertainty_pct': first.get('uncertainty_pct'),
             'forecast_source': first.get('source'), 'model_method': first.get('method'),
             'capacity_source': (capacity.get('verified_data') or {}).get('source'),
             'connected_consumers': (capacity.get('verified_data') or {}).get('connected_consumers'),
             'model_evaluation_source': (evaluation.get('calculation') or {}).get('source'),
             'model_metrics': evaluation.get('calculation'),
             'risk': risk_prediction, 'alerts': alerts.get('verified_data') or [],
             'maintenance': maintenance.get('verified_data') or [],
             'review_required': risk},
        )


class ConsumerFieldAgent:
    name = "consumer_field"

    def __init__(self, tools: RestrictedToolRegistry):
        self.tools = tools

    def run(self, question: str, evidence: list[dict], network_handoff: dict | None = None) -> AgentResult:
        complaints = self.tools.call(self.name, "complaints", query=question)
        mapping = self.tools.call(self.name, "location_asset")
        field = self.tools.call(self.name, "field_evidence")
        priorities = self.tools.call(self.name, "inspection_priorities")
        summary = self.tools.call(self.name, 'complaint_summary', asset_id=network_handoff['asset_id']) if network_handoff else None
        mapped = {m['asset_id']: m['feeder_id'] for m in mapping['verified_data']}
        field_data = field.get('verified_data') or {}
        field_conflict = bool(field_data.get('related_asset_id') and mapped.get(field_data.get('related_asset_id'))
                              and mapped.get(field_data.get('asset_id'))
                              and mapped[field_data['related_asset_id']] != mapped[field_data['asset_id']])
        feeder_id = summary['verified_data']['feeder_id'] if summary else None
        feeder_assets = [m for m in mapping['verified_data'] if m['feeder_id'] == feeder_id] if feeder_id else []
        planned = [m for m in (network_handoff or {}).get('maintenance', []) if m.get('status') == 'planned' and mapped.get(m.get('asset_id')) == feeder_id]
        feeder_alerts = [a for a in (network_handoff or {}).get('alerts', []) if mapped.get(a.get('asset_id')) == feeder_id]
        covered = {loc for m in planned for loc in (m.get('actual_coverage') or [m.get('village')]) if loc}
        outside_coverage = sorted({g['location'] for g in summary['verified_data']['groups'] if g['location'] not in covered}) if planned and summary else []
        first_ref = summary['verified_data']['source_refs'][0] if summary and summary['verified_data']['source_refs'] else None
        drafts = {language: self.tools.call(self.name, 'draft_update', complaint_id=first_ref, language=language) for language in ('en', 'te')} if first_ref else {}
        observations = [complaints, mapping, field, priorities] + ([summary] if summary else [])
        top_priority = next((p for p in priorities.get('priorities', []) if mapped.get(p.get('asset_id')) == feeder_id), None) if isinstance(priorities, dict) else None
        return AgentResult(
            self.name, evidence, observations, [summary['calculation']] if summary else [], [],
            ["Keep reports separate by mapped village, transformer and feeder; similarity is review-only.",
             f"Prioritise staff inspection review of {top_priority['asset_id']}." if top_priority else "Request authorised field inspection priorities.",
             "Consumer updates remain drafts; no crew was dispatched or message sent."],
            True,
            [complaints["limitations"], "Field evidence is unverified."],
            {'network_source': network_handoff.get('forecast_source') if network_handoff else None,
             'summary': summary['verified_data'] if summary else None,
             'field_evidence_id': field.get('verified_data', {}).get('evidence_id'),
             'field_evidence': field_data,
             'field_asset_conflict': field_conflict,
             'feeder_assets': feeder_assets, 'alerts': feeder_alerts, 'planned_maintenance': planned,
             'outside_maintenance_coverage': outside_coverage,
             'inspection_priority': top_priority, 'draft_updates': drafts,
             'review_required': True},
        )


class CoordinatorAgent:
    """Routes only to the two restricted specialists and combines evidence conservatively."""

    known_roles = {"operator", "planner", "field_coordinator", "staff", "admin"}

    def __init__(self, store: DocumentStore, tools: RestrictedToolRegistry, provider: OptionalProvider | None = None):
        self.store, self.tools = store, tools
        self.demand, self.consumer = DemandNetworkAgent(tools), ConsumerFieldAgent(tools)
        self.provider = provider or OptionalProvider()

    def run(self, question: str, role: str = "planner", emit=None) -> dict:
        emit = emit or (lambda *args, **kwargs: None)
        masked = mask_pii(question)
        unsafe, safety_reasons = safety_review(question)
        if role not in self.known_roles:
            raise PermissionError('Role cannot use the staff assistant')
        q = masked.lower()
        wants_demand = role in {'admin','planner','operator'} and any(w in q for w in ("load", "capacity", "forecast", "feeder", "transformer", "demand", "overload", "f-12", "affected", "hospital", "critical"))
        wants_field = role in {'admin','planner','staff','field_coordinator'} and any(w in q for w in ("complaint", "voltage", "location", "village", "field", "market", "outage", "interruption", "repair", "duplicate", "telugu", "కరెంట్", "karent"))
        emit('rag.requested', 'coordinator', 'central_rag', {'query': masked})
        retrieval = self.store.case_policies(masked, REQUIRED_POLICIES, role=role) if wants_demand and wants_field else self.store.search(masked, role=role)
        emit('rag.retrieved', 'central_rag', 'coordinator', {'citations': retrieval['results'], 'review_required': retrieval['review_required']})
        agents: list[AgentResult] = []
        handoff_trace = []
        if wants_demand:
            emit('agent.requested', 'coordinator', 'demand_network', {'source_ids': [h['source_id'] for h in retrieval['results']]})
            demand_result = self.demand.run(masked, retrieval["results"])
            emit('agent.completed', 'demand_network', 'coordinator', demand_result.handoff)
            agents.append(demand_result)
            handoff_trace.append({'from': 'coordinator', 'to': 'demand_network', 'rag_source_ids': [h['source_id'] for h in retrieval['results']]})
        if wants_field:
            network_handoff = next((a.handoff for a in agents if a.agent == 'demand_network'), None)
            emit('agent.requested', 'demand_network' if network_handoff else 'coordinator', 'consumer_field', {'network_handoff': network_handoff})
            consumer_result = self.consumer.run(masked, retrieval["results"], network_handoff)
            emit('agent.completed', 'consumer_field', 'demand_network' if network_handoff else 'coordinator', consumer_result.handoff)
            agents.append(consumer_result)
            handoff_trace.append({'from': 'demand_network' if network_handoff else 'coordinator', 'to': 'consumer_field',
                                  'asset_id': network_handoff['asset_id'] if network_handoff else None,
                                  'forecast_source': network_handoff.get('forecast_source') if network_handoff else None,
                                  'rag_source_ids': [h['source_id'] for h in retrieval['results']]})
        review = unsafe or not retrieval['results'] or retrieval["review_required"] or any(a.review_required for a in agents)
        conflicts: list[str] = []
        if retrieval["conflict"]:
            conflicts.append("retrieved rules have conflicting versions")
        if retrieval.get("prompt_injection_sources"):
            conflicts.append("retrieved text contains instruction-like content and remains untrusted")
            safety_reasons.append("untrusted-retrieved-text")
        cross_agent_findings = []
        network = next((a.handoff for a in agents if a.agent == 'demand_network'), None)
        field_result = next((a.handoff for a in agents if a.agent == 'consumer_field'), None)
        if field_result and field_result.get('field_asset_conflict'):
            conflicts.append('field note and mapped asset disagree across feeders')
        evidence_ledger = [dict(source_id=h['source_id'], kind='rag', citation=h['citation'], version=h['version'],
                                effective_date=h['effective_date'], page_or_row=h['page_or_row'], trusted=h['trusted']) for h in retrieval['results']]
        if network:
            if network.get('forecast_source'):
                evidence_ledger.append({'source_id': network['forecast_source'], 'kind': 'prediction', 'asset_id': network['asset_id'], 'simulated': True})
            if network.get('capacity_source'):
                evidence_ledger.append({'source_id': network['capacity_source'], 'kind': 'asset_capacity', 'asset_id': network['asset_id'], 'simulated': True})
            if network.get('model_evaluation_source'):
                evidence_ledger.append({'source_id': network['model_evaluation_source'], 'kind': 'model_evaluation', 'asset_id': network['asset_id'], 'simulated': True})
        if network and field_result and field_result.get('summary'):
            reconciliation = self.demand.reconcile(network, field_result)
            emit('agent.reconciled', 'demand_network', 'coordinator', reconciliation)
            handoff_trace.append({'from': 'consumer_field', 'to': 'demand_network',
                                  'report_count': reconciliation['report_count'], 'field_asset_conflict': reconciliation['field_asset_conflict']})
            if reconciliation['field_asset_conflict']:
                cross_agent_findings.append(reconciliation['reason'])
            summary = field_result['summary']
            peak_phrase = f"{network['peak_24h_pct']}% of capacity" if network['peak_24h_pct'] is not None else 'unavailable due to missing forecast data'
            cross_agent_findings.append(f"{summary['report_count']} reports ({summary['unverified_count']} unverified) map to {summary['feeder_id']} across {len(summary['groups'])} location/asset groups; forecast peak is {peak_phrase}.")
            if summary['excluded_other_feeder_refs']:
                cross_agent_findings.append('Separate other-feeder reports: '+', '.join(summary['excluded_other_feeder_refs'])+'. No automatic merge.')
            evidence_ledger.append({'source_id': ', '.join(summary['source_refs']), 'kind': 'complaint_set', 'feeder_id': summary['feeder_id'], 'verified_at': None, 'simulated': True})
            field_id = field_result.get('field_evidence_id')
            if field_id:
                evidence_ledger.append({'source_id': field_id, 'kind': 'field_observation', 'verified_at': None, 'simulated': True})
        if cross_agent_findings:
            handoff_trace.append({'from': 'demand_network', 'to': 'coordinator', 'summary_source_ids': field_result['summary']['source_refs'], 'review_required': reconciliation['review_required']})
        case_brief = build_case_brief(network, field_result, retrieval) if network and field_result and field_result.get('summary') else None
        if case_brief:
            review = review or case_brief['staff_review_required']
            n = case_brief['network']; c = case_brief['complaints']; f = case_brief['field']; m = case_brief['maintenance']
            group_text = ', '.join(f"{g['location']}/{g['asset_id']}: {g['reports']}" for g in c['groups']) or 'none'
            answer = (f"{case_brief['asset_id']} synthetic case: typical peak {n['typical_peak_pct']}%; next 24h predicted peak {n['predicted_24h_peak_pct']}% "
                      f"at {n['peak_at']} (±{n['uncertainty_points']} capacity points), {n['risk']} risk [{n['forecast_source']}]. "
                      f"{c['report_count']} reports ({c['unverified_count']} unverified) grouped by mapped village/transformer: {group_text}. "
                      f"Other-feeder reports stay separate: {', '.join(c['separate_other_feeder_refs']) or 'none'}. "
                      f"Planned maintenance sources {', '.join(x['source'] for x in m['planned']) or 'none'} leave these reporting areas outside coverage: {', '.join(m['coverage_gaps']) or 'none identified'}. "
                      f"Field note {f['evidence_id']} inspected {f['inspected_asset_id']}, while {f['suggested_asset_id']} needs checking; status {f['verification']}. "
                      f"Staff review required: {'; '.join(case_brief['review_reasons'])}. "
                      f"Draft next step: {case_brief['recommended_actions'][0]['draft']} "
                      f"Confirmed outage records: {c['confirmed_outage_count']}; confirmed restoration records: {c['confirmed_restoration_count']}. No public update was sent.")
        else:
            answer = "Local evidence mode: " + ("high-risk or uncertain result; staff review is required." if review else "evidence found; verify before action.")
        if unsafe:
            answer += " No equipment operation, dispatch, public message, or restoration claim was performed."
        for agent in ([] if case_brief else agents):
            for prediction in agent.predictions:
                if 'horizon' in prediction:
                    answer += f" {prediction['horizon']} predicted peak: {prediction['load_pct']}% capacity, uncertainty ±{prediction['uncertainty_pct']} points [{prediction.get('source', 'synthetic-forecast')}]."
            for item in agent.verified_data:
                data = item.get('verified_data')
                if isinstance(data, list) and data and 'complaint_id' in data[0]:
                    answer += ' Matching complaint references: '+', '.join(r['complaint_id'] for r in data)+'. Similarity is review-only.'
        if conflicts:
            answer += ' Conflicts: '+ '; '.join(conflicts)+'.'
        if cross_agent_findings:
            answer += ' Cross-agent findings: '+' '.join(cross_agent_findings)
        provider_error = None
        provider_used = False
        if self.provider.enabled and not unsafe:
            grounded = "Answer only from these citations and preserve the review requirement: " + "; ".join(h["citation"] for h in retrieval["results"])
            try:
                # Provider output is advisory and cannot replace verified claims or review decisions.
                suggestion = self.provider.generate(masked + "\n" + grounded + '\nReturn only one cited source_id to highlight, with no other text.')
                allowed = {h['source_id'] for h in retrieval['results']}
                if suggestion.strip() in allowed:
                    answer += ' Suggested source to review: '+suggestion.strip()+'.'
                    provider_used = True
            except RuntimeError as exc:
                provider_error = str(exc)
        emit('coordinator.decided', 'coordinator', 'staff_review', {'review_required': review, 'conflicts': conflicts, 'review_reasons': (case_brief or {}).get('review_reasons', [])})
        return {
            "answer": mask_pii(answer), "route": [a.agent for a in agents] or ["retrieval_only"],
            "evidence": retrieval["results"], "agent_results": [asdict(a) for a in agents],
            "conflicts": conflicts, "staff_review_required": review, "safety_reasons": safety_reasons,
            "mode": "optional-provider" if provider_used else "local-deterministic", "provider_error": provider_error,
            "tool_permissions": {a.agent: sorted(self.tools.permissions[a.agent]) for a in agents},
            "handoff_trace": handoff_trace, "cross_agent_findings": cross_agent_findings, "evidence_ledger": evidence_ledger,
            "case_brief": case_brief,
            "limitations": ["Synthetic demo data; not live utility telemetry.", "Text similarity never proves a shared fault.", "Actions, dispatch and public communications remain drafts."],
        }
