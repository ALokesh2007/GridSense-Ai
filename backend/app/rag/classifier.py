"""Deterministic, role-aware classification before any evidence is retrieved."""
import re

NETWORK_ROLES = {'admin', 'planner', 'operator'}
FIELD_ROLES = {'admin', 'planner', 'staff', 'field_coordinator'}

NETWORK_INTENT = re.compile(
    r'\b(?:load|capacity|forecast\w*|demand|overload\w*|anomali\w*|weather|'
    r'temperatures?|rain\w*|heatwaves?|peak|shutdown|hospital|critical|grid risk|feeder risk)\b'
)
FIELD_INTENT = re.compile(
    r'\b(?:complaint\w*|voltage|locations?|villages?|field|market|outage\w*|'
    r'interruptions?|repairs?|duplicates?|consumers?|meter\w*|telugu|karent|takkuva)\b'
    r'|కరెంట్|వోల్టేజ్'
)


def classify(question, role):
    text = question.casefold()
    network = bool(NETWORK_INTENT.search(text))
    field = bool(FIELD_INTENT.search(text) or ('mapping' in text and not network))
    if not network and not field:
        network = bool(re.search(r'\b(?:[ft]-\d{2}|feeders?|transformers?)\b', text))
    routes = []
    if network and role in NETWORK_ROLES:
        routes.append('demand_network')
    if field and role in FIELD_ROLES:
        routes.append('consumer_field')
    labels = {('demand_network',): 'demand_risk', ('consumer_field',): 'consumer_field',
              ('demand_network', 'consumer_field'): 'multi_domain'}
    return labels.get(tuple(routes), 'retrieval_only'), routes
