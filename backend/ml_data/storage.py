"""Import/export a validated synthetic fixture in an isolated SQLite database."""
from __future__ import annotations
import argparse
from collections import defaultdict
from datetime import datetime
import gzip
import json
import math
from pathlib import Path
import sqlite3
import tempfile

from .dataset import TABLES, VERSION, generate


def validate(bundle):
    if bundle.get("version") != VERSION or bundle.get("simulated") is not True:
        raise ValueError("Only the versioned synthetic fixture is supported")
    as_of = datetime.fromisoformat(bundle["as_of"])
    if as_of.utcoffset() is None:
        raise ValueError("as_of requires an offset")
    assets = {a["asset_id"]: a for a in bundle["assets"]}
    if len(assets) != len(bundle["assets"]):
        raise ValueError("Duplicate asset ID")
    counts = defaultdict(int)
    for a in assets.values():
        if not math.isfinite(a["rated_kva"]) or a["rated_kva"] <= 0 or a["connected_consumers"] < 0:
            raise ValueError("Invalid asset capacity/count")
        if a["kind"] not in {"feeder", "transformer"} or a["feeder_id"] not in assets or assets[a["feeder_id"]]["kind"] != "feeder":
            raise ValueError("Invalid feeder mapping")
        if a["kind"] == "transformer":
            counts[a["feeder_id"]] += a["connected_consumers"]
    for a in assets.values():
        if a["kind"] == "feeder" and counts[a["asset_id"]] != a["connected_consumers"]:
            raise ValueError("Transformer connected-consumer totals disagree")
    services = {s["service_id"]: s for s in bundle["services"]}
    if len(services) != len(bundle["services"]):
        raise ValueError("Duplicate service ID")
    for s in services.values():
        if s["asset_id"] not in assets or assets[s["asset_id"]]["kind"] != "transformer" or s["feeder_id"] != assets[s["asset_id"]]["feeder_id"] or s["village"] != assets[s["asset_id"]]["village"] or s.get("simulated") is not True:
            raise ValueError("Invalid synthetic service mapping")
    for table, entities, index in [("history", assets, 2), ("meters", services, 2)]:
        seen = set()
        for row in bundle[table]:
            parsed = datetime.fromisoformat(row[1])
            if row[0] not in entities or parsed.utcoffset() is None or not parsed <= as_of or not math.isfinite(row[index]) or row[index] < 0:
                raise ValueError(f"Invalid {table} observation")
            key = row[0], parsed
            if key in seen:
                raise ValueError(f"Duplicate {table} observation")
            seen.add(key)
            if table == "history" and (len(row) != 5 or not math.isfinite(row[3]) or row[4] not in (0, 1)):
                raise ValueError("Invalid weather/calendar fields")
    events = {e["event_id"]: e for e in bundle["events"]}
    if len(events) != len(bundle["events"]):
        raise ValueError("Duplicate event ID")
    for e in events.values():
        if e["asset_id"] is not None and e["asset_id"] not in assets:
            raise ValueError("Unknown event asset")
        if datetime.fromisoformat(e["observed_at"]).utcoffset() is None:
            raise ValueError("Event timestamp requires offset")
        if e.get("duplicate_of") and e["duplicate_of"] not in events:
            raise ValueError("Unknown duplicate reference")
    return {"assets": len(assets), "feeders": sum(a["kind"] == "feeder" for a in assets.values()),
            "transformers": sum(a["kind"] == "transformer" for a in assets.values()),
            "services": len(services), "history": len(bundle["history"]),
            "meters": len(bundle["meters"]), "events": len(events)}


def save_db(bundle, path, reset=False):
    result = validate(bundle)
    path = Path(path)
    if path.is_symlink():
        raise ValueError("Refusing to write through a symlink")
    previous = None
    if path.exists():
        previous = path.stat()
        if not reset:
            raise FileExistsError(f"{path} already exists; explicit --reset required")
        check = sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)
        try:
            tables = {row[0] for row in check.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            expected_tables = {"ml_fixture", "ml_assets", "ml_services", "ml_history", "ml_meters", "ml_events"}
            if tables != expected_tables:
                raise ValueError("Refusing to reset non-ML or unrelated database")
            version_row = check.execute("SELECT value FROM ml_fixture WHERE name='version'").fetchone()
        finally:
            check.close()
        if version_row != (json.dumps(VERSION),):
            raise ValueError("Refusing to reset non-ML or unrelated database")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Transactional write; isolate demo database from operational tables.
    with tempfile.NamedTemporaryFile(dir=path.parent, suffix=".sqlite", delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        db = sqlite3.connect(temp_path)
        try:
            db.executescript("""
                CREATE TABLE ml_fixture (name TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE ml_assets (asset_id TEXT PRIMARY KEY, feeder_id TEXT NOT NULL, kind TEXT NOT NULL, rated_kva REAL NOT NULL, connected_consumers INTEGER NOT NULL, data TEXT NOT NULL);
                CREATE TABLE ml_services (service_id TEXT PRIMARY KEY, asset_id TEXT NOT NULL REFERENCES ml_assets(asset_id), data TEXT NOT NULL);
                CREATE TABLE ml_history (asset_id TEXT NOT NULL REFERENCES ml_assets(asset_id), timestamp TEXT NOT NULL, load_kva REAL NOT NULL, temperature_c REAL NOT NULL, calendar_event INTEGER NOT NULL, PRIMARY KEY(asset_id,timestamp));
                CREATE TABLE ml_meters (service_id TEXT NOT NULL REFERENCES ml_services(service_id), timestamp TEXT NOT NULL, usage_kwh REAL NOT NULL, PRIMARY KEY(service_id,timestamp));
                CREATE TABLE ml_events (event_id TEXT PRIMARY KEY, kind TEXT NOT NULL, asset_id TEXT REFERENCES ml_assets(asset_id), data TEXT NOT NULL);
            """)
            def encode(value):
                return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",",":"))
            db.execute("PRAGMA foreign_keys=ON")
            db.executemany("INSERT INTO ml_fixture VALUES (?,?)", [(key,encode(value)) for key,value in bundle.items() if key not in TABLES])
            db.executemany("INSERT INTO ml_assets VALUES (?,?,?,?,?,?)", [(a["asset_id"],a["feeder_id"],a["kind"],a["rated_kva"],a["connected_consumers"],encode(a)) for a in bundle["assets"]])
            db.executemany("INSERT INTO ml_services VALUES (?,?,?)", [(a["service_id"],a["asset_id"],encode(a)) for a in bundle["services"]])
            db.executemany("INSERT INTO ml_history VALUES (?,?,?,?,?)",bundle["history"])
            db.executemany("INSERT INTO ml_meters VALUES (?,?,?)",bundle["meters"])
            db.executemany("INSERT INTO ml_events VALUES (?,?,?,?)",[(a["event_id"],a["kind"],a["asset_id"],encode(a)) for a in bundle["events"]])
            db.commit()
        finally:
            db.close()
        # Do not overwrite a concurrently created destination on initial import.
        if reset and previous is not None:
            current=path.stat()
            if (current.st_ino,current.st_size,current.st_mtime_ns)!=(previous.st_ino,previous.st_size,previous.st_mtime_ns):
                raise ValueError("Destination changed during reset; refusing replacement")
            temp_path.replace(path)
        else:
            path.hardlink_to(temp_path)
    finally:
        temp_path.unlink(missing_ok=True)
    return result


def read_db(path):
    db = sqlite3.connect(Path(path).resolve().as_uri()+"?mode=ro", uri=True)
    try:
        bundle = {name: json.loads(value) for name,value in db.execute("SELECT name,value FROM ml_fixture")}
        for table in ("assets","services","events"):
            bundle[table]=[json.loads(row[0]) for row in db.execute(f"SELECT data FROM ml_{table} ORDER BY rowid")]
        for table in ("history","meters"):
            bundle[table]=list(db.execute(f"SELECT * FROM ml_{table} ORDER BY rowid"))
    finally:
        db.close()
    validate(bundle)
    return bundle


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    seed = sub.add_parser("seed"); seed.add_argument("db"); seed.add_argument("--reset", action="store_true")
    export = sub.add_parser("export"); export.add_argument("file")
    imp = sub.add_parser("import"); imp.add_argument("file"); imp.add_argument("db"); imp.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    if args.command == "export":
        bundle = generate()
        with gzip.open(args.file,"xt",encoding="utf-8") as out:
            json.dump(bundle,out,ensure_ascii=False,separators=(",",":"))
        result = validate(bundle)
    elif args.command == "import":
        with gzip.open(args.file,"rt",encoding="utf-8") as src:
            bundle = json.load(src)
        result = save_db(bundle,args.db,args.reset)
    else:
        result = save_db(generate(),args.db,args.reset)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
