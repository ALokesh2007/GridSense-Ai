"""Optional cloud explanations behind an ordered provider fallback."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime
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
PROVIDER_KEYS = {'gemini': 'GEMINI_API_KEY', 'groq': 'GROQ_API_KEY', 'openrouter': 'OPENROUTER_API_KEY'}
CHAT_ENDPOINTS = {
    'groq': ('https://api.groq.com/openai/v1/chat/completions', 'GROQ_MODEL', 'openai/gpt-oss-20b'),
    'openrouter': ('https://openrouter.ai/api/v1/chat/completions', 'OPENROUTER_MODEL', 'openrouter/free'),
}


@dataclass(frozen=True)
class Explanation:
    provider: str
    text: str


def _forecast_period(value):
    if not value:
        return None
    date = datetime.fromisoformat(value)
    return date.strftime('%d %b %Y, %H:%M IST' if 'T' in value else '%d %b %Y')


def explanation_facts(network, field, review_required, question=''):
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
    forecast_rows = network.get('forecast_horizons') or []
    if forecast_rows:
        horizons = {'24h': r'\b24[- ]*(?:h(?:ours?|rs?)?)\b|\btomorrow\b',
                    '7d': r'\b7[- ]*d(?:ays?)?\b|\bweek\b',
                    '30d': r'\b30[- ]*d(?:ays?)?\b|\bmonth\b'}
        focus = {'peak timing': r'\b(?:peak|when|hour|timing)\b',
                 'overload alerts': r'\b(?:risks?|overloads?|alerts?|breach)\b',
                 'forecast method and data': r'\b(?:why|how|model|source|dataset|method)\b',
                 'forecast comparison': r'\b(?:compare|change|difference|highest)\b'}
        facts['forecast_question'] = {
            'requested_horizons': [label for label, pattern in horizons.items() if re.search(pattern, question, re.I)],
            'topics': [label for label, pattern in focus.items() if re.search(pattern, question, re.I)],
        }
        facts['forecast_dataset'] = 'imported workbook' if network.get('workbook_forecast') else 'scripted PS03 sample'
        facts['forecast_origin'] = _forecast_period(network.get('forecast_origin'))
        facts['forecast_windows'] = [{
            'horizon': row['horizon'], 'peak_load': row['peak_load'], 'unit': row['unit'],
            'percent_of_rated_capacity': row['utilization_pct'], 'peak_period': _forecast_period(row['peak_at']),
            'risk': row['risk'], 'first_expected_at_or_above_limit': _forecast_period(row['first_expected_overload']),
        } for row in forecast_rows]
    if facts:
        facts['staff_review_required'] = bool(review_required)
    return facts


class OptionalProvider:
    def __init__(self, provider: str | None = None, api_key: str | None = None, fallbacks: tuple[str, ...] | None = None):
        self.provider = (provider or os.getenv("GRID_SENSE_LLM_PROVIDER", "none")).strip().lower()
        key_name = PROVIDER_KEYS.get(self.provider)
        self.api_key = (os.getenv(key_name, '') if api_key is None else api_key) if key_name else ''
        if fallbacks is None:
            fallbacks = tuple(os.getenv('GRID_SENSE_LLM_FALLBACKS', '').split(',')) if provider is None else ()
        ordered = dict.fromkeys(name.strip().lower() for name in fallbacks)
        self.fallbacks = tuple(
            OptionalProvider(name) for name in ordered
            if name in PROVIDER_KEYS and name != self.provider and key_name
        )

    @property
    def enabled(self) -> bool:
        return bool(self.api_key) or any(client.api_key for client in self.fallbacks)

    def explain(self, facts: dict) -> Explanation | None:
        if not facts:
            return None
        prompt = (
            'Explain these aggregate synthetic utility demo findings in up to three plain-English sentences. '
            'Use only the supplied JSON values. Forecasts are estimates and reports are unverified unless stated. '
            'Do not suggest actions, claim an outage or restoration, invent citations, or add new facts. '
            'When forecast_question is supplied, answer the requested topics and prioritize the requested horizons. '
            'A daily workbook peak specifies a date only. Unverified units mean the load and rating cannot be compared. '
            'Use month names for dates. Write one paragraph. Findings: ' + json.dumps(facts, allow_nan=False)
        )
        failures = []
        for client in (self, *self.fallbacks):
            if not client.api_key:
                continue
            try:
                paragraph = client.generate(prompt).strip()
            except RuntimeError as exc:
                failures.append(str(exc))
                continue
            if paragraph and len(paragraph) <= 900 and not safety_review(paragraph)[0]:
                return Explanation(client.provider, mask_pii(paragraph))
            failures.append(f'{client.provider} returned an unusable draft')
        if failures:
            raise RuntimeError('Cloud explanation unavailable. ' + ' · '.join(failures))
        return None

    def generate(self, prompt: str) -> str:
        if self.provider in ("", "none", "local"):
            raise RuntimeError("Optional provider is disabled; use local-deterministic mode")
        if self.provider not in PROVIDER_KEYS:
            raise RuntimeError('Unsupported explanation provider')
        if not self.api_key:
            raise RuntimeError(f'{self.provider} key is missing')
        headers = {'Content-Type': 'application/json', 'Accept': 'application/json',
                   'User-Agent': 'GridSense/1.0'}
        if self.provider == 'gemini':
            model = os.getenv('GEMINI_MODEL', '').strip() or DEFAULT_GEMINI_MODEL
            if not re.fullmatch(r'gemini-[a-zA-Z0-9.-]+', model):
                raise RuntimeError('Gemini model ID is invalid')
            url = f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
            headers['x-goog-api-key'] = self.api_key
            body = {'contents': [{'parts': [{'text': prompt}]}],
                    'generationConfig': {'maxOutputTokens': 300, 'temperature': 0.2}}
        else:
            url, model_var, default_model = CHAT_ENDPOINTS[self.provider]
            model = os.getenv(model_var, '').strip() or default_model
            headers['Authorization'] = f'Bearer {self.api_key}'
            body = {'model': model, 'messages': [{'role': 'user', 'content': prompt}],
                    'max_completion_tokens': 420, 'temperature': 0.2}
            if self.provider == 'groq' and model.startswith('openai/gpt-oss'):
                body['reasoning_effort'] = 'low'
        request = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method='POST')
        try:
            with urllib.request.urlopen(request, timeout=9) as response:
                data = json.loads(response.read())
            if self.provider == 'gemini':
                parts = data['candidates'][0]['content']['parts']
                return ''.join(part.get('text', '') for part in parts if not part.get('thought'))
            content = data['choices'][0]['message']['content']
            if not isinstance(content, str):
                raise ValueError('Missing text response')
            return content
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise RuntimeError(f'{self.provider} key or model is not authorised') from exc
            if exc.code == 429:
                raise RuntimeError(f'{self.provider} quota or rate limit reached') from exc
            raise RuntimeError(f'{self.provider} returned HTTP {exc.code}') from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError(f'{self.provider} connection timed out or failed') from exc
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise RuntimeError(f'{self.provider} returned no usable text') from exc
