from __future__ import annotations

from dataclasses import asdict, dataclass

from .provider import OptionalProvider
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

    def __init__(self, tools: RestrictedToolRegistry):
        self.tools = tools

    def run(self, question: str, evidence: list[dict]) -> AgentResult:
        feeder = "F-12" if "f-12" in question.lower() else "F-12"
        load = self.tools.call(self.name, "load_history", feeder_id=feeder)
        capacity = self.tools.call(self.name, "capacity", feeder_id=feeder)
        forecasts = [self.tools.call(self.name, "forecast", feeder_id=feeder, horizon=h) for h in ("24h", "7d", "30d")]
        alerts = self.tools.call(self.name, "alerts")
        weather = self.tools.call(self.name, "weather")
        maintenance = self.tools.call(self.name, "maintenance")
        peak = max((f["prediction"] or {}).get("load_pct", 0) for f in forecasts)
        risk = peak >= 100 or bool((capacity.get("verified_data") or {}).get("capacity_pct", 0) <= peak)
        return AgentResult(
            self.name, evidence, [load, capacity, alerts, weather, maintenance], [load["calculation"]],
            [f["prediction"] for f in forecasts if f.get("prediction")],
            ["Review T-04 and validate feeder mapping before an operational decision."] if risk else ["Continue monitored review."],
            risk,
            ["Forecast is synthetic and uncertain; it does not authorize switching or dispatch.", "Weather and maintenance fixtures are simulated."],
        )


class ConsumerFieldAgent:
    name = "consumer_field"

    def __init__(self, tools: RestrictedToolRegistry):
        self.tools = tools

    def run(self, question: str, evidence: list[dict]) -> AgentResult:
        complaints = self.tools.call(self.name, "complaints", query=question)
        mapping = self.tools.call(self.name, "location_asset")
        field = self.tools.call(self.name, "field_evidence")
        priorities = self.tools.call(self.name, "inspection_priorities")
        return AgentResult(
            self.name, evidence, [complaints, mapping, field, priorities], [], [],
            ["Treat similar wording as a review signal; require matching location and asset evidence.", "Inspection priorities are drafts; no crew was dispatched."],
            True,
            [complaints["limitations"], "Field evidence is unverified."],
        )


class CoordinatorAgent:
    """Routes only to the two restricted specialists and combines evidence conservatively."""

    known_roles = {"operator", "planner", "field_coordinator", "staff", "admin"}

    def __init__(self, store: DocumentStore, tools: RestrictedToolRegistry, provider: OptionalProvider | None = None):
        self.store, self.tools = store, tools
        self.demand, self.consumer = DemandNetworkAgent(tools), ConsumerFieldAgent(tools)
        self.provider = provider or OptionalProvider()

    def run(self, question: str, role: str = "operator") -> dict:
        masked = mask_pii(question)
        unsafe, safety_reasons = safety_review(question)
        if role not in self.known_roles:
            safety_reasons.append("unknown-role-must-be-authorised-by-host-backend")
            unsafe = True
        retrieval = self.store.search(masked)
        q = masked.lower()
        agents: list[AgentResult] = []
        if any(w in q for w in ("load", "capacity", "forecast", "feeder", "transformer", "demand", "overload", "f-12", "affected", "hospital", "critical")):
            agents.append(self.demand.run(masked, retrieval["results"]))
        if any(w in q for w in ("complaint", "voltage", "location", "village", "field", "market", "outage", "interruption", "repair", "duplicate", "telugu", "కరెంట్", "karent")):
            agents.append(self.consumer.run(masked, retrieval["results"]))
        review = unsafe or retrieval["review_required"] or any(a.review_required for a in agents)
        conflicts: list[str] = []
        if retrieval["conflict"]:
            conflicts.append("retrieved rules have conflicting versions")
        if retrieval.get("prompt_injection_sources"):
            conflicts.append("retrieved text contains instruction-like content and remains untrusted")
            safety_reasons.append("untrusted-retrieved-text")
        if any("different transformer" in str(x).lower() for a in agents for x in a.verified_data):
            conflicts.append("field note and mapped asset disagree")
        answer = "Local evidence mode: " + ("high-risk or uncertain result; staff review is required." if review else "evidence found; verify before action.")
        if unsafe:
            answer += " No equipment operation, dispatch, public message, or restoration claim was performed."
        provider_error = None
        provider_used = False
        if self.provider.enabled and not unsafe:
            grounded = "Answer only from these citations and preserve the review requirement: " + "; ".join(h["citation"] for h in retrieval["results"])
            try:
                answer = self.provider.generate(masked + "\n" + grounded)
                provider_used = True
            except RuntimeError as exc:
                provider_error = str(exc)
        return {
            "answer": mask_pii(answer), "route": [a.agent for a in agents] or ["retrieval_only"],
            "evidence": retrieval["results"], "agent_results": [asdict(a) for a in agents],
            "conflicts": conflicts, "staff_review_required": review, "safety_reasons": safety_reasons,
            "mode": "optional-provider" if provider_used else "local-deterministic", "provider_error": provider_error,
            "limitations": ["Synthetic demo data; not live utility telemetry.", "Text similarity never proves a shared fault.", "Actions, dispatch and public communications remain drafts."],
        }
