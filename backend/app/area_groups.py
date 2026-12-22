"""Evidence-led complaint grouping. A group is a review candidate, never a confirmed outage."""
from collections import defaultdict
from datetime import datetime, timezone

from .matching import semantic_scores


def _time(value):
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
    except (AttributeError, ValueError):
        return None


def group_by_area(records: list[dict], window_hours: int = 72, include_similarity: bool = True) -> dict:
    buckets = defaultdict(list)
    unresolved = []
    for record in records:
        feeder = record.get("feeder_id")
        asset = record.get("asset_id")
        district = (record.get("district") or "").strip().casefold()
        location = (record.get("location") or "").strip().casefold()
        if not feeder or not asset or not location or record.get("mapping_status") in {"location_conflict", "service_not_found"}:
            unresolved.append({"complaint_id": record["complaint_id"], "reason": record.get("mapping_status") or "asset or location missing"})
            continue
        issue = (record.get("issue") or "unknown").strip().casefold()
        buckets[(feeder, asset, district, location, issue)].append(record)

    groups = []
    for (feeder, asset, district, location, issue), rows in buckets.items():
        rows.sort(key=lambda row: _time(row.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc))
        windows = []
        for row in rows:
            moment = _time(row.get("created_at"))
            if windows and moment and windows[-1][0] and (moment - windows[-1][0]).total_seconds() <= window_hours * 3600:
                windows[-1][1].append(row)
            else:
                windows.append((moment, [row]))
        for start, members in windows:
            texts = [row.get("text", "") for row in members]
            scores, method = semantic_scores(texts[0], texts[1:]) if include_similarity and len(texts) > 1 else ([], "mapping and time only" if not include_similarity else "single report")
            groups.append({"feeder_id": feeder, "asset_id": asset, "district": members[0].get('district'), "area": members[0].get("location"),
                           "issue": issue, "first_reported_at": start.isoformat() if start else None,
                           "report_count": len(members), "unique_report_estimate": len(members) - sum(bool(row.get("duplicate_of")) for row in members),
                           "complaint_ids": [row["complaint_id"] for row in members],
                           "similarity_method": method, "similarity_to_first": [round(s, 3) for s in scores],
                           "mapping_review_required": any(row.get("mapping_status") != "service_match" for row in members),
                           "outage_confirmed": False, "review_required": True})
    groups.sort(key=lambda row: (-row["report_count"], row["feeder_id"], row["asset_id"], row["area"]))
    return {"groups": groups, "unresolved": unresolved, "window_hours": window_hours,
            "grouping_basis": "same feeder, transformer, district, village and issue within a time window; text similarity is advisory",
            "outage_confirmed": False, "review_required": True}
