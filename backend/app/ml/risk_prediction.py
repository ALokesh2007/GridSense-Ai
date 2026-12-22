"""Capacity flags for forecasts whose capacity and load use the same unit."""


def capacity_risk(peak, upper, capacity, comparable):
    if not comparable:
        return 'UNVERIFIED_UNITS'
    if peak >= capacity:
        return 'HIGH'
    return 'MEDIUM' if upper >= capacity else 'LOW'
