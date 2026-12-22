import pytest

from backend.app.agents import CoordinatorAgent
from backend.app.retrieval import Chunk, DocumentStore
from backend.app.tools import RestrictedToolRegistry


@pytest.fixture
def coordinator():
    store = DocumentStore()
    store.add(Chunk("MAP-1", "Map", "1", "2026-01-01", "row 4", "F-12 Village A T-04", "mapping"))
    store.add(Chunk("RULE-OLD", "Escalation rule", "1", "2020-01-01", "page 2", "Old rule", "escalation"))
    return CoordinatorAgent(store, RestrictedToolRegistry())
