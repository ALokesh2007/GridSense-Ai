"""Controlled, parameterised SQLite services for the demo."""
from __future__ import annotations
import sqlite3
from datetime import datetime, timezone
from typing import Any
import pandas as pd


class ControlledDataService:
    """Agents receive named operations only; they never receive SQL or arbitrary table access."""
    def __init__(self, connection: sqlite3.Connection | None = None):
        self.connection = connection or sqlite3.connect(":memory:", check_same_thread=False)
        self.connection.row_factory = sqlite3.Row
        self._create_schema()
        self._seed_if_empty()

    def _create_schema(self) -> None:
        self.connection.executescript("""
            CREATE TABLE IF NOT EXISTS load_history (feeder_id TEXT NOT NULL, observed_at TEXT NOT NULL, load_pct REAL NOT NULL, source TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS capacity (feeder_id TEXT PRIMARY KEY, capacity_pct REAL NOT NULL, connected_consumers INTEGER NOT NULL, source TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS forecasts (feeder_id TEXT NOT NULL, horizon TEXT NOT NULL, load_pct REAL NOT NULL, uncertainty_pct REAL NOT NULL, method TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY(feeder_id, horizon));
            CREATE TABLE IF NOT EXISTS complaints (complaint_id TEXT PRIMARY KEY, text TEXT NOT NULL, language TEXT NOT NULL, location TEXT NOT NULL, asset_id TEXT NOT NULL, feeder_id TEXT NOT NULL, created_at TEXT NOT NULL, verified INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS field_evidence (evidence_id TEXT PRIMARY KEY, asset_id TEXT NOT NULL, related_asset_id TEXT, note TEXT NOT NULL, status TEXT NOT NULL, verified_at TEXT);
        """)
        if 'related_asset_id' not in {row[1] for row in self.connection.execute('PRAGMA table_info(field_evidence)')}:
            self.connection.execute('ALTER TABLE field_evidence ADD COLUMN related_asset_id TEXT')
        self.connection.commit()

    def _seed_if_empty(self) -> None:
        if self.connection.execute("SELECT COUNT(*) FROM capacity").fetchone()[0]:
            return
        now = datetime.now(timezone.utc)
        self.connection.executemany("INSERT INTO load_history VALUES (?, ?, ?, ?)", [("F-12", (now - pd.Timedelta(days=6-i)).isoformat(), value, "synthetic-load-fixture") for i, value in enumerate([72, 78, 81, 84, 86, 91, 94])])
        self.connection.execute("INSERT INTO capacity VALUES (?, ?, ?, ?)", ("F-12", 100, 1850, "synthetic-network-fixture"))
        self.connection.executemany("INSERT INTO forecasts VALUES (?, ?, ?, ?, ?, ?)", [("F-12", h, value, 8, "deterministic synthetic baseline", "synthetic-forecast-fixture") for h, value in (("24h", 108), ("7d", 101), ("30d", 96))])
        self.connection.executemany("INSERT INTO complaints VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
            ("C-101", "Low voltage near market", "en", "Village A", "T-04", "F-12", now.isoformat(), 0),
            ("C-102", "కరెంట్ వోల్టేజ్ తక్కువ market", "te", "Village A", "T-04", "F-12", now.isoformat(), 0),
            ("C-103", "low voltage near market", "en", "Village C", "T-09", "F-08", now.isoformat(), 0),
        ])
        self.connection.execute("INSERT INTO field_evidence (evidence_id,asset_id,related_asset_id,note,status,verified_at) VALUES (?, ?, ?, ?, ?, ?)", ("FE-12", "T-09", "T-04", "Field note references a different transformer", "unverified", None))
        self.connection.commit()

    @staticmethod
    def _records(df: pd.DataFrame) -> list[dict[str, Any]]:
        return df.where(pd.notnull(df), None).to_dict("records")

    def load_history(self, feeder_id: str = "F-12") -> dict[str, Any]:
        df = pd.read_sql_query("SELECT observed_at, load_pct, source FROM load_history WHERE feeder_id = ? ORDER BY observed_at", self.connection, params=(feeder_id,))
        return {"verified_data": self._records(df), "calculation": {"mean_load_pct": round(float(df.load_pct.mean()), 2) if not df.empty else None, "latest_load_pct": float(df.load_pct.iloc[-1]) if not df.empty else None}, "unit": "% capacity", "verified_at": datetime.now(timezone.utc).isoformat()}

    def capacity(self, feeder_id: str = "F-12") -> dict[str, Any]:
        row = self.connection.execute("SELECT feeder_id, capacity_pct, connected_consumers, source FROM capacity WHERE feeder_id = ?", (feeder_id,)).fetchone()
        return {"verified_data": dict(row) if row else None, "verified_at": datetime.now(timezone.utc).isoformat()}

    def forecast(self, feeder_id: str = "F-12", horizon: str = "24h") -> dict[str, Any]:
        if horizon not in {"24h", "7d", "30d"}:
            raise ValueError("horizon must be one of 24h, 7d or 30d")
        row = self.connection.execute("SELECT horizon, load_pct, uncertainty_pct, method, source FROM forecasts WHERE feeder_id = ? AND horizon = ?", (feeder_id, horizon)).fetchone()
        return {"prediction": dict(row) if row else None, "verified_at": datetime.now(timezone.utc).isoformat()}

    def complaints(self) -> list[dict[str, Any]]:
        return self._records(pd.read_sql_query("SELECT complaint_id, text, language, location, asset_id, feeder_id, created_at, verified FROM complaints", self.connection))

    def location_asset(self) -> list[dict[str, Any]]:
        return [{"location": "Village A", "asset_id": "T-04", "feeder_id": "F-12"}, {"location": "Village B", "asset_id": "T-03", "feeder_id": "F-12"}, {"location": "Village C", "asset_id": "T-09", "feeder_id": "F-08"}]

    def alerts(self) -> list[dict[str, Any]]:
        return [{"asset_id": "T-04", "type": "repeat_high_load", "count": 3, "source": "synthetic-alert-fixture"}]

    def maintenance(self) -> list[dict[str, Any]]:
        return [{"village": "Village A", "asset_id": "T-04", "status": "planned", "source": "synthetic-maintenance-fixture"}]

    def field_evidence(self) -> dict[str, Any]:
        row = self.connection.execute("SELECT evidence_id, asset_id, related_asset_id, note, status, verified_at FROM field_evidence ORDER BY evidence_id DESC LIMIT 1").fetchone()
        return dict(row) if row else {"status": "missing"}
