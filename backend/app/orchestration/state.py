from dataclasses import dataclass
from typing import Callable, TypedDict


@dataclass
class AgentResult:
    agent: str
    evidence: list[dict]
    verified_data: list[dict]
    calculations: list[dict]
    predictions: list[dict]
    recommendations: list[str]
    review_required: bool = False
    limitations: list[str] | None = None
    handoff: dict | None = None


class RequestState(TypedDict):
    question: str
    role: str
    emit: Callable
    classification: str
    route: list[str]
    retrieval: dict
    agents: list[AgentResult]
    trace: list[dict]
