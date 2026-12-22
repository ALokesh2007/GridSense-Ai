"""Durable case runs, live handoffs, change detection and resumable events.

One worker per application host. Each run reads a locked consistent snapshot of
operations, workspace and RAG. Source fingerprints recover missed notifications
and restart gaps; versions fence approvals against later evidence changes.
"""
from __future__ import annotations
import hashlib
import json
import logging
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

from langgraph.graph import END, START, StateGraph

from .state import RequestState
from ..provider import OptionalProvider
from ..agents.agent_tools import RestrictedToolRegistry

def build_graph(retrieve, demand, field):
    graph = StateGraph(RequestState)
    graph.add_node('central_rag', retrieve)
    graph.add_node('demand_network', demand)
    graph.add_node('consumer_field', field)
    graph.add_edge(START, 'central_rag')
    graph.add_conditional_edges(
        'central_rag',
        lambda state: state['route'][0] if state['route'] else END,
        ['demand_network', 'consumer_field', END],
    )
    graph.add_conditional_edges(
        'demand_network',
        lambda state: 'consumer_field' if 'consumer_field' in state['route'] else END,
        ['consumer_field', END],
    )
    graph.add_edge('consumer_field', END)
    return graph.compile()


logger = logging.getLogger(__name__)


def now():
    return datetime.now(timezone.utc).isoformat()


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)


class CaseWorkflow:
    def __init__(self, engine, operations, workspace, rag):
        self.engine, self.operations, self.workspace, self.rag = engine, operations, workspace, rag
        configured = os.getenv('GRID_SENSE_WORKFLOW_DB')
        if not configured and operations.db_path:
            configured = str(Path(operations.db_path).with_name('workflow.sqlite'))
        self.path = configured or ':memory:'
        if self.path != ':memory:':
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path, check_same_thread=False, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        self.source_lock = threading.RLock()
        self.stop = threading.Event()
        self.wake = threading.Event()
        self.thread = None
        self.db.execute('PRAGMA busy_timeout=10000')
        if self.path != ':memory:':
            self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''
          CREATE TABLE IF NOT EXISTS live_cases (
            id TEXT PRIMARY KEY, question TEXT NOT NULL, asset_id TEXT NOT NULL,
            created_by TEXT NOT NULL, created_at TEXT NOT NULL, generation INTEGER NOT NULL DEFAULT 0,
            fingerprint TEXT, status TEXT NOT NULL, result TEXT, updated_at TEXT NOT NULL,
            review_decision TEXT, reviewed_generation INTEGER);
          CREATE TABLE IF NOT EXISTS case_runs (
            id TEXT PRIMARY KEY, case_id TEXT NOT NULL, generation INTEGER NOT NULL,
            fingerprint TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL,
            finished_at TEXT, result TEXT, UNIQUE(case_id,generation));
          CREATE TABLE IF NOT EXISTS case_events (
            sequence INTEGER PRIMARY KEY AUTOINCREMENT, case_id TEXT NOT NULL,
            run_id TEXT, at TEXT NOT NULL, kind TEXT NOT NULL, sender TEXT NOT NULL,
            recipient TEXT NOT NULL, payload TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS case_event_cursor ON case_events(case_id, sequence);
        ''')
        # A killed process cannot leave a run falsely running or approved.
        with self.db:
            self.db.execute("UPDATE case_runs SET status='interrupted', finished_at=? WHERE status='running'", (now(),))
            self.db.execute("UPDATE live_cases SET fingerprint=NULL, status='queued', review_decision=NULL WHERE status='running'")

    def start(self):
        with self.lock:
            if self.thread and self.thread.is_alive():
                return
            self.stop.clear()
            self.thread = threading.Thread(target=self._loop, name='gridsense-case-worker', daemon=True)
            self.thread.start()

    def close(self):
        self.stop.set()
        self.wake.set()
        if self.thread:
            self.thread.join(timeout=5)

    def notify(self):
        self.wake.set()

    def create(self, question, asset_id, actor):
        case_id = 'CASE-' + uuid.uuid4().hex[:16]
        at = now()
        with self.lock, self.db:
            self.db.execute('INSERT INTO live_cases(id,question,asset_id,created_by,created_at,status,updated_at) VALUES (?,?,?,?,?,?,?)',
                            (case_id, question, asset_id, actor['id'], at, 'queued', at))
        self.event(case_id, None, 'case.created', 'staff', 'central_rag', {'asset_id': asset_id})
        self.notify()
        return self.get(case_id)

    def event(self, case_id, run_id, kind, sender, recipient, payload):
        with self.lock, self.db:
            self.db.execute('INSERT INTO case_events(case_id,run_id,at,kind,sender,recipient,payload) VALUES (?,?,?,?,?,?,?)',
                            (case_id, run_id, now(), kind, sender, recipient, encode(payload)))

    def get(self, case_id):
        with self.lock:
            row = self.db.execute('SELECT * FROM live_cases WHERE id=?', (case_id,)).fetchone()
        if not row:
            raise KeyError(case_id)
        result = dict(row)
        result['result'] = json.loads(result['result']) if result['result'] else None
        return result

    def list(self):
        with self.lock:
            rows = self.db.execute('SELECT id FROM live_cases ORDER BY created_at DESC LIMIT 100').fetchall()
        return [self.get(row['id']) for row in rows]

    def events(self, case_id, after=0, limit=200):
        self.get(case_id)
        with self.lock:
            rows = self.db.execute('SELECT * FROM case_events WHERE case_id=? AND sequence>? ORDER BY sequence LIMIT ?',
                                   (case_id, after, limit)).fetchall()
        return [{**dict(row), 'payload': json.loads(row['payload'])} for row in rows]

    def _fingerprint(self):
        state = self.operations._state_payload()
        # Audit reads and review decisions do not create a feedback loop.
        sources = {'architecture': 'central-rag-two-specialists-v1', 'complaints': state['complaints'], 'tasks': state['tasks'],
                   'workspace': [tuple(row) for row in self.workspace._db.execute('SELECT module,record_id,version FROM workspace_records ORDER BY module,record_id').fetchall()],
                   'rag': [vars(c) for c in self.rag.chunks],
                   'model_source': getattr(getattr(self.engine.tools.data, 'analytics', None), 'bundle', {}).get('as_of'),
                   'workbook_source': getattr(self.rag, 'source_fingerprint', lambda: None)()}
        return hashlib.sha256(encode(sources).encode()).hexdigest()

    def process_once(self):
        # A source mutation and each snapshot use the same lock ordering.
        with self.source_lock, self.operations._lock, self.workspace._lock:
            fingerprint = self._fingerprint()
            for case in self.list():
                if self.stop.is_set():
                    return
                if case['fingerprint'] == fingerprint:
                    continue
                self._run(case, fingerprint)

    def _run(self, case, fingerprint):
        case_id = case['id']
        run_id = 'RUN-' + uuid.uuid4().hex[:16]
        generation = case['generation'] + 1
        at = now()
        with self.lock, self.db:
            self.db.execute("UPDATE live_cases SET status='running',generation=?,result=NULL,review_decision=NULL,reviewed_generation=NULL,updated_at=? WHERE id=?", (generation, at, case_id))
            self.db.execute("INSERT INTO case_runs(id,case_id,generation,fingerprint,status,started_at) VALUES (?,?,?,?,'running',?)", (run_id, case_id, generation, fingerprint, at))
        emit = lambda kind, sender, recipient, payload: self.event(case_id, run_id, kind, sender, recipient, payload)
        emit('run.started', 'central_rag', 'all_agents', {'generation': generation, 'fingerprint': fingerprint, 'previous_generation': case['generation']})
        try:
            from ..rag.rag_engine import RAGEngine

            tools = RestrictedToolRegistry(self.engine.tools.data, self.engine.tools.workbook)
            tools.emit = emit
            engine = RAGEngine(self.rag, tools, OptionalProvider(provider='none'))
            result = engine.run(case['question'], 'planner', emit=emit)
            result['input_fingerprint'] = fingerprint
            result['generation'] = generation
            status = 'review_required' if result['staff_review_required'] else 'ready'
            with self.lock, self.db:
                self.db.execute('UPDATE case_runs SET status=?,finished_at=?,result=? WHERE id=?', (status, now(), encode(result), run_id))
                self.db.execute('UPDATE live_cases SET status=?,fingerprint=?,result=?,updated_at=? WHERE id=?', (status, fingerprint, encode(result), now(), case_id))
            emit('run.completed', 'central_rag', 'frontend', {'generation': generation, 'status': status})
        except Exception:
            logger.exception('Case evidence processing failed for %s run %s', case_id, run_id)
            # Never leak provider, SQL, paths or raw exceptions to event subscribers.
            with self.lock, self.db:
                self.db.execute("UPDATE case_runs SET status='failed',finished_at=? WHERE id=?", (now(), run_id))
                self.db.execute("UPDATE live_cases SET status='failed',fingerprint=?,result=NULL,updated_at=? WHERE id=?", (fingerprint, now(), case_id))
            emit('run.failed', 'central_rag', 'staff_review', {'generation': generation, 'reason': 'Controlled evidence processing failed; retry or request staff investigation.'})

    def retry(self, case_id):
        self.get(case_id)
        with self.lock, self.db:
            self.db.execute("UPDATE live_cases SET fingerprint=NULL,status='queued' WHERE id=?", (case_id,))
        self.notify()

    def review(self, case_id, generation, decision, actor):
        with self.source_lock, self.operations._lock, self.workspace._lock:
            case = self.get(case_id)
            if case['generation'] != generation or case['fingerprint'] != self._fingerprint() or case['status'] not in {'ready', 'review_required', 'reviewed'}:
                raise ValueError('Evidence changed or run unfinished; review the latest generation')
            with self.lock, self.db:
                self.db.execute("UPDATE live_cases SET status='reviewed',review_decision=?,reviewed_generation=?,updated_at=? WHERE id=?", (decision, generation, now(), case_id))
            self.event(case_id, None, 'review.recorded', 'staff', 'central_rag', {'generation': generation, 'decision': decision, 'actor_id': actor['id'], 'operational_action_performed': False})
        return self.get(case_id)

    def _loop(self):
        while not self.stop.is_set():
            try:
                self.process_once()
            except Exception:
                # Database contention is retried on the next scan; persisted runs survive restart.
                logger.exception('Case worker scan failed; retrying on next scan')
            self.wake.wait(1)
            self.wake.clear()
