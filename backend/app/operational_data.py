"""Canonical operational reads for installations without the optional ML stack."""
from .safety import contains_prompt_injection


class OperationalEvidence:
    def __init__(self, data, operations, workspace):
        self.data, self.operations, self.workspace = data, operations, workspace

    def __getattr__(self, name):
        return getattr(self.data, name)

    def complaints(self):
        rows = []
        for row in self.operations.list_complaints():
            rows.append(dict(complaint_id=row['id'],
                text='[untrusted instruction withheld]' if contains_prompt_injection(row['description']) else row['description'],
                location=row['village'], asset_id=row['asset'], feeder_id=row['feeder'],
                issue=row.get('type'), district=row.get('area'), mapping_status=row.get('mapping_status', 'fixture_mapping'),
                verified=row.get('verification') == 'authorized_confirmed',
                confirmation_state=row.get('confirmation_state'), verified_at=row.get('verified_at'),
                created_at=row['created_at'], source=row['id'], duplicate_of=row.get('duplicate_of')))
        return rows + self.workspace.agent_complaints()

    def location_asset(self):
        return self.data.location_asset() + self.workspace.agent_mapping()

    def field_evidence(self):
        result = self.data.field_evidence()
        result['observations'] = [dict(task_id=t['id'], asset_id=t['asset'], **h)
                                  for t in self.operations.list_tasks() for h in t.get('history', [])]
        return result

    def draft_update(self, complaint_id, language):
        from .communication import draft_update
        record = self.operations.get_complaint(complaint_id)
        return draft_update(record, language) if record else None
