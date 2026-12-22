"""Read-only, reproducible forecasting and evidence-led review recommendations."""
from __future__ import annotations
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from functools import lru_cache
import math

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

from .dataset import AS_OF, VERSION, calendar, generate, stamp, weather
from .storage import validate

HORIZONS = {"24h": 24, "7d": 168, "30d": 720}
LIMITATIONS = [
    "Synthetic-only demo; not live telemetry or a validated utility model.",
    "Weather and events are simulated inputs, not actual forecasts.",
    "Residual interval is empirical, not a calibrated probability of overload.",
    "Recommendations require authorised engineer review; no automatic grid actions.",
]


def features(times, temperatures, events):
    hour = np.array([t.hour for t in times])
    weekday = np.array([t.weekday() < 5 for t in times])
    return np.column_stack([
        np.exp(-((hour-19)/3.2)**2), np.exp(-((hour-8)/3.7)**2),
        *[f(2*np.pi*k*hour/24) for k in (1, 2, 3) for f in (np.sin, np.cos)],
        np.asarray(temperatures)-25, events, weekday,
    ])


def scores(actual, pred):
    error = np.asarray(actual) - np.asarray(pred)
    return {"mae_kva": round(float(np.mean(abs(error))), 3),
            "rmse_kva": round(float(np.sqrt(np.mean(error**2))), 3)}


def baseline_by_hour(times, history_times, loads):
    recent = list(zip(history_times, loads))[-168:]
    overall = np.mean([v for _, v in recent])
    return np.array([np.mean([v for t, v in recent if t.hour == x.hour])
                     if any(t.hour == x.hour for t, _ in recent) else overall for x in times])


class InsufficientHistory(ValueError):
    pass


class Analytics:
    def __init__(self, bundle=None):
        self.bundle = bundle if bundle is not None else generate()
        self.counts = validate(self.bundle)
        self.as_of = datetime.fromisoformat(self.bundle["as_of"])
        self.assets = {a["asset_id"]: a for a in self.bundle["assets"]}
        self.history = defaultdict(list)
        for row in self.bundle["history"]:
            self.history[row[0]].append(row[1:])
        for rows in self.history.values():
            rows.sort(key=lambda r:r[0])
        self.events = self.bundle["events"]

    def asset(self, asset_id):
        if asset_id not in self.assets:
            raise KeyError(asset_id)
        return self.assets[asset_id]

    @lru_cache(maxsize=48)
    def fitted(self, asset_id):
        self.asset(asset_id)
        rows = self.history.get(asset_id, [])
        if len(rows) < 56*24:
            raise InsufficientHistory("Need at least 56 days of hourly observations; no estimate fabricated")
        times = [datetime.fromisoformat(r[0]) for r in rows]
        y = np.array([r[1] for r in rows])
        X = features(times, [r[2] for r in rows], [r[3] for r in rows])
        test_start = len(rows)-14*24
        calibration_start = test_start-14*24
        model = Ridge(alpha=0.5).fit(X[:calibration_start], y[:calibration_start])
        residuals = abs(y[calibration_start:test_start]-model.predict(X[calibration_start:test_start]))
        width = float(np.quantile(residuals, .9))
        held = model.predict(X[test_start:])
        base = baseline_by_hour(times[test_start:], times[:test_start], y[:test_start])
        evaluation = {
            "train_end": stamp(times[calibration_start-1]),
            "calibration_start": stamp(times[calibration_start]),
            "calibration_end": stamp(times[test_start-1]),
            "holdout_start": stamp(times[test_start]),
            "holdout_end": stamp(times[-1]),
            "train_count": calibration_start, "calibration_count": test_start-calibration_start,
            "holdout_count": len(rows)-test_start,
            "model": scores(y[test_start:], held), "baseline": scores(y[test_start:], base),
            "empirical_holdout_coverage": round(float(np.mean(abs(y[test_start:]-held)<=width)), 3),
            "uncertainty_half_width_kva": round(width, 3),
            "baseline_method": "Same-hour mean of seven days preceding holdout; fixed forecast origin",
        }
        # Deployment model refit through forecast origin only; holdout metrics above are untouched.
        deployed = Ridge(alpha=0.5).fit(X, y)
        return deployed, times, y, width, evaluation

    def observed_history(self, asset_id, hours=168):
        asset=self.asset(asset_id)
        rows=self.history.get(asset_id,[])[-hours:]
        return dict(asset_id=asset_id,unit="kVA",rated_capacity_kva=asset["rated_kva"],
                    as_of=stamp(self.as_of),observations=[dict(timestamp=r[0],load_kva=r[1],temperature_c=r[2],
                    calendar_event=r[3],source=f"{VERSION}:history:{asset_id}:{r[0]}") for r in rows],
                    warnings=[] if len(rows)==hours else ["Incomplete requested history"],simulated=True)

    def forecast(self, asset_id, horizon="24h", demand_pct=0., temperature_delta_c=0.,
                 include_demo_event=True):
        asset = self.asset(asset_id)
        if horizon not in HORIZONS:
            raise ValueError("horizon must be 24h, 7d or 30d")
        if not -50 <= demand_pct <= 100 or not -15 <= temperature_delta_c <= 15:
            raise ValueError("Scenario changes outside supported bounds")
        model, past_times, loads, width, evaluation = self.fitted(asset_id)
        future = [self.as_of+timedelta(hours=i+1) for i in range(HORIZONS[horizon])]
        base_temp = [weather(t) for t in future]; flags = [calendar(t) for t in future]
        predictions = model.predict(features(future, [t+temperature_delta_c for t in base_temp], flags))
        assumptions = ["Ridge regression on hourly shape, temperature, weekday and calendar event.",
                       "Future temperatures follow the synthetic seasonal proxy."]
        if asset["feeder_id"] == "F-12" and include_demo_event:
            # Explicit calibrated stress assumption, NOT a learned claim or evaluation target.
            next_evening = [i for i,t in enumerate(future) if t.date()==future[0].date() and 17<=t.hour<=21]
            feeder_model=self.fitted("F-12")[0]
            feeder_raw=feeder_model.predict(features(future,base_temp,flags))
            factor = 1.08*self.assets["F-12"]["rated_kva"]/max(feeder_raw[next_evening])
            for i in next_evening:
                predictions[i] *= factor
            assumptions.append(f"F-12 scripted next-evening stress event multiplier {factor:.4f}; "
                               "calibrated to 108% feeder capacity by scenario specification, not independently learned. Applied to all four child transformers.")
        predictions = np.maximum(0, predictions*(1+demand_pct/100))
        baseline = baseline_by_hour(future, past_times, loads)
        warnings = []
        if len(past_times) != len(set(past_times)) or any(b-a != timedelta(hours=1) for a,b in zip(past_times,past_times[1:])):
            warnings.append("History is irregular or has gaps; uncertainty may be understated.")
        if past_times[-1] < self.as_of:
            warnings.append("Latest observed reading precedes forecast origin.")
        if horizon == "30d":
            warnings.append("30-day horizon assumes synthetic seasonal conditions persist; uncertainty may be understated.")
        scale = (1+abs(demand_pct)/100)*(1 if horizon=="24h" else 1.2 if horizon=="7d" else 1.5)
        if asset["feeder_id"]=="F-12" and include_demo_event:
            scale *= max(1, factor)
        points = [dict(timestamp=stamp(t), predicted_kva=round(float(p),3),
                       baseline_kva=round(float(b),3), lower_kva=round(max(0,float(p)-float(width*scale)),3),
                       upper_kva=round(float(p)+float(width*scale),3), temperature_c=round(temp+temperature_delta_c,2),
                       calendar_event=flag)
                  for t,p,b,temp,flag in zip(future,predictions,baseline,base_temp,flags)]
        peak = max(points,key=lambda p:p["predicted_kva"])
        typical = float(np.median(pd.DataFrame({"day":[t.date() for t in past_times], "load":loads})
                                  .groupby("day").load.max()))
        return dict(asset_id=asset_id, kind=asset["kind"], horizon=horizon, unit="kVA",
                    rated_capacity_kva=asset["rated_kva"], forecast_origin=stamp(self.as_of),
                    observed=dict(timestamp=stamp(past_times[-1]), load_kva=round(float(loads[-1]),3),
                                  typical_daily_peak_kva=round(typical,3)),
                    peak=peak, peak_capacity_pct=round(100*peak["predicted_kva"]/asset["rated_kva"],2),
                    values=points, assumptions=assumptions, warnings=warnings,
                    uncertainty="Approximate empirical 90th percentile absolute calibration residual; "
                                "widened by horizon and stress assumptions, not a guaranteed 90% interval.",
                    evidence=[f"{VERSION}:history:{asset_id}", f"{VERSION}:asset:{asset_id}"],
                    simulated=True, limitations=LIMITATIONS)

    def risk(self, asset_id, horizon="24h", demand_pct=0., temperature_delta_c=0.,
             unavailable_assets=(), planned_shutdown_assets=(), conflicting_capacity=False):
        asset = self.asset(asset_id)
        forecast = self.forecast(asset_id,horizon,demand_pct,temperature_delta_c)
        children = [a for a in self.assets.values() if a["kind"]=="transformer" and a["feeder_id"]==asset_id]
        relevant = {a["asset_id"]:a for a in children} if children else {asset_id:asset}
        off_ids = set(unavailable_assets)|set(planned_shutdown_assets)
        if not off_ids <= set(relevant):
            raise ValueError("Unavailable/shutdown IDs must belong to selected feeder or transformer")
        off_ids |= {ID for ID,a in relevant.items() if not a["available"]}
        off = [relevant[ID] for ID in sorted(off_ids)]
        capacity = asset["rated_kva"]
        # Conservative aggregate headroom proxy; feeder rating and child sums are independent limits.
        if children:
            capacity = min(capacity, sum(a["rated_kva"] for a in children if a["asset_id"] not in off_ids))
        elif off:
            capacity = 0
        peak = forecast["peak"]["predicted_kva"]
        ratio = round(100*peak/capacity,2) if capacity else None
        evidence = list(forecast["evidence"])
        related = set(relevant)|{asset_id}
        alerts = [e for e in self.events if e["kind"]=="alert" and e["asset_id"] in related]
        faults = [e for e in self.events if e["kind"]=="fault" and e["asset_id"] in related]
        maintenance = [e for e in self.events if e["kind"]=="maintenance" and e["asset_id"] in related and e["status"]=="planned"]
        evidence += [e["event_id"] for e in alerts+faults+maintenance]
        factors = [f"Forecast peak {peak:.1f} kVA vs available capacity proxy {capacity:.1f} kVA.",
                   f"{asset['connected_consumers']} connected consumers (not confirmed affected).",
                   f"Typical historical daily peak {forecast['observed']['typical_daily_peak_kva']:.1f} kVA."]
        if alerts: factors.append(f"{len(alerts)} historical high-load alerts in asset group.")
        if faults: factors.append(f"{len(faults)} historical fault records in asset group.")
        if maintenance: factors.append("Planned maintenance exists; coverage must be checked, not treated as performed.")
        if off: factors.append("Assumed asset unavailability or shutdown reduces capacity; no switching simulated.")
        if conflicting_capacity: factors.append("Capacity records conflict; threshold is provisional pending engineer verification.")
        if temperature_delta_c or demand_pct: factors.append(f"Scenario temperature change {temperature_delta_c:+g} °C, demand change {demand_pct:+g}%.")
        upper = max(v["upper_kva"] for v in forecast["values"])
        level = ("HIGH" if capacity<=0 or peak>=capacity or off or len(alerts)>=3 else
                 "MEDIUM" if peak>=.85*capacity or upper>=capacity or conflicting_capacity or faults else "LOW")
        if conflicting_capacity and level=="LOW": level="MEDIUM"
        breach = next((p["timestamp"] for p in forecast["values"] if p["predicted_kva"]>=capacity),None) if capacity else None
        return dict(asset_id=asset_id,horizon=horizon,classification=level,unit="kVA",
                    peak=forecast["peak"], rated_capacity_kva=asset["rated_kva"],
                    available_capacity_proxy_kva=round(capacity,3), peak_capacity_pct=ratio,
                    first_expected_overload=breach, probability=None, probability_note="Uncalibrated rule-based classification; no probability estimated.",
                    contributing_factors=factors, evidence=evidence,
                    estimated_connected_consumers_exposed=sum(a["connected_consumers"] for a in off) if off else None,
                    affected_count_note="Connected consumers on assumed unavailable assets; not confirmed interruptions. No estimate for overload alone.",
                    review_actions=["Verify capacity and maintenance coverage with authorised staff.",
                                    "Request field voltage/load measurements before operational decisions."],
                    approval_required=True, simulated=True, limitations=LIMITATIONS)

    def anomalies(self, asset_id):
        self.asset(asset_id)
        rows = self.history.get(asset_id,[])
        load_flags = []
        for i in range(max(24*14,len(rows)-48),len(rows)):
            r=rows[i]; comparable=[rows[j][1] for j in range(i-24*14,i,24)]
            med=float(np.median(comparable)); mad=float(np.median(abs(np.asarray(comparable)-med)))
            if abs(r[1]-med)>max(5*mad,.25*med,1):
                load_flags.append(dict(type="sudden_drop" if r[1]<med else "unusual_rise",
                                       timestamp=r[0],load_kva=r[1],reference_median_kva=round(med,3),
                                       evidence=f"{VERSION}:history:{asset_id}:{r[0]}"))
        service_ids={s["service_id"] for s in self.bundle["services"] if asset_id in (s["feeder_id"],s["asset_id"])}
        meter_groups=defaultdict(list)
        for sid, at, usage in self.bundle["meters"]:
            if sid in service_ids:meter_groups[sid].append((at,usage))
        for sid, readings in meter_groups.items():
            readings.sort()
            if len(readings)>=8:
                typical=float(np.median([r[1] for r in readings[-8:-1]]))
                if readings[-1][1]>3*max(typical,1):
                    load_flags.append(dict(type="unusual_meter_usage", evidence=f"{VERSION}:meter:{sid}:{readings[-1][0]}",
                                           timestamp=readings[-1][0], usage_kwh=readings[-1][1], reference_kwh=round(typical,3)))
        reports=[e for e in self.events if e["kind"]=="complaint" and asset_id in (e["asset_id"],e.get("feeder_id")) and e.get("issue")=="low_voltage"]
        if len(reports)>=3:
            load_flags.append(dict(type="repeated_low_voltage_reports",reports=len(reports),evidence=[r["event_id"] for r in reports]))
        return dict(asset_id=asset_id,signals=load_flags,review_required=True,simulated=True,
                    interpretation="Investigation signals only; not proof of electricity theft or an outage.")

    def maintenance_priority(self):
        output=[]
        for asset in self.assets.values():
            if asset["kind"]!="transformer": continue
            ID=asset["asset_id"]
            history=self.history.get(ID,[])
            peak=max((r[1] for r in history[-24*30:]),default=0)
            associated=[e for e in self.events if e["asset_id"]==ID]
            faults=sum(e["kind"]=="fault" for e in associated)
            alerts=sum(e["kind"]=="alert" for e in associated)
            recent_maint=any(e["kind"]=="maintenance" and e["status"]=="completed" for e in associated)
            score=2*faults+2*alerts+asset["age_years"]/10+3*peak/asset["rated_kva"]-(1 if recent_maint else 0)
            output.append(dict(asset_id=ID,priority_score=round(score,2),classification="HIGH" if score>=10 else "MEDIUM" if score>=5 else "LOW",
                               factors=dict(age_years=asset["age_years"],fault_count=faults,alerts=alerts,peak_30d_kva=peak,completed_maintenance_record=recent_maint),
                               evidence=[f"{VERSION}:asset:{ID}",f"{VERSION}:history:{ID}"]+[e["event_id"] for e in associated],
                               recommended_action="Authorised engineer review; draft inspection only."))
        return dict(priorities=sorted(output,key=lambda x:(-x["priority_score"],x["asset_id"])),simulated=True,approval_required=True)

    def scenario(self):
        complaints=[e for e in self.events if e["kind"]=="complaint"]
        grouped=defaultdict(list)
        for c in complaints:
            a=self.asset(c["asset_id"])
            if c["feeder_id"]==a["feeder_id"] and c["village"]==a["village"]:
                grouped[(c["feeder_id"],c["asset_id"],c["village"],c["issue"])].append(c)
        clusters=[dict(feeder_id=k[0],asset_id=k[1],village=k[2],issue=k[3],reports=len(v),
                       unique_report_estimate=len(v)-sum(bool(c.get("duplicate_of")) for c in v),
                       evidence=[c["event_id"] for c in v],languages=sorted({c["language"] for c in v}))
                  for k,v in grouped.items()]
        return dict(scenario_id="F12-stress",fixture=VERSION,synthetic=True,connected_consumers=1850,
                    sampled_services=sum(s["feeder_id"]=="F-12" for s in self.bundle["services"]),
                    transformers=[a["asset_id"] for a in self.assets.values() if a["kind"]=="transformer" and a["feeder_id"]=="F-12"],
                    typical_peak_target_pct=82,forecast=self.forecast("F-12"),risk=self.risk("F-12"),
                    complaint_report_count=sum(c["feeder_id"]=="F-12" for c in complaints),clusters=clusters,
                    excluded_similar_report="C-127 (Village C / T-09 / F-08)",
                    maintenance=next(e for e in self.events if e["event_id"]=="M-12"),
                    conflicting_field_note=dict(next(e for e in self.events if e["event_id"]=="FE-12"),
                                                freshness="stale for current confirmation (24-hour demo threshold)"),
                    inspection_draft="Authorised staff review T-04 repeat alerts and both villages; verify T-03/T-04 voltages, mapping and note.",
                    communication_draft="We are reviewing reports of low voltage; staff will confirm the affected area and provide updates.",
                    request_field_confirmation=True,confirmed_outage=False,confirmed_restoration=False,
                    staff_approval_required=True)
