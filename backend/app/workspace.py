"""SQLite-backed, synthetic planning workspace used by the supplied dashboards.

This is a bounded record API, not a database query or an operational command API.
The canonical complaints, field confirmations, ML observations and RAG evidence
remain on their dedicated routes. Workspace edits are staff planning drafts.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

from .safety import contains_prompt_injection, mask_pii


READ = {
    "admin": set(range(14)),
    "manager": set(range(14)) - {9},
    "engineer": {1, 2, 3, 4, 5, 6, 7, 8, 10, 13},
    "technician": {1, 2, 3, 5, 6, 8, 10},
    "support": {3, 4, 5, 6, 10, 11, 12},
    "consumer": {3, 4, 10},
}
WRITE = {
    "admin": {0, 1, 2, 3, 4, 5, 6, 8, 10, 11, 12},
    "manager": {1, 2, 3, 8, 10, 11, 12},
    "engineer": {8},
    "technician": {8},
    "support": {3, 12},
    "consumer": set(),
}
READ_ONLY = {7, 9, 13}
ID_PATTERN = re.compile(r"^[A-Z0-9-]{2,32}$")
SAFE_KEYS = {
    "id", "name", "area", "info", "status", "division", "village", "street",
    "feeder", "transformer", "assigned", "category", "date", "reported",
    "consumer", "service", "priority", "evidence", "draft", "contact", "email",
    "responsibility", "substation", "supervisor", "asset", "tariff", "usage",
    "interruptions", "maintenance", "voltage", "rating", "load", "peak",
    "consumers", "transformers", "recommendation", "technician", "equipment",
    "readings", "followup", "start", "end", "source", "sourceStatus",
    "completedAt", "outcome", "scheduledTime", "instructions", "assignedAt",
    "crew", "skill", "reason", "role", "photo", "landmark", "hours",
    "type", "verifiedAt", "approvedBy", "reviewedBy", "notes", "duration",
    "connectionId", "description", "historicalAlerts", "language", "manager",
    "meterType", "peakKw", "samplePersonnel", "startedAt", "submittedAt",
    "consumerFollowup", "consumerFollowupPhoto", "issueAt", "consumerAdditional",
    "consumerCategory", "channel", "receivedAt", "locationCheck", "contactMasked",
    "registeredAt", "criticalService", "multiple", "followup", "supportNote",
    "escalatedAt", "consumerFeedback", "supportClosed", "consumerAcknowledged",
    "supportContact", "mappingRequest", "managerReview", "engineeringNotes",
    "suspectedAsset", "engineeringReview", "acknowledgedAt", "technicianNotified",
    "fieldProgress", "fieldAssistance", "fieldDraft", "fieldReports",
}
UNSAFE_FINAL = {
    "Resolved – Verified (demo)", "Reviewed (demo)", "Approved (demo)",
    "Active (demo)", "Completed (demo)", "Restored", "Dispatched", "Sent",
}
MASK_TEXT = {
    "info", "description", "consumer", "evidence", "draft", "notes", "contact",
    "email", "responsibility", "recommendation", "instructions", "supportNote",
    "engineeringNotes", "fieldProgress", "fieldAssistance", "consumerFeedback",
    "consumerFollowup", "consumerAdditional", "maintenance", "outcome",
}


class WorkspaceError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _agent_asset(reference: str | None) -> str | None:
    # The supplied workbook and ML fixture reuse IDs such as T-04 for
    # different physical mappings. Never combine those namespaces by ID.
    return f"workspace:{reference}" if reference else None


class WorkspaceStore:
    def __init__(self, db_path: str | None = None, operations=None):
        self.operations = operations
        configured = db_path or os.getenv("GRID_SENSE_WORKSPACE_DB")
        if not configured and os.getenv("GRID_SENSE_OPERATIONS_DB"):
            configured = str(Path(os.environ["GRID_SENSE_OPERATIONS_DB"]).with_name("workspace.sqlite"))
        self.path = configured or ":memory:"
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(self.path, check_same_thread=False, timeout=10)
        self._db.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        self._db.execute("PRAGMA busy_timeout=10000")
        if self.path != ":memory:":
            self._db.execute("PRAGMA journal_mode=WAL")
        self._db.executescript("""
            CREATE TABLE IF NOT EXISTS workspace_records (
                module INTEGER NOT NULL CHECK(module BETWEEN 0 AND 13),
                record_id TEXT NOT NULL,
                payload TEXT NOT NULL,
                version INTEGER NOT NULL CHECK(version > 0),
                updated_at TEXT NOT NULL,
                PRIMARY KEY(module, record_id)
            );
            CREATE TABLE IF NOT EXISTS workspace_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                at TEXT NOT NULL, actor_id TEXT NOT NULL, actor_role TEXT NOT NULL,
                module INTEGER NOT NULL, record_id TEXT NOT NULL,
                action TEXT NOT NULL, version INTEGER NOT NULL
            );
        """)
        with self._lock:
            if self._db.execute("SELECT 1 FROM workspace_records LIMIT 1").fetchone() is None:
                fixture = Path(__file__).resolve().parents[1] / "data" / "supplied-workspace.json"
                seed = json.loads(fixture.read_text(encoding="utf-8"))
                at = _now()
                with self._db:
                    self._db.executemany(
                        "INSERT INTO workspace_records VALUES (?, ?, ?, 1, ?)",
                        ((module, row["id"], json.dumps(row, ensure_ascii=False), at)
                         for module, rows in enumerate(seed) for row in rows),
                    )

    @staticmethod
    def _visible(module: int, row: dict, role: str, task_refs: set[str] | None = None) -> bool:
        if role == "consumer":
            # The synthetic consumer account owns only this illustrative service.
            return row.get("service", "").endswith("4281") or row.get("id") in {"CON-531", "CMP-419"}
        if role == "technician":
            if module == 1:
                return row.get("id") in (task_refs or set())
            if module == 2:
                return row.get("id") == "TEC-322"
            if module == 8:
                return row.get("technician") == "TEC-322"
            if module in {3, 5, 6, 10}:
                return row.get("id") in (task_refs or set()) or row.get("asset") in (task_refs or set())
        if role == "engineer":
            if module == 1:
                return row.get("id") == "ENG-207"
            if module == 2:
                return row.get("supervisor") == "ENG-207"
            if module == 8:
                return row.get("assigned") == "ENG-207"
            if module in {3, 4}:
                return row.get("area") == "NTR" or row.get("assigned") == "ENG-207"
        return True

    @staticmethod
    def _public(row: dict, role: str) -> dict:
        clean = dict(row)
        clean.pop("photo", None)  # local image previews are not shared evidence
        if role not in {"admin", "manager"}:
            clean.pop("contact", None)
            clean.pop("email", None)
        return clean

    def snapshot(self, user: dict) -> dict:
        role = user["role"]
        allowed = READ.get(role, set())
        with self._lock:
            rows = self._db.execute(
                "SELECT module, record_id, payload, version, updated_at FROM workspace_records ORDER BY module, rowid"
            ).fetchall()
        modules: list[list[dict]] = [[] for _ in range(14)]
        versions: dict[str, int] = {}
        latest = None
        task_refs: set[str] = set()
        if role == "technician":
            for item in rows:
                if item["module"] == 8:
                    task = json.loads(item["payload"])
                    if task.get("technician") == "TEC-322":
                        task_refs.update(filter(None, (task.get("id"), task.get("source"), task.get("asset"), task.get("assigned"))))
            for item in rows:
                if item["module"] == 6 and item["record_id"] in task_refs:
                    task_refs.add(json.loads(item["payload"]).get("feeder", ""))
        for item in rows:
            module = item["module"]
            if module not in allowed:
                continue
            record = json.loads(item["payload"])
            if not self._visible(module, record, role, task_refs):
                continue
            modules[module].append(self._public(record, role))
            versions[f"{module}:{item['record_id']}"] = item["version"]
            latest = max(latest or item["updated_at"], item["updated_at"])
        if self.operations and 3 in allowed:
            owner_id = user["id"] if role == "consumer" else None
            for complaint in self.operations.list_complaints(owner_id=owner_id):
                if role == "technician" and complaint["id"] not in task_refs:
                    continue
                entry = {
                    "id": complaint["id"], "name": complaint["type"],
                    "area": complaint.get("area") or complaint.get("village") or "Unknown", "info": complaint.get("description") or "",
                    "status": complaint.get("status") or "Unverified", "category": complaint["type"],
                    "village": complaint.get("village") or "", "street": complaint.get("street") or "",
                    "feeder": complaint.get("feeder") or "", "transformer": complaint.get("asset") or "",
                    "service": "••••" + (complaint.get("service_last4") or ""),
                    "description": complaint.get("description") or "", "priority": complaint.get("priority") or "Routine",
                    "date": (complaint.get("created_at") or "")[:10], "evidence": complaint.get("field_evidence") or "",
                    "source": "canonical-complaint", "connectionId": complaint.get('connection_id') or "",
                    "consumerFollowup": "\n".join(
                        f"{item.get('at', '')[:16]} · {item.get('kind', '')}: {item.get('note', '')}"
                        for item in complaint.get("consumer_followups", [])
                    ),
                }
                modules[3].append(entry)
                latest = max(latest or complaint["updated_at"], complaint["updated_at"])
        return {"modules": modules, "versions": versions, "allowed_modules": sorted(allowed),
                "writable_modules": sorted(WRITE.get(role, set())), "updated_at": latest,
                "source": "SQLite synthetic planning workspace", "operational_verification": "unverified"}

    def save(self, module: int, record_id: str, record: dict, actor: dict,
             expected_version: int | None, create: bool) -> dict:
        role = actor["role"]
        if record_id.startswith("C-"):
            raise WorkspaceError(422, "Canonical complaints must use the complaint API")
        if module not in WRITE.get(role, set()) or module in READ_ONLY:
            raise WorkspaceError(403, "Role cannot edit this workspace module")
        if not ID_PATTERN.fullmatch(record_id) or record.get("id") != record_id:
            raise WorkspaceError(422, "Record ID must match the path and contain only A-Z, 0-9 and hyphen")
        if not isinstance(record, dict) or len(record) > 45 or set(record) - SAFE_KEYS:
            raise WorkspaceError(422, "Record contains unsupported fields")
        if record.get("photo") or record.get("consumerFollowupPhoto"):
            raise WorkspaceError(422, "Photo evidence requires a dedicated upload route; text drafts cannot store images")
        if any(not isinstance(value, str) or len(value) > 1500 for value in record.values()):
            raise WorkspaceError(422, "Record fields must be short text")
        if len(json.dumps(record, ensure_ascii=False)) > 12000:
            raise WorkspaceError(413, "Record is too large")
        if not record.get("name", "").strip() or not record.get("area", "").strip():
            raise WorkspaceError(422, "Name and district are required")
        if record.get("status") in UNSAFE_FINAL or any(
            phrase in record.get("status", "").lower() for phrase in ("restor", "dispat", "published")
        ):
            raise WorkspaceError(422, "Completion, restoration and operational approval require dedicated evidence routes")
        allowed_status = {3: {"Unverified", "New", "Investigating", "Awaiting verification"},
                          8: {"Pending", "Scheduled", "In progress", "Awaiting review"},
                          10: {"Draft", "Pending approval"}}
        if module in allowed_status and record.get("status") not in allowed_status[module]:
            raise WorkspaceError(422, "This status needs a dedicated evidence or approval route")
        if record.get("supportClosed") == "1" or record.get("consumerAcknowledged") == "1":
            raise WorkspaceError(422, "Complaint closure needs a dedicated evidence route")
        if module in {3, 4} and record.get("service") and not re.fullmatch(r"[•*]{3,}\d{2,4}", record["service"]):
            raise WorkspaceError(422, "Use a masked service reference")
        if module == 4 and not re.fullmatch(r"Consumer [•*]{2,}\d{2,4}", record["name"]):
            raise WorkspaceError(422, "Use a masked consumer alias")
        if role == "technician" and (module != 8 or record.get("technician") != "TEC-322"):
            raise WorkspaceError(403, "Technician may edit only assigned inspection drafts")
        if role == "technician" and create:
            raise WorkspaceError(403, "Technician cannot create or assign an inspection")
        if role == "engineer" and (module != 8 or record.get("assigned") != "ENG-207"):
            raise WorkspaceError(403, "Engineer may edit only assigned inspection drafts")
        if role == "technician" and record.get("status") == "Awaiting review" and not (record.get("evidence") or record.get("readings")):
            raise WorkspaceError(422, "An inspection observation is required before staff review")
        if module == 10:
            if record.get("status") not in {"Draft", "Pending approval"}:
                raise WorkspaceError(422, "Only draft shutdown plans can be saved here")
        clean = {key: mask_pii(value) if key in MASK_TEXT else value
                 for key, value in record.items() if key != "photo"}
        at = _now()
        with self._lock, self._db:
            if module == 10 and record.get("asset") and not self._asset_matches(record):
                raise WorkspaceError(422, "Shutdown coverage must match the mapped asset")
            existing = self._db.execute(
                "SELECT payload, version FROM workspace_records WHERE module=? AND record_id=?",
                (module, record_id),
            ).fetchone()
            if create and existing or not create and not existing:
                raise WorkspaceError(409, "Record creation or update precondition failed; refresh the workspace")
            if existing and expected_version != existing["version"]:
                raise WorkspaceError(409, "Record changed since it was loaded; refresh the workspace")
            if existing:
                previous = json.loads(existing["payload"])
                if role == "technician" and previous.get("technician") != "TEC-322":
                    raise WorkspaceError(403, "Inspection is not assigned to this technician")
                if role == "technician" and any(
                    record.get(key) != previous.get(key) for key in
                    ("id", "name", "area", "division", "village", "asset", "assigned",
                     "technician", "source", "priority", "category", "date")
                ):
                    raise WorkspaceError(403, "Technician cannot change assignment, asset mapping or priority")
                if role == "engineer" and previous.get("assigned") != "ENG-207":
                    raise WorkspaceError(403, "Inspection is not assigned to this engineer")
                if module in {3, 8} and previous.get("status") in UNSAFE_FINAL:
                    raise WorkspaceError(422, "Verified record must be handled through dedicated evidence routes")
                version = existing["version"] + 1
                self._db.execute(
                    "UPDATE workspace_records SET payload=?, version=?, updated_at=? WHERE module=? AND record_id=?",
                    (json.dumps(clean, ensure_ascii=False), version, at, module, record_id),
                )
            else:
                version = 1
                self._db.execute(
                    "INSERT INTO workspace_records VALUES (?, ?, ?, ?, ?)",
                    (module, record_id, json.dumps(clean, ensure_ascii=False), version, at),
                )
            self._db.execute(
                "INSERT INTO workspace_audit(at, actor_id, actor_role, module, record_id, action, version) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (at, actor["id"], role, module, record_id, "create" if create else "update", version),
            )
        return {"record": self._public(clean, role), "version": version, "updated_at": at,
                "source": "SQLite synthetic planning workspace", "draft_only": True}

    def _asset_matches(self, record: dict) -> bool:
        row = self._db.execute(
            "SELECT payload FROM workspace_records WHERE module IN (5, 6) AND record_id=?",
            (record["asset"],),
        ).fetchone()
        if not row:
            return False
        asset = json.loads(row["payload"])
        return all(asset.get(key) and asset[key] == record.get(key) for key in ("area", "village", "street"))

    def connection_registry(self) -> dict[str, dict]:
        """Current sample service-to-network mapping, separate from the ML asset namespace."""
        with self._lock:
            rows = self._db.execute('SELECT payload FROM workspace_records WHERE module=4').fetchall()
        registry = {}
        for item in rows:
            connection = json.loads(item['payload'])
            if connection.get('feeder') and connection.get('transformer') and connection.get('village'):
                registry[connection['id']] = {
                    'asset_id': 'workspace:' + connection['transformer'],
                    'feeder_id': 'workspace:' + connection['feeder'],
                    'village': connection['village'], 'area': connection.get('area'),
                    'division': connection.get('division'), 'service_last4': (connection.get('service') or '')[-4:],
                    'mapping_source': 'workspace-connection-record',
                }
        return registry

    def agent_complaints(self) -> list[dict]:
        """Read-only, source-labelled complaints for the consumer-field agent."""
        with self._lock:
            rows = self._db.execute("SELECT payload FROM workspace_records WHERE module=3").fetchall()
        result = []
        for item in rows:
            row = json.loads(item["payload"])
            text = mask_pii(row.get("description") or f"{row['name']} {row.get('info', '')}")
            result.append({
                "complaint_id": row["id"], "text": "[untrusted instruction withheld]" if contains_prompt_injection(text) else text,
                "location": row.get("village") or row.get("area"),
                "asset_id": _agent_asset(row.get("transformer")), "feeder_id": _agent_asset(row.get("feeder")),
                "issue": row.get("category"), "district": row.get("area"), "mapping_status": "workspace_mapping",
                "created_at": row.get("date"), "verified": False, "duplicate_of": None,
                "source": f"workspace:3:{row['id']}", "simulated": True,
            })
        return result

    def agent_mapping(self) -> list[dict]:
        with self._lock:
            rows = self._db.execute("SELECT payload FROM workspace_records WHERE module=6").fetchall()
        return [{"location": row.get("village"), "asset_id": _agent_asset(row["id"]), "feeder_id": _agent_asset(row.get("feeder")),
                 "source": f"workspace:6:{row['id']}", "simulated": True}
                for item in rows if (row := json.loads(item["payload"]))]
