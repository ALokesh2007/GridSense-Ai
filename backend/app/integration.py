"""Shared read adapters: dashboards and assistants use the same recorded evidence."""
from functools import lru_cache
from backend.ml_data.ai_adapter import MLDataAdapter
from .safety import contains_prompt_injection


class IntegratedData(MLDataAdapter):
    def __init__(self, analytics, operations, workspace=None):
        super().__init__(analytics)
        self.operations = operations
        self.workspace = workspace

    def complaints(self):
        canonical = [dict(complaint_id=r['id'], text='[untrusted instruction withheld]' if contains_prompt_injection(r['description']) else r['description'], location=r['village'],
                     asset_id=r['asset'], feeder_id=r['feeder'], verified=r.get('verification') == 'authorized_confirmed',
                     confirmation_state=r.get('confirmation_state'), verified_at=r.get('verified_at'),
                     created_at=r['created_at'], duplicate_of=r.get('duplicate_of'), issue=r.get('type'), district=r.get('area'),
                     mapping_status=r.get('mapping_status', 'fixture_mapping'),
                     source=r['id']) for r in self.operations.list_complaints()]
        return canonical + (self.workspace.agent_complaints() if self.workspace else [])

    def location_asset(self):
        return super().location_asset() + (self.workspace.agent_mapping() if self.workspace else [])

    def field_evidence(self):
        result = super().field_evidence()
        result['observations'] = [dict(task_id=t['id'], asset_id=t['asset'], **h) for t in self.operations.list_tasks() for h in t.get('history', [])]
        result['observation_count'] = len(result['observations'])
        return result

    def weather(self):
        h = self.analytics.observed_history('F-12', 1)
        return {'verified_data': h['observations'], 'unit': 'degrees Celsius', 'simulated': True}

    def inspection_priorities(self):
        return self.analytics.maintenance_priority()

    def draft_update(self, complaint_id: str, language: str):
        from .communication import draft_update
        record = self.operations.get_complaint(complaint_id)
        if not record:
            return None
        return draft_update(record, language)


def seed_operational_reports(operations, analytics):
    # Only replace the untouched three-record starter fixture, never user-created work.
    with operations._lock:
        if set(operations.complaints) != {'C-101', 'C-102', 'C-103'}:
            return
        rows = {}
        for e in analytics.events:
            if e['kind'] != 'complaint':
                continue
            row = operations._complaint(e['event_id'], 'USR-consumer' if e['event_id']=='C-101' else 'USR-other',
                'Low voltage', e['village'], 'Market road', 'Market', e['asset_id'], e['feeder_id'],
                e['text'], e['event_id'][-4:], 'High', e['observed_at'])
            row['duplicate_of'] = e.get('duplicate_of')
            row['source'] = e['event_id']
            row['field_evidence'] = 'FE-12 references T-09/F-08 instead of T-04/F-12; unverified. Planned M-12 maintenance covers Village A only.'
            rows[row['id']] = row
        operations.complaints = rows
        operations._next_complaint = max(int(k.split('-')[1]) for k in rows)+1
        operations._persist_locked()


def inspection_plan(operations, analytics):
    """Rank draft jobs and suggest only available, skill-matched fixture crews."""
    crews = [e for e in analytics.events if e['kind'] == 'crew']
    ranked = []
    suggested = set()
    for task in operations.priority_tasks():
        village = task['location'].split(' · ', 1)[0]
        skill = task.get('skills', '').lower()
        options = [c for c in crews if c['status'] == 'available' and c['skill'] == skill and c['crew_id'] not in suggested]
        options.sort(key=lambda c: (c['base_village'] != village, c['crew_id']))
        chosen = options[0] if options else None
        if chosen:
            suggested.add(chosen['crew_id'])
        ranked.append({'task_id': task['id'], 'asset_id': task['asset'], 'location': task['location'],
                       'urgency': task['urgency'], 'critical_service': task.get('critical_service', False),
                       'interruption_duration_minutes': task.get('interruption_duration_minutes') if task.get('duration_verified') else None,
                       'required_skill': task.get('skills'), 'suggested_crew_id': chosen['crew_id'] if chosen else None,
                       'crew_availability': chosen['status'] if chosen else 'no matching available crew',
                       'crew_base_village': chosen['base_village'] if chosen else None,
                       'evidence_refs': [task.get('source') or task['id']] + ([chosen['event_id']] if chosen else []),
                       'review_required': True})
    return {'items': ranked, 'simulated': True, 'draft_only': True, 'crew_assigned': False,
            'dispatch_requested': False, 'ranking_basis': ['critical service', 'urgency', 'verified duration', 'priority score'],
            'limitations': ['Crew skills and availability are synthetic snapshots; staff must verify before assignment.']}


@lru_cache(maxsize=4)
def network_cards(analytics):
    rows = []
    for a in analytics.assets.values():
        forecasts = [analytics.forecast(a['asset_id'], h) for h in ('24h','7d','30d')]
        f = forecasts[0]
        risk = analytics.risk(a['asset_id'])
        history = analytics.observed_history(a['asset_id'], 24)
        related = {a['asset_id']} | {x['asset_id'] for x in analytics.assets.values() if x['feeder_id'] == a['asset_id']}
        events = [e for e in analytics.events if e['asset_id'] in related and e['kind'] in {'fault','alert','maintenance'}]
        rows.append(dict(id=a['asset_id'], name=(a['village'] or a['asset_id'])+' '+a['kind'], type=a['kind'],
            feeder=a['feeder_id'], consumers=a['connected_consumers'], rated_kva=a['rated_kva'],
            capacity_pct=100, baseline_pct=round(100*f['observed']['typical_daily_peak_kva']/a['rated_kva'],2),
            current_pct=round(100*f['observed']['load_kva']/a['rated_kva'],2),
            forecasts=[dict(horizon=x['horizon'], peak_pct=x['peak_capacity_pct'],
                uncertainty_pct=round(100*(x['peak']['upper_kva']-x['peak']['predicted_kva'])/a['rated_kva'],2),
                peak_at=x['peak']['timestamp'], method='Ridge; synthetic stress assumptions', warnings=x['warnings']) for x in forecasts],
            risk=risk['classification'], factors=risk['contributing_factors'],
            faults=[f"{e['event_id']} · {e['kind']} · {e['asset_id']} · {e['observed_at']} · {e.get('text') or e.get('status') or 'Recorded event'}" for e in events],
            first_expected_overload=risk['first_expected_overload'],
            history=[dict(observed_at=x['timestamp'], load_pct=round(100*x['load_kva']/a['rated_kva'],2)) for x in history['observations'][::3]],
            source=', '.join(f['evidence']), observed_at=f['observed']['timestamp'], verified_at=None,
            verification='synthetic observation', synthetic=True, recommendation='; '.join(risk['review_actions'])))
    return rows
