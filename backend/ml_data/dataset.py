"""Versioned deterministic synthetic fixture; timestamps are IST, loads are kVA."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import math
import random

SEED = 1204
VERSION = "ps03-synthetic-v1"
IST = ZoneInfo("Asia/Kolkata")
AS_OF = datetime(2026, 12, 21, 23, tzinfo=IST)
START = AS_OF - timedelta(days=365-1, hours=23)
TABLES = ("assets", "services", "history", "meters", "events")
LANGUAGES = (
    ("en", "Low voltage near the market"),
    ("te", "మార్కెట్ దగ్గర వోల్టేజ్ తక్కువగా ఉంది"),
    ("te-Latn", "market daggara voltage takkuva undi"),
)


def stamp(value: datetime) -> str:
    return value.isoformat(timespec="seconds")


def weather(at: datetime) -> float:
    """Synthetic daily maximum-temperature proxy, not a weather forecast."""
    return round(31 + 7 * math.cos(2 * math.pi * (at.timetuple().tm_yday - 145) / 365)
                 + 1.5 * math.sin(2 * math.pi * at.timetuple().tm_yday / 13), 2)


def calendar(at: datetime) -> int:
    """Synthetic market/holiday event flag (approximately one day per month)."""
    return int(at.day in (5, 22))


def generate() -> dict:
    rng = random.Random(SEED)
    assets, services, history, meters, events = [], [], [], [], []
    feeders = ["F-12"] + [f"F-{n:02}" for n in range(1, 10)]
    allocation = {
        "F-12": [1, 2, 3, 4], "F-01": [5, 6, 7], "F-02": [8, 10, 11],
        "F-03": [12, 13], "F-04": [14, 15], "F-05": [16, 17],
        "F-06": [18, 19], "F-07": [20, 21], "F-08": [9, 22], "F-09": [23, 24],
    }
    by_feeder = defaultdict(list)
    for i, feeder in enumerate(feeders):
        children = allocation[feeder]
        count = 1850 if feeder == "F-12" else 570 + 87 * i
        rated = 1000 if feeder == "F-12" else 700 + 50 * i
        assets.append(dict(asset_id=feeder, kind="feeder", feeder_id=feeder,
                           rated_kva=rated, connected_consumers=count, village=None,
                           age_years=8+i, available=True, latitude=round(16.2+i*.05,5), longitude=round(80.4+i*.03,5)))
        for j, number in enumerate(children):
            tx = f"T-{number:02}"
            consumers = count // len(children) + (j < count % len(children))
            village = ("Village A" if number in (1, 4) else "Village B") if feeder == "F-12" else (
                "Village C" if number == 9 else f"Village {feeder}-{j+1}")
            asset = dict(asset_id=tx, kind="transformer", feeder_id=feeder,
                         rated_kva=round(rated / len(children) * (0.9 if number == 4 else 1.15), 2),
                         connected_consumers=consumers, village=village,
                         age_years=21 if number == 4 else 4 + number % 16, available=True,
                         latitude=round(16.2+i*.05+j*.007,5), longitude=round(80.4+i*.03+j*.004,5))
            assets.append(asset)
            by_feeder[feeder].append(asset)
        for s in range(40):
            child = by_feeder[feeder][s % len(children)]
            services.append(dict(service_id=f"S-{i+1:02}-{s+1:03}", feeder_id=feeder,
                                 asset_id=child["asset_id"], village=child["village"],
                                 category="hospital" if s == 0 and feeder == "F-12" else
                                 ["residential", "commercial", "agriculture"][s % 3],
                                 simulated=True))
    # Normalize F-12 typical non-event daily peak to precisely 82% of rated capacity.
    def raw_load(at, idx):
        hour = at.hour
        evening = math.exp(-((hour - 19) / 3.2) ** 2)
        morning = math.exp(-((hour - 8) / 3.7) ** 2)
        return (0.39 + 0.29 * evening + 0.13 * morning +
                0.009 * (weather(at) - 25) + 0.055 * calendar(at) +
                0.018 * (at.weekday() < 5) + idx * 0.003)
    times = [START + timedelta(hours=h) for h in range(365 * 24)]
    daily = [max(raw_load(at, 0) for at in times[d:d+24])
             for d in range(0, len(times), 24) if not calendar(times[d])]
    normalizer = 0.82 / sorted(daily)[len(daily)//2]
    for at in times:
        when = stamp(at)
        temp, event = weather(at), calendar(at)
        for i, feeder in enumerate(feeders):
            rated = 1000 if i == 0 else 700+50*i
            pct = raw_load(at, i) * normalizer * (1 if i == 0 else 0.82 + 0.025*i)
            # Shared load totals are exactly the sum of child readings.
            feeder_load = max(0, rated * (pct + rng.gauss(0, 0.009)))
            # Deliberate sudden drop on F-09, a signal for review, not theft.
            if feeder == "F-09" and at == AS_OF - timedelta(hours=2):
                feeder_load *= 0.18
            children = by_feeder[feeder]
            weights = [1.14 if child["asset_id"] == "T-04" else 1.0 for child in children]
            parts = [round(feeder_load * w / sum(weights), 3) for w in weights]
            for asset, load in zip(children, parts):
                history.append((asset["asset_id"], when, load, temp, event))
            history.append((feeder, when, round(sum(parts), 3), temp, event))
    for service in services:
        for day in range(0, 365, 7):
            at = START + timedelta(days=day)
            usage = max(0.1, rng.gauss(36 if service["category"] == "residential" else 90, 12))
            if service["service_id"] == "S-10-040" and day == 364:
                usage *= 8
            meters.append((service["service_id"], stamp(at), round(usage, 3)))
    def add(kind, asset_id, village, days_ago=0, **data):
        ID = data.pop("id", f"E-{len(events)+1:03}")
        events.append(dict(event_id=ID, kind=kind, asset_id=asset_id, village=village,
                           observed_at=stamp(AS_OF-timedelta(days=days_ago)), **data))
    for i in range(26):
        village, tx = ("Village A", "T-04") if i < 14 else ("Village B", "T-03")
        language, description = LANGUAGES[i % 3]
        add("complaint", tx, village, id=f"C-{101+i}", language=language,
            text=description if i % 2 == 0 else description.replace("market", "street"),
            issue="low_voltage", status="unverified", feeder_id="F-12",
            duplicate_of="C-101" if i == 1 else None)
    add("complaint", "T-09", "Village C", id="C-127", language="en",
        text=LANGUAGES[0][1], issue="low_voltage", status="unverified", feeder_id="F-08",
        duplicate_of=None)
    for days in (2, 8, 14, 29):
        add("alert", "T-04", "Village A", days, type="high_load", status="historical")
    add("maintenance", "T-04", "Village A", id="M-12", status="planned",
        start=stamp(AS_OF+timedelta(hours=9)), end=stamp(AS_OF+timedelta(hours=13)),
        actual_coverage=["Village A"])
    add("field_note", "T-09", "Village C", 1, id="FE-12", related_asset_id="T-04",
        status="unverified", text="Checked T-09; T-04 condition is unknown.", delayed=True)
    for i in range(18):
        tx = assets[1 + i % len(assets[1:])]
        add("fault", tx["asset_id"], tx["village"], 5+i*9, status="historical")
    for i in range(10):
        tx = by_feeder[feeders[i]][0]
        add("maintenance", tx["asset_id"], tx["village"], 30+i*4, status="completed")
    for i in range(10):
        skill = ("critical-service verification", "distribution transformer inspection", "interruption-duration verification")[i % 3]
        add("crew", None, None, status="available" if i < 6 else "busy", crew_id=f"CREW-{i+1:02}",
            skill=skill, base_village="Village A" if i % 2 == 0 else "Village B")
    for i in range(5):
        add("calendar", None, None, i*30, status="synthetic", type="market_or_holiday")
    for i in range(4):
        add("field_note", "T-04", "Village A", i+5, status="unverified",
            text="Historical report, not current confirmation.", delayed=True)
    bundle = dict(version=VERSION, seed=SEED, as_of=stamp(AS_OF), timezone="Asia/Kolkata",
                  simulated=True, assets=assets, services=services, history=history,
                  meters=meters, events=events)
    return bundle
