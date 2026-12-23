"""Local operational records, authentication and server-side authorization.

This module intentionally keeps the operational demo store separate from the
synthetic ML database and the RAG document store.  It is suitable for a local
host and makes every mutating operation auditable; it is not a replacement for
an enterprise identity provider or a production database.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .database.schema import apply_schema
from .safety import mask_pii, safety_review
from .matching import complaint_matches


ROLES = {"admin", "manager", "engineer", "technician", "support", "consumer"}
SESSION_COOKIE = "gridsense_session"
CSRF_COOKIE = "gridsense_csrf"
SESSION_TTL_HOURS = 8


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _password_hash(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 210_000)
    return f"pbkdf2_sha256$210000${salt.hex()}${digest.hex()}"


def _check_password(password: str, encoded: str) -> bool:
    try:
        algorithm, rounds, salt_hex, digest_hex = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256" or int(rounds) < 100_000:
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(rounds)
        )
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (TypeError, ValueError):
        return False


def _masked_name(value: str) -> str:
    clean = " ".join(str(value or "").split())
    if not clean:
        return "Masked user"
    return clean[0] + "•••"


class AuthService:
    """Local users and opaque server-side sessions.

    ``GRID_SENSE_USERS_JSON`` may contain objects with ``username``, ``role``,
    ``display_name`` and either ``password`` (hashed on startup) or
    ``password_hash``.  When it is absent, deliberately obvious local-only
    accounts are created with ``GRID_SENSE_LOCAL_PASSWORD`` (default:
    ``grid-sense-local``).  Deployments should always provide the JSON setting
    with pre-hashed passwords.
    """

    def __init__(self, *, email_verification_required: bool = False) -> None:
        self._lock = threading.RLock()
        self.email_verification_required = email_verification_required
        self.users: dict[str, dict[str, Any]] = self._load_users()
        self.sessions: dict[str, tuple[str, datetime]] = {}
        self.failed_attempts: dict[tuple[str, str], list[datetime]] = {}
        self._session_db = self._open_session_db()
        if self._session_db:
            for username, user_id, display_name, email, password_hash in self._session_db.execute(
                'SELECT username,user_id,display_name,email,password_hash FROM registered_users'
            ):
                # Configured staff identities always take precedence over signup.
                self.users.setdefault(username, {'id':user_id,'username':username,'role':'consumer',
                    'display_name':display_name,'email':email,'password_hash':password_hash,'status':'active'})
        if os.getenv('GRID_SENSE_DEMO_ACCOUNTS') == '1':
            for role in sorted(ROLES):
                name = 'demo-' + role
                self.users.setdefault(name, {'id':'DEMO-'+role,'username':name,'role':role,
                    'display_name':'Demo '+role.title(),'email':'','password_hash':_password_hash('grid-sense-demo'),
                    'status':'active','demo':True})
        if self._session_db:
            deleted = {row[0] for row in self._session_db.execute('SELECT username FROM deleted_accounts')}
            self.users = {name: user for name, user in self.users.items() if name not in deleted}

    def _is_deleted(self, user: dict) -> bool:
        return bool(self._session_db and self._session_db.execute(
            'SELECT 1 FROM deleted_accounts WHERE user_id=? OR username=?',
            (user['id'], user['username']),
        ).fetchone())

    def register(self, username: str, password: str, display_name: str, email: str) -> dict:
        if not self._session_db:
            raise RuntimeError('Registration requires persistent account storage')
        username = username.strip().lower()
        with self._lock:
            reserved = username in ROLES or username.startswith(('demo-', 'usr-', 'admin'))
            deleted = self._session_db.execute('SELECT 1 FROM deleted_accounts WHERE username=?',(username,)).fetchone()
            if reserved or username in self.users or deleted:
                raise ValueError('Username is unavailable. Choose another one.')
            user = {'id':'REG-'+secrets.token_hex(16),'username':username,'role':'consumer',
                    'display_name':display_name.strip(),'email':email.strip(),
                    'password_hash':_password_hash(password),'status':'active'}
            try:
                with self._session_db:
                    self._session_db.execute('INSERT INTO registered_users VALUES (?,?,?,?,?,?)',
                        (username,user['id'],user['display_name'],user['email'],user['password_hash'],now_iso()))
            except sqlite3.IntegrityError:
                raise ValueError('Username is unavailable. Choose another one.') from None
            self.users[username] = user
            return self.profile(user)

    def delete_account(self, user_id: str, password: str) -> bool:
        """Delete this login and revoke its sessions; retain operational evidence."""
        with self._lock:
            user = next((u for u in self.users.values() if u['id'] == user_id), None)
            if not user or user['status'] != 'active' or self._is_deleted(user) or not _check_password(password, user['password_hash']):
                return False
            if self._session_db:
                with self._session_db:
                    self._session_db.execute('INSERT INTO deleted_accounts VALUES (?, ?, ?)', (user_id, user['username'], now_iso()))
                    self._session_db.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
                    self._session_db.execute('DELETE FROM registered_users WHERE user_id=?', (user_id,))
            self.sessions = {token: entry for token, entry in self.sessions.items() if entry[0] != user_id}
            del self.users[user['username']]
            return True

    def _open_session_db(self) -> sqlite3.Connection | None:
        configured = os.getenv("GRID_SENSE_SESSION_DB")
        if not configured:
            return None
        path = Path(configured)
        path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(path, check_same_thread=False)
        apply_schema(db, "sessions")
        db.commit()
        return db

    def _token_hash(self, token: str) -> str:
        # Sessions created by password-only sign-in are invalid when email verification is enabled.
        key = 'email-verified:' + token if self.email_verification_required else token
        return hashlib.sha256(key.encode()).hexdigest()

    def rate_limited(self, username: str, client_key: str) -> bool:
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=1)
        key = (str(username or "").strip().lower(), client_key)
        with self._lock:
            attempts = [at for at in self.failed_attempts.get(key, []) if at > cutoff]
            self.failed_attempts[key] = attempts
            return len(attempts) >= 5

    def record_failure(self, username: str, client_key: str) -> None:
        key = (str(username or "").strip().lower(), client_key)
        with self._lock:
            self.failed_attempts.setdefault(key, []).append(datetime.now(timezone.utc))

    def record_success(self, username: str, client_key: str) -> None:
        with self._lock:
            self.failed_attempts.pop((str(username or "").strip().lower(), client_key), None)

    def _load_users(self) -> dict[str, dict[str, Any]]:
        raw = os.getenv("GRID_SENSE_USERS_JSON")
        if raw:
            try:
                configured = json.loads(raw)
            except json.JSONDecodeError as exc:
                raise RuntimeError("GRID_SENSE_USERS_JSON must be valid JSON") from exc
        else:
            password = os.getenv("GRID_SENSE_LOCAL_PASSWORD", "grid-sense-local")
            configured = [
                {"username": role, "role": role, "display_name": role.title(), "password": password}
                for role in sorted(ROLES)
            ]
        users: dict[str, dict[str, Any]] = {}
        for item in configured:
            username = str(item.get("username", "")).strip().lower()
            role = str(item.get("role", "")).strip().lower()
            if not username or role not in ROLES:
                raise RuntimeError("Each local user needs a username and supported role")
            password_hash = item.get("password_hash")
            if not password_hash:
                password = item.get("password")
                if not isinstance(password, str) or len(password) < 8:
                    raise RuntimeError("Local passwords must be at least 8 characters")
                password_hash = _password_hash(password)
            email = str(item.get('email') or '').strip()
            status = str(item.get('status') or 'active')
            if self.email_verification_required and status == 'active':
                if len(email) > 254 or not re.fullmatch(r'[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+', email):
                    raise RuntimeError(f'Email verification requires a valid email for account {username}')
            users[username] = {
                "id": str(item.get("id") or f"USR-{username}"),
                "username": username,
                "display_name": str(item.get("display_name") or username),
                "role": role,
                "status": status,
                "email": email,
                "password_hash": password_hash,
            }
        return users

    def authenticate(self, username: str, password: str) -> dict[str, Any] | None:
        key = str(username or "").strip().lower()
        with self._lock:
            user = self.users.get(key)
            if not user or user["status"] != "active" or self._is_deleted(user) or not _check_password(password, user["password_hash"]):
                return None
            return deepcopy(user)

    def create_session(self, user: dict[str, Any]) -> tuple[str, datetime]:
        token = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(hours=SESSION_TTL_HOURS)
        with self._lock:
            current = self.users.get(user['username'])
            if not current or current['status'] != 'active' or self._is_deleted(current):
                raise ValueError('Account is not active')
            self.sessions[token] = (user["id"], expires)
            if self._session_db:
                self._session_db.execute(
                    "INSERT OR REPLACE INTO sessions VALUES (?, ?, ?)",
                    (self._token_hash(token), user["id"], expires.isoformat()),
                )
                self._session_db.commit()
        return token, expires

    def resolve(self, token: str | None) -> dict[str, Any] | None:
        if not token:
            return None
        with self._lock:
            session = self.sessions.get(token)
            if not session and self._session_db:
                row = self._session_db.execute(
                    "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?",
                    (self._token_hash(token),),
                ).fetchone()
                if row:
                    try:
                        session = (row[0], datetime.fromisoformat(row[1]))
                        self.sessions[token] = session
                    except ValueError:
                        session = None
            if not session:
                return None
            user_id, expires = session
            if expires <= datetime.now(timezone.utc):
                self.sessions.pop(token, None)
                if self._session_db:
                    self._session_db.execute("DELETE FROM sessions WHERE token_hash = ?", (self._token_hash(token),))
                    self._session_db.commit()
                return None
            return next((deepcopy(u) for u in self.users.values() if u["id"] == user_id and u['status'] == 'active' and not self._is_deleted(u)), None)

    def revoke(self, token: str | None) -> None:
        if token:
            with self._lock:
                self.sessions.pop(token, None)
                if self._session_db:
                    self._session_db.execute("DELETE FROM sessions WHERE token_hash = ?", (self._token_hash(token),))
                    self._session_db.commit()

    @staticmethod
    def profile(user: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": user["id"],
            "username": user["username"],
            "masked_name": _masked_name(user["display_name"]),
            "role": user["role"],
            "status": user["status"],
        }

    def public_users(self) -> list[dict[str, Any]]:
        return [
            {
                "id": user["id"],
                "masked_name": _masked_name(user["display_name"]),
                "role": user["role"],
                "status": user["status"],
            }
            for user in sorted(self.users.values(), key=lambda item: item["id"])
        ]


class OperationsStore:
    """Thread-safe, masked local records for the operations contract."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.service_registry: dict[str, dict[str, Any]] = {}
        created = now_iso()
        self.complaints: dict[str, dict[str, Any]] = {
            "C-101": self._complaint("C-101", "consumer", "Low voltage", "Village A", "Market road", "Market", "T-04", "F-12", "Low voltage near market", "0101", "High", created),
            "C-102": self._complaint("C-102", "consumer", "Low voltage", "Village A", "Market road", "Market", "T-04", "F-12", "కరెంట్ వోల్టేజ్ తక్కువ market", "0102", "High", created),
            "C-103": self._complaint("C-103", "consumer", "Low voltage", "Village C", "Market road", "Market", "T-09", "F-08", "Low voltage near market", "0103", "Medium", created),
        }
        self.tasks: dict[str, dict[str, Any]] = {
            "INS-F12": {
                "id": "INS-F12", "title": "Inspect T-04 and validate mapping", "asset": "T-04",
                "location": "Village A · Market", "urgency": "High", "skills": "Distribution transformer inspection",
                "status": "Proposed — not assigned", "assignee_id": "USR-technician", "assignee_masked": "T•••",
                "evidence": "Predicted F-12 overload, repeated T-04 alerts, low-voltage complaints. Field note names T-09 instead.",
                "verification": "unverified", "synthetic": True, "verified_at": None, "history": [],
                "critical_service": False, "interruption_duration_minutes": 0, "duration_verified": False, "crew_availability": "unknown", "priority_score": 72, "source": "synthetic-operations-fixture",
            },
            "INS-HOSP-01": {
                "id": "INS-HOSP-01", "title": "Verify hospital supply sample S-01-001", "asset": "T-04",
                "location": "Village A · District hospital", "urgency": "Critical", "skills": "Critical-service verification",
                "status": "Proposed — not assigned", "assignee_id": "USR-engineer", "assignee_masked": "E•••",
                "evidence": "Critical-service sample S-01-001 requires authorised field verification; interruption duration is unknown.",
                "verification": "unverified", "synthetic": True, "verified_at": None, "history": [],
                "critical_service": True, "interruption_duration_minutes": None, "duration_verified": False, "crew_availability": "unknown", "priority_score": 100, "source": "synthetic-operations-fixture",
            },
            "INS-LONG-02": {
                "id": "INS-LONG-02", "title": "Verify extended interruption report", "asset": "T-03",
                "location": "Village B · Market road", "urgency": "High", "skills": "Interruption-duration verification",
                "status": "Proposed — not assigned", "assignee_id": "USR-manager", "assignee_masked": "M•••",
                "evidence": "Reported interruption duration is 1,440 minutes; duration evidence requires staff verification.",
                "verification": "unverified", "synthetic": True, "verified_at": None, "history": [],
                "critical_service": False, "interruption_duration_minutes": 1440, "duration_verified": True, "crew_availability": "unknown", "priority_score": 86, "source": "synthetic-operations-fixture",
            }
        }
        self.reviews: dict[str, dict[str, Any]] = {
            "REV-F12": {
                "id": "REV-F12", "title": "Proposed T-04 inspection", "impact": "1,850 connected consumers on F-12 (affected count unknown)",
                "status": "Review required", "evidence": "108% next-evening forecast vs 100% capacity, repeated T-04 alerts and contradictory field note",
                "verification": "unverified", "synthetic": True, "verified_at": None, "decision": None, "source": "synthetic-operations-fixture",
            }
        }
        self.audit: list[dict[str, Any]] = []
        self._next_complaint = 104
        self._next_review = 1
        self.db_path = os.getenv("GRID_SENSE_OPERATIONS_DB")
        self._db = self._open_state_db(self.db_path)
        self._load_or_seed_state()

    @staticmethod
    def _open_state_db(configured: str | None) -> sqlite3.Connection | None:
        if not configured:
            return None
        path = Path(configured)
        path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(path, check_same_thread=False)
        apply_schema(db, "operations")
        db.commit()
        return db

    def _state_payload(self) -> dict[str, Any]:
        return {
            "complaints": self.complaints, "tasks": self.tasks, "reviews": self.reviews,
            "audit": self.audit, "next_complaint": self._next_complaint, "next_review": self._next_review,
        }

    def _persist_locked(self) -> None:
        if not self._db:
            return
        self._db.execute(
            "INSERT OR REPLACE INTO operations_state VALUES (1, ?, ?)",
            (json.dumps(self._state_payload(), ensure_ascii=False, separators=(",", ":")), now_iso()),
        )
        self._db.commit()

    def _load_or_seed_state(self) -> None:
        if not self._db:
            return
        row = self._db.execute("SELECT payload FROM operations_state WHERE id = 1").fetchone()
        if not row:
            self._persist_locked()
            return
        try:
            payload = json.loads(row[0])
            if not all(key in payload for key in ("complaints", "tasks", "reviews", "audit")):
                raise ValueError("incomplete state")
            self.complaints = payload["complaints"]
            self.tasks = payload["tasks"]
            self.reviews = payload["reviews"]
            self.audit = payload["audit"]
            self._next_complaint = int(payload.get("next_complaint", 104))
            self._next_review = int(payload.get("next_review", 1))
        except (TypeError, ValueError, json.JSONDecodeError) as exc:
            raise RuntimeError("GRID_SENSE_OPERATIONS_DB contains invalid state") from exc

    @staticmethod
    def _complaint(reference: str, owner_id: str, kind: str, village: str, street: str, landmark: str, asset: str, feeder: str, description: str, last4: str, priority: str, created: str) -> dict[str, Any]:
        return {
            "id": reference, "reference": reference, "owner_id": owner_id, "type": kind,
            "masked_name": "M•••", "service_last4": last4, "village": village, "street": street,
            "landmark": landmark, "location": village, "asset": asset, "feeder": feeder,
            "description": description, "status": "Pending confirmation", "priority": priority,
            "verification": "unverified", "confirmation_source": None, "verified_at": None,
            "created_at": created, "updated_at": created, "synthetic": True,
            "evidence_refs": ["OPS-001"], "field_evidence": "Field evidence is unverified.", "source": "synthetic-operations-fixture",
        }

    @staticmethod
    def public(record: dict[str, Any]) -> dict[str, Any]:
        result = deepcopy(record)
        result.pop("owner_id", None)
        result.pop("service_number", None)
        return result

    @staticmethod
    def consumer_view(record: dict[str, Any]) -> dict[str, Any]:
        result = OperationsStore.public(record)
        journey = result.get('journey')
        if journey:
            result['journey'] = {key: journey.get(key) for key in ('stage','version','approved_at')}
            result['journey']['events'] = [{key: event[key] for key in ('at','stage')} for event in journey['events']]
            result['journey']['approved_update'] = journey.get('draft') if journey['stage']=='completion_approved' else None
        return result

    def add_audit(self, actor: dict[str, Any], action: str, outcome: str, target: str | None = None, details: dict[str, Any] | None = None) -> dict[str, Any]:
        event = {"at": now_iso(), "actor_id": actor["id"], "actor_role": actor["role"], "action": action, "outcome": outcome, "target": target, "details": details or {}}
        with self._lock:
            self.audit.append(event)
            self._persist_locked()
        return deepcopy(event)

    def list_complaints(self, query: str = "", owner_id: str | None = None) -> list[dict[str, Any]]:
        needle = str(query or "").strip().lower()
        with self._lock:
            rows = list(self.complaints.values())
        if owner_id:
            rows = [row for row in rows if row["owner_id"] == owner_id]
        if needle:
            literal = [row for row in rows if needle in " ".join(str(row.get(key, "")) for key in ("id", "type", "village", "street", "landmark", "asset", "feeder", "description", "service_last4")).lower()]
            if len(needle) >= 5:
                matches = complaint_matches(needle, ({"text": row["description"], "complaint_id": row["id"]} for row in rows), limit=50)
                ids = {row['id'] for row in literal} | {m["complaint_id"] for m in matches if m["similarity_score"] >= 0.28}
                rows = [row for row in rows if row["id"] in ids]
            else:
                rows = literal
        return [self.consumer_view(row) if owner_id else self.public(row) for row in rows]

    def get_complaint(self, reference: str) -> dict[str, Any] | None:
        with self._lock:
            row = self.complaints.get(reference)
            return self.public(row) if row else None

    def create_complaint(self, actor: dict[str, Any], payload: dict[str, Any], route=None) -> dict[str, Any]:
        with self._lock:
            reference = f"C-{self._next_complaint}"
            self._next_complaint += 1
            location = payload["location"]
            village = location.split("·", 1)[0].strip()
            mapping = {"village a": ("T-04", "F-12"), "village b": ("T-03", "F-12"), "village c": ("T-09", "F-08")}
            service_id = (payload.get("service_number") or "").strip()
            service = self.service_registry.get(service_id) if service_id else None
            if service:
                asset, feeder = service["asset_id"], service["feeder_id"]
                mapping_status = "service_match" if service["village"].casefold() == village.casefold() else "location_conflict"
            elif service_id:
                asset, feeder, mapping_status = None, None, "service_not_found"
            else:
                asset, feeder = mapping.get(village.casefold(), (None, None))
                mapping_status = "area_provisional" if asset else "unmapped"
            priority = "High" if payload["type"].casefold() in {"power cut", "equipment damage", "damaged supply equipment"} else "Medium"
            created = now_iso()
            owner_id = actor["id"] if actor["role"] == "consumer" else "USR-other"
            row = self._complaint(reference, owner_id, payload["type"], village, mask_pii(location), "Not supplied", asset, feeder, mask_pii(payload["description"]), (service or {}).get('service_last4') or service_id[-4:], priority, created)
            row.update({"masked_name": _masked_name(actor.get("display_name", "consumer")) if actor["role"] == "consumer" else "C•••", "synthetic": False, "evidence_refs": [], "field_evidence": "No field evidence supplied.", "source": "consumer-submission" if actor["role"] == "consumer" else "staff-registration", "connection_id": service_id if service and service_id.startswith('CON-') else None, "area": service.get('area') if service else None, "division": service.get('division') if service else None, "mapping_status": mapping_status, "mapping_source": service.get('mapping_source') if service else "area-fixture" if asset else None, "mapping_review_required": mapping_status != "service_match"})
            row['journey'] = {'stage': 'staff_review', 'version': 1,
                              'events': [{'at': created, 'stage': 'staff_review', 'actor': actor['role'], 'note': 'Complaint received in staff queue.'}],
                              'photos': [], 'draft': None, 'assignee_id': None, 'recommendation': None}
            if route:
                route(row)
            self.complaints[reference] = row
            self._persist_locked()
        return self.public(row)

    def add_consumer_followup(self, reference: str, actor: dict[str, Any], kind: str, note: str) -> dict[str, Any] | None:
        with self._lock:
            row = self.complaints.get(reference)
            if not row:
                return None
            if row["owner_id"] != actor["id"]:
                raise PermissionError("Complaint does not belong to this consumer")
            at = now_iso()
            row.setdefault("consumer_followups", []).append({"kind": kind, "note": mask_pii(note), "at": at})
            row["updated_at"] = at
            self._persist_locked()
            return self.consumer_view(row)

    def create_escalation(self, actor: dict[str, Any], complaint: dict[str, Any], draft: str) -> dict[str, Any]:
        with self._lock:
            review_id = f"REV-{self._next_review:03d}"
            self._next_review += 1
            created = now_iso()
            review = {
                "id": review_id, "title": f"Complaint escalation {complaint['id']}",
                "impact": "Affected service count unknown; verification required", "status": "Review required",
                "evidence": mask_pii(draft), "verification": "unverified", "verified_at": None,
                "synthetic": False, "decision": None, "complaint_id": complaint["id"], "created_at": created,
                "draft": mask_pii(draft), "sent": False, "public_message_sent": False, "source": "support-escalation-draft",
            }
            self.reviews[review_id] = review
            self._persist_locked()
        return self.public(review)

    def list_tasks(self, assignee_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            rows = list(self.tasks.values())
        if assignee_id:
            rows = [row for row in rows if row.get("assignee_id") == assignee_id]
        return [self.public(row) for row in rows]

    def task_assignee(self, task_id: str) -> str | None:
        with self._lock:
            task = self.tasks.get(task_id)
            return task.get("assignee_id") if task else None

    def add_note(self, task_id: str, actor: dict[str, Any], note: str) -> dict[str, Any] | None:
        with self._lock:
            task = self.tasks.get(task_id)
            if not task:
                return None
            task.setdefault("history", []).append({"at": now_iso(), "actor_id": actor["id"], "status": task["status"], "note": mask_pii(note), "verification": "observation", "confirmation": False})
            task["updated_at"] = now_iso()
            self._persist_locked()
            return self.public(task)

    def update_task_status(self, task_id: str, actor: dict[str, Any], status: str) -> dict[str, Any] | None:
        with self._lock:
            task = self.tasks.get(task_id)
            if not task:
                return None
            task["status"] = status
            task["updated_at"] = now_iso()
            task.setdefault("history", []).append({"at": task["updated_at"], "actor_id": actor["id"], "status": status, "note": "Status observation recorded.", "verification": "observation", "confirmation": False})
            self._persist_locked()
            return self.public(task)

    def list_reviews(self) -> list[dict[str, Any]]:
        with self._lock:
            return [self.public(row) for row in self.reviews.values()]

    def decide_review(self, review_id: str, actor: dict[str, Any], decision: str) -> dict[str, Any] | None:
        with self._lock:
            review = self.reviews.get(review_id)
            if not review:
                return None
            status = {"request_evidence": "Evidence requested", "approve_review": "Approved for authorised follow-up", "reject_review": "Closed — not approved"}[decision]
            review.update({"status": status, "decision": decision, "decided_at": now_iso(), "decided_by": actor["id"], "operational_action_performed": False, "public_message_sent": False})
            self._persist_locked()
            return self.public(review)

    def confirm_complaint(self, complaint_id: str, actor: dict[str, Any], state: str, source: str, evidence_refs: list[str]) -> dict[str, Any] | None:
        with self._lock:
            complaint = self.complaints.get(complaint_id)
            if not complaint:
                return None
            status = {"authorized_confirmed": "Confirmed service state", "confirmed_outage": "Confirmed outage", "confirmed_restoration": "Supply restored"}[state]
            verified_at = now_iso()
            complaint.update({
                "status": status, "verification": "authorized_confirmed", "confirmation_state": state,
                "confirmation_source": mask_pii(source), "verified_at": verified_at,
                "evidence_refs": sorted(set(complaint.get("evidence_refs", [])) | set(evidence_refs)),
                "updated_at": verified_at,
            })
            complaint.setdefault("confirmation_history", []).append({"at": verified_at, "actor_id": actor["id"], "state": state, "source": mask_pii(source), "evidence_refs": evidence_refs})
            self._persist_locked()
            return self.public(complaint)

    def confirm_task(self, task_id: str, actor: dict[str, Any], state: str, source: str, evidence_refs: list[str]) -> dict[str, Any] | None:
        with self._lock:
            task = self.tasks.get(task_id)
            if not task:
                return None
            verified_at = now_iso()
            task.update({"verification": "authorized_confirmed", "confirmation_state": state, "confirmation_source": mask_pii(source), "verified_at": verified_at, "evidence_refs": evidence_refs, "updated_at": verified_at})
            task.setdefault("history", []).append({"at": verified_at, "actor_id": actor["id"], "status": task["status"], "note": "Authorised evidence confirmation recorded.", "verification": "authorized_confirmed", "confirmation": True, "evidence_refs": evidence_refs})
            self._persist_locked()
            return self.public(task)

    def priority_tasks(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = list(self.tasks.values())
        urgency_rank = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
        rows.sort(key=lambda row: (bool(row.get("critical_service")), urgency_rank.get(row.get("urgency"), 0), row.get("interruption_duration_minutes") if row.get("duration_verified") else -1, row.get("priority_score", 0)), reverse=True)
        return [self.public(row) for row in rows]

    def network_assets(self) -> list[dict[str, Any]]:
        return [
            {"id": "F-12", "name": "Market district feeder", "type": "Feeder", "capacity_pct": 100, "current_pct": None, "risk": "High", "verification": "synthetic", "consumers": 1850},
            {"id": "T-04", "name": "Village A distribution transformer", "type": "Transformer", "feeder": "F-12", "risk": "Unknown", "verification": "synthetic"},
            {"id": "T-09", "name": "Village C transformer", "type": "Transformer", "feeder": "F-08", "risk": "Unknown", "verification": "synthetic"},
        ]


def role_to_ai(role: str) -> str:
    return {"admin": "admin", "manager": "planner", "engineer": "operator", "technician": "field_coordinator", "support": "staff", "consumer": "consumer"}.get(role, "consumer")


def draft_is_safe(text: str) -> tuple[str, list[str]]:
    masked = mask_pii(text)
    unsafe, reasons = safety_review(masked)
    return masked, reasons if unsafe else []
