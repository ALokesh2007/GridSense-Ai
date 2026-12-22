"""Complaint form preparation, queue mapping and staff recommendation helpers."""
from __future__ import annotations

import re

from .operations import now_iso, role_to_ai
from .safety import mask_pii


class ComplaintIntake:
    def prepare(self, payload, service):
        message = payload.message.casefold()
        phrases = (
            ('Power Cut', ('power cut', 'no power', 'current ledu', 'karent ledu', 'కరెంట్ లేదు')),
            ('Damaged Supply Equipment', ('damaged wire', 'broken pole', 'sparking')),
            ('Meter Issue', ('meter fault', 'meter reading', 'meter stopped')),
            ('Low voltage', ('low voltage', 'voltage drop', 'వోల్టేజ్ తక్కువ', 'takkuva')),
        )
        issue = next((kind for kind, terms in phrases if any(term in message for term in terms)), payload.issue)
        conflict = service and not ComplaintRouting.matches(service, payload.location)
        return {
            'step': 'customer_intake',
            'reply': 'The service and location disagree. Staff must verify the mapping.' if conflict else
                     'Check the issue and location in your draft, then submit it to the service desk.',
            'draft': {**payload.model_dump(), 'issue': issue, 'message': mask_pii(payload.message)},
            'mapping_review_required': bool(conflict or not service),
            'submitted': False,
        }


class ComplaintRouting:
    @staticmethod
    def matches(service, location):
        return service['mapping_status'] == 'source_consistent' and service['locality'].casefold() == location.strip().casefold()

    def apply_mapping(self, row, service, location):
        if service:
            valid = self.matches(service, location)
            row.update(asset='workbook:' + service['asset'], feeder='workbook:' + service['feeder'],
                       area=service['area'], mapping_source='supplied-workbook', synthetic=True,
                       mapping_status='service_match' if valid else 'location_conflict',
                       mapping_review_required=not valid)
        row['journey']['routing'] = {
            'step': 'service_routing',
            'queue': 'mapping_review' if row.get('mapping_review_required') else 'engineering_review',
            'roles': ['admin', 'manager', 'engineer', 'support'],
            'priority': row['priority'],
        }


class ComplaintRecommendation:
    def __init__(self, rag, workbook):
        self.rag = rag
        self.workbook = workbook

    def recommend(self, row, role):
        source_fingerprint = self.workbook.report().get('sha256')
        # Structured mapping selects the source. Ticket prose cannot add asset IDs.
        message = re.sub(r'(?i)(?:workbook:)?\b[FT]-\d{2}\b|workbook:', '', row['description'])
        asset = row.get('asset')
        feeder = row.get('feeder')
        needs_mapping = row.get('mapping_review_required', True)
        if needs_mapping:
            query = 'Operating limits, outage procedure and consumer communication for an unmapped complaint'
        else:
            query = f'{asset or ""} {feeder or ""} {row["type"]} {message} forecast history operating limit maintenance'
        result = self.rag.retrieve(query, role_to_ai(role), required_policies=('operating-limit', 'outage-procedure', 'communication'))
        findings = self._findings(result['results'])
        if needs_mapping:
            draft = 'Verify the customer service and locality against the asset register before assigning field follow-up.'
        else:
            draft = f'Review {row["type"].lower()} at {row["location"]} on {asset or "the mapped asset"}. '
            if row['type'].casefold() == 'meter issue':
                draft += 'Compare the reported symptom with the service and meter record. '
            elif row['type'].casefold() == 'low voltage':
                draft += 'Request authorised voltage and load observations for the mapped transformer and feeder. '
            else:
                draft += 'Request an authorised field assessment of the reported issue. '
            draft += 'Check historical load, maintenance and alerts against current field observations before approval.'
        return {
            'step': 'evidence_review',
            'draft': draft,
            'evidence': result['results'],
            'findings': findings,
            'retrieval_method': result['retrieval_method'],
            'policy_conflict': result['conflict'],
            'mapping_review_required': needs_mapping,
            'review_required': True,
            'source_fingerprint': source_fingerprint,
            'prepared_at': now_iso(),
        }

    @staticmethod
    def _findings(hits):
        findings = []
        for kind in ('workbook-mapping', 'workbook-history', 'workbook-forecast', 'workbook-quality',
                     'workbook-overload_alerts', 'workbook-faults', 'workbook-maintenance'):
            match = next((hit for hit in hits if hit['kind'] == kind), None)
            if match:
                findings.append({'kind': kind, 'source_id': match['source_id'], 'text': match['text']})
        return findings
