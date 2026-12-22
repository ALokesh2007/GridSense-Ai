"""Evidence-bound F-12 style case synthesis. No operational side effects."""
from __future__ import annotations


REQUIRED_POLICIES = ('mapping', 'operating-limit', 'escalation', 'outage-procedure', 'communication')


def build_case_brief(network: dict, field: dict, policies: dict) -> dict:
    summary = field['summary']
    asset = network['asset_id']
    groups = summary['groups']
    field_note = field.get('field_evidence') or {}
    alerts = field.get('alerts') or []
    maintenance = field.get('planned_maintenance') or []
    outside = field.get('outside_maintenance_coverage') or []
    policy_refs = {kind: [h['source_id'] for h in policies['results'] if h['kind'] == kind and h['trusted']]
                   for kind in REQUIRED_POLICIES}
    policy_issues = []
    if policies.get('missing_policy_kinds'):
        policy_issues.append('missing required rules: ' + ', '.join(policies['missing_policy_kinds']))
    if policies['conflict']:
        policy_issues.append('conflicting rule versions')
    if policies['stale_sources']:
        policy_issues.append('outdated or undated rules: ' + ', '.join(h['source_id'] for h in policies['stale_sources']))
    if policies.get('prompt_injection_sources'):
        policy_issues.append('instruction-like retrieved text remains untrusted')
    reasons = list(policy_issues)
    if network.get('peak_24h_pct') is None:
        reasons.append('forecast unavailable')
    elif network['peak_24h_pct'] >= 100:
        reasons.append('predicted peak exceeds rated capacity')
    if field.get('field_asset_conflict'):
        reasons.append('field note inspected a transformer on another feeder')
    if field_note.get('status') != 'authorized_confirmed':
        reasons.append('field note is unverified')
    if field_note.get('observations'):
        reasons.append('new field observations require staff reconciliation with the existing field note')
    if outside:
        reasons.append('planned maintenance does not cover every reporting location')
    if not summary['report_count']:
        reasons.append('no mapped complaint reports available')

    chosen = field.get('inspection_priority') or {}
    priority_asset = chosen.get('asset_id') or (alerts[0]['asset_id'] if alerts else asset)
    report_refs = summary['source_refs']
    field_ref = field_note.get('evidence_id')
    actions = [
        {'order': 1, 'draft': f'Ask an authorised engineer to verify {priority_asset} load, capacity and repeated alerts.',
         'evidence_refs': [x for x in [network.get('forecast_source'), network.get('capacity_source')] if x] + [a['source'] for a in alerts if a.get('asset_id') == priority_asset],
         'requires_staff_approval': True},
        {'order': 2, 'draft': 'Request fresh field voltage and asset measurements for each reporting village; resolve the mismatched transformer note.',
         'evidence_refs': ([field_ref] if field_ref else []) + report_refs[:3], 'requires_staff_approval': True},
        {'order': 3, 'draft': 'Confirm the actual maintenance coverage and service state before approving a consumer update.',
         'evidence_refs': [m['source'] for m in maintenance] + policy_refs['communication'] + policy_refs['outage-procedure'],
         'requires_staff_approval': True},
    ]
    return {
        'asset_id': asset,
        'network': {'connected_consumers': network.get('connected_consumers'),
                    'typical_peak_pct': network.get('typical_peak_pct'),
                    'predicted_24h_peak_pct': network.get('peak_24h_pct'),
                    'peak_at': network.get('peak_at'), 'uncertainty_points': network.get('uncertainty_pct'),
                    'risk': (network.get('risk') or {}).get('classification', 'UNKNOWN'),
                    'first_expected_overload': (network.get('risk') or {}).get('first_expected_overload'),
                    'forecast_source': network.get('forecast_source'),
                    'model_evaluation': network.get('model_metrics')},
        'complaints': {'report_count': summary['report_count'], 'unverified_count': summary.get('unverified_count', summary['report_count']),
                       'confirmed_outage_count': summary.get('confirmed_outage_count', 0),
                       'confirmed_restoration_count': summary.get('confirmed_restoration_count', 0), 'groups': groups,
                       'source_refs': report_refs, 'separate_other_feeder_refs': summary['excluded_other_feeder_refs'],
                       'confirmed_outage': bool(summary.get('confirmed_outage_count'))},
        'field': {'evidence_id': field_ref, 'inspected_asset_id': field_note.get('asset_id'),
                  'suggested_asset_id': field_note.get('related_asset_id'),
                  'observed_at': field_note.get('observed_at'), 'verification': field_note.get('status', 'missing'),
                  'delayed': bool(field_note.get('delayed')), 'asset_conflict': bool(field.get('field_asset_conflict')),
                  'observations': field_note.get('observations', []), 'observation_count': len(field_note.get('observations', []))},
        'maintenance': {'planned': maintenance, 'coverage_gaps': outside,
                        'completed': False if maintenance else None},
        'inspection_priority': chosen,
        'communication_drafts': field.get('draft_updates') or {},
        'policy': {'required_kinds': list(REQUIRED_POLICIES), 'source_refs_by_kind': policy_refs,
                   'issues': policy_issues},
        'review_reasons': reasons, 'recommended_actions': actions,
        'staff_review_required': bool(reasons), 'equipment_operated': False,
        'crew_dispatched': False, 'public_message_sent': False, 'restoration_confirmed': False,
        'limitations': ['Synthetic records, forecast and crew data; no live utility state.',
                        'Complaint similarity is a review signal, not a fault confirmation.',
                        'No calibrated probability of overload or independently verified restoration.'],
    }
