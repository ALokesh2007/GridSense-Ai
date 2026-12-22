"""The central entry point for classification, retrieval, and specialist work."""
from dataclasses import asdict
from time import monotonic

from ..agents.agent_tools import RestrictedToolRegistry
from ..agents.consumer_field import ConsumerFieldAgent
from ..agents.demand_risk import DemandNetworkAgent
from ..caseflow import REQUIRED_POLICIES, build_case_brief
from ..matching import warm_complaint_vectors
from ..orchestration.workflow import build_graph
from ..provider import OptionalProvider, explanation_facts
from ..safety import mask_pii, safety_review
from .classifier import classify
from .embeddings import _embedding_model
from .retriever import DocumentStore

class RAGEngine:
    """Routes only to the two restricted specialists and combines evidence conservatively."""

    known_roles = {"operator", "planner", "field_coordinator", "staff", "admin"}

    def __init__(self, store: DocumentStore, tools: RestrictedToolRegistry, provider: OptionalProvider | None = None):
        self.store, self.tools = store, tools
        self.demand, self.consumer = DemandNetworkAgent(tools), ConsumerFieldAgent(tools)
        self.provider = provider or OptionalProvider()
        self.graph = build_graph(self._retrieve, lambda state: self._dispatch(state, self.demand),
                                 lambda state: self._dispatch(state, self.consumer))

    def retrieve(self, question, role, *, required_policies=(), top_k=5):
        if required_policies:
            return self.store.case_policies(question, required_policies, role=role)
        return self.store.search(question, top_k=top_k, role=role)

    def warm_demo(self) -> dict:
        """Prepare the broad complaint and the F-12 evidence used by the TSX demo."""
        started = monotonic()
        model = _embedding_model()
        if model is None:
            return {'status': 'skipped', 'reason': 'No local embedding model is configured.'}
        broad = self.retrieve('Why are consumers in these two villages reporting low voltage?', 'planner')
        self.retrieve('F-12 forecast, low voltage complaints, field note and maintenance', 'planner')
        complaints = warm_complaint_vectors(model, self.tools.data.complaints())
        return {
            'status': 'ready',
            'embedding': broad['embedding'],
            'qdrant_points': len(self.store.vectors.indexed),
            'complaint_records': complaints,
            'seconds': round(monotonic() - started, 2),
        }

    def _retrieve(self, state):
        question, role, emit = state['question'], state['role'], state['emit']
        classification, route = classify(question, role)
        emit('rag.requested', 'dashboard', 'central_rag', {'query': question, 'classification': classification})
        retrieval = self.retrieve(question, role, required_policies=REQUIRED_POLICIES if len(route) == 2 else ())
        emit('rag.retrieved', 'central_rag', 'workflow', {
            'citations': retrieval['results'], 'review_required': retrieval['review_required'],
            'classification': classification, 'route': route,
        })
        return {'classification': classification, 'route': route, 'retrieval': retrieval}

    def _dispatch(self, state, specialist):
        evidence = state['retrieval']['results']
        emit = state['emit']
        source_ids = [hit['source_id'] for hit in evidence]
        emit('agent.requested', 'central_rag', specialist.name, {'source_ids': source_ids})
        if specialist is self.consumer:
            network = next((result.handoff for result in state['agents'] if result.agent == self.demand.name), None)
            result = specialist.run(state['question'], evidence, network)
        else:
            result = specialist.run(state['question'], evidence)
        emit('agent.completed', specialist.name, 'central_rag', result.handoff or {})
        return {
            'agents': [*state['agents'], result],
            'trace': [*state['trace'], {'from': 'central_rag', 'to': specialist.name, 'rag_source_ids': source_ids}],
        }

    def run(self, question: str, role: str = "planner", emit=None) -> dict:
        if role not in self.known_roles:
            raise PermissionError('Role cannot use the staff assistant')
        emit = emit or (lambda *args, **kwargs: None)
        masked = mask_pii(question)
        unsafe, safety_reasons = safety_review(question)
        state = self.graph.invoke({'question': masked, 'role': role, 'emit': emit, 'agents': [], 'trace': []})
        retrieval, agents, handoff_trace = state['retrieval'], state['agents'], state['trace']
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
            weather = network.get('weather_forecast') or {}
            if weather.get('status') == 'available':
                evidence_ledger.append({'source_id': weather['source'], 'kind': 'weather_prediction',
                                        'asset_id': network['asset_id'], 'simulated': True})
            if network.get('forecast_source'):
                evidence_ledger.append({'source_id': network['forecast_source'], 'kind': 'prediction', 'asset_id': network['asset_id'], 'simulated': True})
            if network.get('capacity_source'):
                evidence_ledger.append({'source_id': network['capacity_source'], 'kind': 'asset_capacity', 'asset_id': network['asset_id'], 'simulated': True})
            if network.get('model_evaluation_source'):
                evidence_ledger.append({'source_id': network['model_evaluation_source'], 'kind': 'model_evaluation', 'asset_id': network['asset_id'], 'simulated': True})
        if network and field_result and field_result.get('summary'):
            reconciliation = self.demand.reconcile(network, field_result)
            emit('agent.reconciled', 'workflow', 'central_rag', reconciliation)
            handoff_trace.append({'from': 'consumer_field', 'to': 'central_rag',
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
            handoff_trace.append({'from': 'demand_network', 'to': 'central_rag', 'summary_source_ids': field_result['summary']['source_refs'], 'review_required': reconciliation['review_required']})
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
                if 'load_pct' in prediction:
                    answer += f" {prediction['horizon']} predicted peak: {prediction['load_pct']}% capacity, uncertainty ±{prediction['uncertainty_pct']} points [{prediction.get('source', 'synthetic-forecast')}]."
                elif 'predicted_peak_kw' in prediction:
                    answer += f" {prediction['horizon']} workbook peak: {prediction['predicted_peak_kw']} kW ({prediction['risk']})."
            for item in agent.verified_data:
                data = item.get('verified_data')
                if isinstance(data, list) and data and 'complaint_id' in data[0]:
                    answer += ' Matching complaint references: '+', '.join(r['complaint_id'] for r in data)+'. Similarity is review-only.'
        if conflicts:
            answer += ' Conflicts: '+ '; '.join(conflicts)+'.'
        if cross_agent_findings:
            answer += ' Cross-agent findings: '+' '.join(cross_agent_findings)
        if not case_brief and field_result:
            groups = (field_result.get('complaint_clusters') or {}).get('groups', [])
            if groups:
                labels = [f"{group['area']} / {group['asset_id']}: {group['report_count']} reports" for group in groups]
                answer += ' Mapped complaint groups for review: ' + ', '.join(labels) + '.'
            summary = field_result.get('summary')
            if summary:
                answer += f" Authorised records for {summary['feeder_id']}: {summary['confirmed_outage_count']} outage confirmations and {summary['confirmed_restoration_count']} restoration confirmations."
        weather = (network or {}).get('weather_forecast') or {}
        if weather.get('status') == 'available':
            first = weather['horizons'][0]
            answer += f" Historical weather projection from {weather['as_of']}: next-day maximum {first['max_temperature_c']}°C"
            if first['total_rainfall_mm'] is not None:
                answer += f", rainfall {first['total_rainfall_mm']} mm"
            answer += '.'
        elif network and any(word in masked.casefold() for word in ('weather', 'temperature', 'rain')):
            answer += ' Weather history is unavailable for the selected asset.'
        provider_error = None
        explanation = None
        if self.provider.enabled and not unsafe and not retrieval.get('prompt_injection_sources'):
            try:
                explanation = self.provider.explain(explanation_facts(network, field_result, review, question))
            except RuntimeError as exc:
                provider_error = str(exc)
        emit('rag.validated', 'central_rag', 'staff_review', {'review_required': review, 'conflicts': conflicts, 'review_reasons': (case_brief or {}).get('review_reasons', [])})
        return {
            "answer": mask_pii(answer), "route": [a.agent for a in agents] or ["retrieval_only"],
            "classification": state["classification"], "retrieval_method": retrieval["retrieval_method"],
            "embedding": retrieval.get("embedding"),
            "evidence": retrieval["results"], "agent_results": [asdict(a) for a in agents],
            "conflicts": conflicts, "staff_review_required": review, "safety_reasons": safety_reasons,
            "mode": "optional-provider" if explanation else "local-deterministic",
            "provider_explanation": asdict(explanation) if explanation else None,
            "gemini_explanation": explanation.text if explanation and explanation.provider == 'gemini' else None,
            "provider_error": provider_error,
            "tool_permissions": {a.agent: sorted(self.tools.permissions[a.agent]) for a in agents},
            "handoff_trace": handoff_trace, "cross_agent_findings": cross_agent_findings, "evidence_ledger": evidence_ledger,
            "case_brief": case_brief,
            "weather_forecast": weather or None,
            "limitations": ["Synthetic demo data; not live utility telemetry.", "Text similarity never proves a shared fault.", "Actions, dispatch and public communications remain drafts."],
        }
