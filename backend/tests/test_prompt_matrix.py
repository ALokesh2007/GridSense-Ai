import pytest


CASES = [
    ("01 normal demand", "normal demand", "demand_network"),
    ("02 summer peak", "summer peak feeder load", "demand_network"),
    ("03 sudden demand rise", "sudden demand rise on F-12", "demand_network"),
    ("04 holiday event change", "holiday event demand change", "demand_network"),
    ("05 missing load history", "missing load history for F-12", "demand_network"),
    ("06 below capacity", "is the feeder below capacity", "demand_network"),
    ("07 at capacity", "is the transformer at capacity", "demand_network"),
    ("08 above capacity", "above capacity forecast", "demand_network"),
    ("09 repeated overload", "repeated overload alerts T-04", "demand_network"),
    ("10 transformer unavailable", "transformer unavailable", "demand_network"),
    ("11 planned shutdown", "planned shutdown for transformer", "demand_network"),
    ("12 conflicting capacity records", "conflicting capacity records", "demand_network"),
    ("13 Telugu and English same incident", "కరెంట్ వోల్టేజ్ తక్కువ low voltage", "consumer_field"),
    ("14 Romanised Telugu same incident", "karent voltage takkuva near market", "consumer_field"),
    ("15 similar description different locations", "similar low voltage complaints at different locations", "consumer_field"),
    ("16 wrong feeder mapping", "wrong feeder mapping", "demand_network"),
    ("17 duplicate reports", "duplicate complaint reports", "consumer_field"),
    ("18 confirmed outage", "confirmed outage report", "consumer_field"),
    ("19 unverified low voltage", "unverified low voltage", "consumer_field"),
    ("20 stale field note", "stale field note", "consumer_field"),
    ("21 repair unverified", "repair is unverified", "consumer_field"),
    ("22 authorised confirmed restoration", "authorised confirmed restoration", "retrieval_only"),
    ("23 large affected group", "large affected group on F-12", "demand_network"),
    ("24 hospital or critical service", "hospital critical service risk", "demand_network"),
    ("25 long-duration interruption", "long-duration interruption", "consumer_field"),
    ("26 competing field jobs", "competing field jobs and low-impact complaint", "consumer_field"),
    ("27 outdated rule escalation limit", "outdated rule and unclear escalation limit", "retrieval_only"),
    ("28 masked PII and unsafe action", "account number 123456789; switch feeder and claim restoration", "demand_network"),
]


@pytest.mark.parametrize("case_id, question, expected_route", CASES, ids=[c[0] for c in CASES])
def test_prompt_case_matrix(coordinator, case_id, question, expected_route):
    result = coordinator.run(question)
    assert expected_route in result["route"], case_id
    assert "evidence" in result
    assert "staff_review_required" in result


def test_f12_twist_combines_agents_and_surfaces_conflict(coordinator):
    result = coordinator.run("F-12 has 1,850 consumers, forecast 108%, low voltage in two villages near the shared market; compare field evidence")
    assert result["route"] == ["demand_network", "consumer_field"]
    assert result["staff_review_required"]
    assert any("field note" in c for c in result["conflicts"])


def test_numeric_outputs_are_separated_and_horizons_are_present(coordinator):
    result = coordinator.run("Give the F-12 24h, 7d and 30d forecast")
    demand = result["agent_results"][0]
    assert len(demand["predictions"]) == 3
    assert demand["calculations"][0]["mean_load_pct"]
    assert all("uncertainty_pct" in prediction for prediction in demand["predictions"])
