"""Optional Gemini generation; local deterministic mode remains the default."""
from __future__ import annotations
import json
import math
import os
import re
import urllib.error
import urllib.request

from .safety import mask_pii, safety_review

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite'


def explanation_facts(network, field, review_required):
    """Allowlist aggregate findings rather than forwarding user or source text."""
    network = network or {}
    field = field or {}
    summary = field.get('summary') or {}
    weather = network.get('weather_forecast') or {}
    next_day = next((item for item in weather.get('horizons', []) if item.get('horizon') == '24h'), {})
    numbers = {
        'predicted_24h_peak_percent_of_capacity': network.get('peak_24h_pct'),
        'synthetic_next_day_maximum_celsius': next_day.get('max_temperature_c'),
        'mapped_complaint_count': summary.get('report_count'),
        'unverified_complaint_count': summary.get('unverified_count'),
    }
    clusters = (field.get('complaint_clusters') or {}).get('groups', [])
    if clusters:
        numbers['candidate_complaint_groups'] = len(clusters)
    facts = {key: value for key, value in numbers.items()
             if type(value) in (int, float) and math.isfinite(value)}
    risk = (network.get('risk') or {}).get('classification')
    if risk in {'LOW', 'MEDIUM', 'HIGH'}:
        facts['forecast_risk'] = risk
    if field.get('field_asset_conflict') is True:
        facts['field_asset_mapping_conflict'] = True
    if facts:
        facts['staff_review_required'] = bool(review_required)
    return facts


class OptionalProvider:
    def __init__(self, provider: str | None = None, api_key: str | None = None):
        self.provider = (provider or os.getenv("GRID_SENSE_LLM_PROVIDER", "none")).lower()
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")

    @property
    def enabled(self) -> bool:
        return self.provider == "gemini" and bool(self.api_key)

    def explain(self, facts: dict) -> str | None:
        if not facts:
            return None
        paragraph = self.generate(
            'Explain these aggregate synthetic utility demo findings in up to three plain-English sentences. '
            'Use only the supplied JSON values. Forecasts are estimates and reports are unverified unless stated. '
            'Do not suggest actions, claim an outage or restoration, invent citations, or add new facts. '
            'Write one paragraph. Findings: ' + json.dumps(facts, allow_nan=False)
        ).strip()
        if not paragraph or len(paragraph) > 900 or safety_review(paragraph)[0]:
            return None
        return mask_pii(paragraph)

    def generate(self, prompt: str) -> str:
        if self.provider in ("", "none", "local"):
            raise RuntimeError("Optional provider is disabled; use local-deterministic mode")
        if self.provider != "gemini":
            raise RuntimeError(f"Unsupported provider '{self.provider}'; choose none or gemini")
        if not self.api_key:
            raise RuntimeError("GEMINI_API_KEY is missing; create one at https://aistudio.google.com/apikey")
        body = json.dumps({
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"maxOutputTokens": 300, "temperature": 0.2},
        }).encode()
        model = os.getenv('GEMINI_MODEL', '').strip() or DEFAULT_GEMINI_MODEL
        if not re.fullmatch(r'gemini-[a-zA-Z0-9.-]+', model):
            raise RuntimeError('Set GEMINI_MODEL to an available Gemini model ID from Google AI Studio')
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", "x-goog-api-key": self.api_key}, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read())
            parts = data["candidates"][0]["content"]["parts"]
            return "".join(part.get("text", "") for part in parts if not part.get("thought"))
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise RuntimeError("Gemini key is invalid or not authorised") from exc
            if exc.code == 429:
                raise RuntimeError("Gemini quota/rate limit reached; use local mode or retry later") from exc
            if exc.code == 400:
                raise RuntimeError('Gemini rejected the key or request; check API key and model configuration') from exc
            if exc.code == 404:
                raise RuntimeError('Gemini model unavailable; update GEMINI_MODEL from Google AI Studio') from exc
            raise RuntimeError(f"Gemini request failed with HTTP {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError("Gemini connectivity failed; use local mode or check network") from exc
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise RuntimeError('Gemini returned no usable text; local evidence remains available') from exc
