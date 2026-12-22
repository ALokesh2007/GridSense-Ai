"""A2: consumer and field evidence."""
import re

from ..orchestration.state import AgentResult
from .agent_tools import RestrictedToolRegistry


class ConsumerFieldAgent:
    name = "consumer_field"

    def __init__(self, tools: RestrictedToolRegistry):
        self.tools = tools

    def run(self, question: str, evidence: list[dict], network_handoff: dict | None = None) -> AgentResult:
        workbook_asset = re.search(r'\bworkbook:([FT]-\d{2})\b', question, re.I)
        if workbook_asset:
            scope = 'workbook:' + workbook_asset.group(1).upper()
            historical = [hit for hit in evidence if hit['kind'] in {
                'workbook-complaints', 'workbook-faults', 'workbook-maintenance', 'workbook-mapping',
            }]
            return AgentResult(
                self.name, evidence, [], [], [],
                ['Review the cited historical complaints and request current field confirmation.'],
                True, ['The workbook contains historical reports. Current supply requires confirmation.'],
                {'asset_id': scope, 'historical_evidence': historical, 'review_required': True},
            )
        complaints = self.tools.call(self.name, "complaints", query=question)
        mapping = self.tools.call(self.name, "location_asset")
        field = self.tools.call(self.name, "field_evidence")
        priorities = self.tools.call(self.name, "inspection_priorities")
        selected = re.search(r'\b[FT]-\d{2}\b', question.upper())
        scope = network_handoff['asset_id'] if network_handoff else (selected.group() if selected else None)
        summary = self.tools.call(self.name, 'complaint_summary', asset_id=scope) if scope else None
        matches = complaints.get('verified_data') or []
        clusters = self.tools.call(self.name, 'complaint_clusters', source_refs=[row['complaint_id'] for row in matches]) if matches else None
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
             'complaint_clusters': clusters,
             'field_evidence_id': field.get('verified_data', {}).get('evidence_id'),
             'field_evidence': field_data,
             'field_asset_conflict': field_conflict,
             'feeder_assets': feeder_assets, 'alerts': feeder_alerts, 'planned_maintenance': planned,
             'outside_maintenance_coverage': outside_coverage,
             'inspection_priority': top_priority, 'draft_updates': drafts,
             'review_required': True},
        )
