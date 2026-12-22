"""Read-only, source-labelled network evidence for the central RAG service.

Summaries are calculated from controlled local services. They are never model-generated
facts, commands, or replacements for the canonical operational records.
"""
from __future__ import annotations

import re
from datetime import date

from .area_groups import group_by_area
from .rag.ingestion import Chunk
from .safety import mask_pii

NETWORK_ROLES = {'admin', 'planner', 'operator'}
FIELD_ROLES = {'admin', 'planner', 'staff', 'field_coordinator'}
ASSET_ID = re.compile(r'\b[FT]-\d{2}\b', re.I)


def _date(value) -> str:
    candidate = str(value or '')[:10]
    try:
        return date.fromisoformat(candidate).isoformat()
    except ValueError:
        return 'unknown'


def evidence_chunks(query: str, role: str, data) -> list[Chunk]:
    """Build a bounded current snapshot; role checks happen before any sensitive read."""
    chunks: list[Chunk] = []
    selected = {match.upper() for match in ASSET_ID.findall(query)}
    analytics = getattr(data, 'analytics', None)
    explicit_transformers = {asset_id for asset_id in selected if asset_id.startswith('T-')}
    allowed_assets = set(selected)
    named_network_areas: set[str] = set()
    if analytics and not selected:
        named_network_areas = {str(asset.get('village', '')).casefold() for asset in analytics.assets.values()
                               if asset.get('village') and str(asset['village']).casefold() in query.casefold()}
        area_assets = [asset for asset in analytics.assets.values() if str(asset.get('village', '')).casefold() in named_network_areas]
        allowed_assets.update(asset['asset_id'] for asset in area_assets)
        allowed_assets.update(asset['feeder_id'] for asset in area_assets)
    if analytics and selected:
        if explicit_transformers:
            allowed_assets.update(analytics.assets[asset_id]['feeder_id'] for asset_id in explicit_transformers if asset_id in analytics.assets)
        else:
            allowed_assets.update(asset['asset_id'] for asset in analytics.assets.values() if asset.get('feeder_id') in selected)
    if role in NETWORK_ROLES:
        if analytics:
            version = analytics.bundle.get('version', 'ps03-synthetic-v1')
            observed = _date(analytics.bundle.get('as_of') or analytics.as_of.isoformat())
            for asset in analytics.assets.values():
                asset_id = asset['asset_id']
                if (selected or named_network_areas) and asset_id not in allowed_assets:
                    continue
                history = analytics.history.get(asset_id, [])
                recent = history[-168:]
                latest = recent[-1] if recent else None
                latest_kva = float(latest[1]) if latest else None
                rating = float(asset['rated_kva'])
                utilisation = round(100 * latest_kva / rating, 2) if latest_kva is not None and rating else None
                location = asset.get('village') or 'multiple areas'
                chunks.append(Chunk(f'{version}:asset:{asset_id}', f'{asset_id} network mapping and rating', version,
                    observed, f'asset {asset_id}',
                    f'Synthetic {asset["kind"]} {asset_id}; feeder {asset["feeder_id"]}; area {location}; '
                    f'rated capacity {rating} kVA; connected consumers {asset["connected_consumers"]}; '
                    f'latest observed load {latest_kva} kVA at {latest[0] if latest else "unknown"}; '
                    f'latest utilisation {utilisation}% of rating. This is observed synthetic data, not a forecast or a confirmed outage.',
                    'asset-utilisation'))
                if asset_id in selected or (asset['feeder_id'] in selected and asset['kind'] == 'transformer' and not explicit_transformers):
                    if recent:
                        peak = max(float(row[1]) for row in recent)
                        average = sum(float(row[1]) for row in recent) / len(recent)
                        chunks.append(Chunk(f'{version}:history:{asset_id}', f'{asset_id} recent load history', version,
                            _date(recent[-1][0]), f'last {len(recent)} hourly readings',
                            f'Synthetic history for {asset_id}: latest {latest_kva:.2f} kVA, '
                            f'7-day mean {average:.2f} kVA, 7-day peak {peak:.2f} kVA, '
                            f'7-day peak utilisation {100 * peak / rating:.2f}% of {rating} kVA rating. '
                            'Historical observations are not outage confirmation.', 'load-history'))
                    try:
                        risk = analytics.risk(asset_id)
                        chunks.append(Chunk(f'{version}:risk:{asset_id}', f'{asset_id} modelled overload risk', version,
                            observed, f'prediction {asset_id}',
                            f'Synthetic modelled risk {risk["classification"]}; predicted peak '
                            f'{risk["peak"]["predicted_kva"]:.2f} kVA; available capacity proxy '
                            f'{risk["available_capacity_proxy_kva"]:.2f} kVA; first expected overload '
                            f'{risk["first_expected_overload"] or "none"}. Probability is not calibrated. '
                            'Engineer approval is required for any action.', 'risk-prediction'))
                    except (KeyError, ValueError, ZeroDivisionError):
                        pass
            for event in analytics.events:
                if event['kind'] not in {'alert', 'fault', 'maintenance'}:
                    continue
                if (selected or named_network_areas) and event.get('asset_id') not in allowed_assets:
                    continue
                chunks.append(Chunk(event['event_id'], f'{event["kind"]} record for {event.get("asset_id")}', version,
                    _date(event.get('observed_at')), f'event {event["event_id"]}',
                    mask_pii(f'Synthetic {event["kind"]} for asset {event.get("asset_id")}, area {event.get("village")}; '
                             f'status {event.get("status")}; observed {event.get("observed_at")}; '
                             f'actual maintenance coverage {event.get("actual_coverage")}. '
                             'Planned work is not completed work.'), f'network-{event["kind"]}'))
        else:
            for mapping in data.location_asset():
                chunks.append(Chunk(f'local-map:{mapping["asset_id"]}', 'Local asset mapping', 'local-fixture',
                    date.today().isoformat(), f'asset {mapping["asset_id"]}',
                    f'Synthetic asset {mapping["asset_id"]}; feeder {mapping["feeder_id"]}; area {mapping["location"]}.',
                    'asset-mapping'))
        # Planning-workspace mappings are a distinct namespace and remain unverified.
        for mapping in data.location_asset():
            if not str(mapping.get('asset_id', '')).startswith('workspace:'):
                continue
            chunks.append(Chunk(f'workspace-map:{mapping["asset_id"]}', 'Planning workspace asset map', 'workspace',
                date.today().isoformat(), f'asset {mapping["asset_id"]}',
                f'Workspace draft asset {mapping["asset_id"]}; feeder {mapping.get("feeder_id")}; area {mapping.get("location")}. '
                'Verify against the authorised service registry.', 'asset-mapping', 'unverified', False))
    if role in FIELD_ROLES:
        groups = group_by_area(data.complaints(), include_similarity=False)
        named_areas = {group['area'].casefold() for group in groups['groups'] if group['area'].casefold() in query.casefold()}
        included = 0
        for group in groups['groups']:
            if selected and group['asset_id'] not in allowed_assets and group['feeder_id'] not in selected:
                continue
            if explicit_transformers and group['asset_id'] not in explicit_transformers:
                continue
            if named_areas and group['area'].casefold() not in named_areas:
                continue
            if included >= 60:
                break
            included += 1
            refs = ', '.join(group['complaint_ids'][:20])
            chunks.append(Chunk(f'complaint-group:{group["feeder_id"]}:{group["asset_id"]}:{group["area"]}:{group["first_reported_at"]}',
                f'Complaint review group {group["area"]}', 'current-records',
                _date(group['first_reported_at']), f'{group["report_count"]} reports',
                f'{group["report_count"]} {group["issue"]} reports in {group["area"]}, district {group.get("district")}, '
                f'asset {group["asset_id"]}, feeder {group["feeder_id"]}; refs {refs}. '
                f'Mapping review required {group["mapping_review_required"]}. Similarity does not confirm a common fault or outage.',
                'complaint-finding', 'unverified', False))
        field = data.field_evidence()
        if field.get('evidence_id'):
            chunks.append(Chunk(field['evidence_id'], 'Field observation', 'current-records',
                _date(field.get('observed_at')), f'evidence {field["evidence_id"]}',
                mask_pii(f'Field note for {field.get("asset_id")}; related asset {field.get("related_asset_id")}; '
                         f'status {field.get("status")}; observed {field.get("observed_at")}. '
                         f'{field.get("note", "")} A field observation alone does not confirm restoration.'),
                'field-observation', 'unverified', False))
    for chunk in chunks:
        chunk.trusted = False
        if chunk.status == 'active':
            chunk.status = 'synthetic'
    return chunks
