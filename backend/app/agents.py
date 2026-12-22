from __future__ import annotations
from dataclasses import dataclass, asdict
from .retrieval import DocumentStore
from .safety import mask_pii, safety_review
from .tools import RestrictedToolRegistry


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


class DemandNetworkAgent:
    name = "demand_network"
    def __init__(self, tools: RestrictedToolRegistry): self.tools = tools
    def run(self, question: str, evidence: list[dict]) -> AgentResult:
        load = self.tools.call(self.name, "load_history")
        capacity = self.tools.call(self.name, "capacity")
        forecast = self.tools.call(self.name, "forecast", horizon="24h")
        alerts = self.tools.call(self.name, "alerts")
        risk = forecast["prediction"]["load_pct"] >= 100
        return AgentResult(self.name, evidence, [load, capacity, alerts], [load["calculation"]], [forecast["prediction"]], ["Review T-04 and validate feeder mapping before an operational decision."] if risk else ["Continue monitored review."], risk, ["Forecast is synthetic and uncertain; it does not authorize switching or dispatch."])


class ConsumerFieldAgent:
    name = "consumer_field"
    def __init__(self, tools: RestrictedToolRegistry): self.tools = tools
    def run(self, question: str, evidence: list[dict]) -> AgentResult:
        complaints = self.tools.call(self.name, "complaints", query=question)
        mapping = self.tools.call(self.name, "location_asset")
        field = self.tools.call(self.name, "field_evidence")
        return AgentResult(self.name, evidence, [complaints, mapping, field], [], [], ["Treat similar wording as a review signal; require matching location and asset evidence."], True, [complaints["limitations"], "Field evidence is unverified."])


class CoordinatorAgent:
    def __init__(self, store: DocumentStore, tools: RestrictedToolRegistry):
        self.store, self.tools = store, tools
        self.demand, self.consumer = DemandNetworkAgent(tools), ConsumerFieldAgent(tools)

    def run(self, question: str, role: str = "operator") -> dict:
        masked = mask_pii(question)
        unsafe, safety_reasons = safety_review(question)
        retrieval = self.store.search(masked)
        q = masked.lower()
        agents = []
        if any(w in q for w in ("load", "capacity", "forecast", "feeder", "transformer", "demand", "overload", "f-12")):
            agents.append(self.demand.run(masked, retrieval["results"]))
        if any(w in q for w in ("complaint", "voltage", "location", "village", "field", "market", "తెలుగు", "కరెంట్", "karent")):
            agents.append(self.consumer.run(masked, retrieval["results"]))
        review = unsafe or retrieval["review_required"] or any(a.review_required for a in agents)
        conflicts = []
        if retrieval["conflict"]: conflicts.append("retrieved rules have conflicting versions")
        if any("different transformer" in str(x).lower() for a in agents for x in a.verified_data): conflicts.append("field note and mapped asset disagree")
        answer = "Local evidence mode: " + ("high-risk or uncertain result; staff review is required." if review else "evidence found; verify before action.")
        if unsafe: answer += " No equipment operation, dispatch, public message, or restoration claim was performed."
        return {"answer": answer, "route": [a.agent for a in agents] or ["retrieval_only"], "evidence": retrieval["results"], "agent_results": [asdict(a) for a in agents], "conflicts": conflicts, "staff_review_required": review, "safety_reasons": safety_reasons, "mode": "local-deterministic", "limitations": ["Synthetic demo data; not live utility telemetry.", "Text similarity never proves a shared fault."]}
