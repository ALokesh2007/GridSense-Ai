"""Cautious, source-labelled consumer draft templates; never sends messages."""
from .safety import mask_pii


def draft_update(complaint: dict, language: str) -> dict:
    if language not in {'en', 'te'}:
        raise ValueError('Supported draft languages are en and te')
    ref = complaint['id']
    village = mask_pii(complaint.get('village') or 'the reported area')
    maintenance = complaint.get('asset') == 'T-04' and village == 'Village A'
    evidence = [ref]
    confirmed = (complaint.get('verification') == 'authorized_confirmed' and
                 bool(complaint.get('confirmation_source')) and bool(complaint.get('verified_at')))
    if confirmed:
        evidence.extend(complaint.get('evidence_refs') or [])
    if maintenance:
        evidence.append('M-12')
    if language == 'te':
        status = 'అధీకృత సిబ్బంది ధృవీకరణ నమోదు అందుబాటులో ఉంది; వినియోగదారులకు సమాచారం ఇచ్చే ముందు ప్రస్తుత సేవా స్థితిని మళ్లీ తనిఖీ చేయాలి.' if confirmed else 'విద్యుత్ అంతరాయం లేదా పునరుద్ధరణ ఇంకా నిర్ధారించబడలేదు.'
        message = f'{village} ప్రాంతంలో తక్కువ వోల్టేజ్ ఫిర్యాదు {ref} ను పరిశీలిస్తున్నాము. {status} ధృవీకరించిన సమాచారం అందిన తర్వాత అధీకృత సిబ్బంది తదుపరి సమాచారం ఇస్తారు.'
        if maintenance:
            message += ' ప్రణాళిక చేసిన నిర్వహణ Village A కు మాత్రమే వర్తిస్తుంది; పని పూర్తయినట్లు నిర్ధారణ లేదు.'
    else:
        status = 'An authorised staff confirmation record is on file; check the current service state before any consumer update.' if confirmed else 'An outage or restoration has not been confirmed.'
        message = f'We are reviewing low-voltage report {ref} in {village}. {status} Authorised staff will update the service status after checking field evidence.'
        if maintenance:
            message += ' Planned maintenance M-12 covers Village A only; completion has not been verified.'
    return {'draft': message, 'language': language, 'evidence_refs': evidence,
            'source': complaint.get('source') or ref, 'last_verified_at': complaint.get('verified_at'),
            'verification': complaint.get('verification', 'unverified'), 'review_required': True,
            'sent': False, 'public_message_sent': False}
