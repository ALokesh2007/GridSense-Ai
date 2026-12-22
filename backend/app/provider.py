"""Optional Gemini generation; local deterministic mode remains the default."""
from __future__ import annotations
import json
import os
import re
import urllib.error
import urllib.request

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


class OptionalProvider:
    def __init__(self, provider: str | None = None, api_key: str | None = None):
        self.provider = (provider or os.getenv("GRID_SENSE_LLM_PROVIDER", "none")).lower()
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")

    @property
    def enabled(self) -> bool:
        return self.provider == "gemini" and bool(self.api_key)

    def generate(self, prompt: str) -> str:
        if self.provider in ("", "none", "local"):
            raise RuntimeError("Optional provider is disabled; use local-deterministic mode")
        if self.provider != "gemini":
            raise RuntimeError(f"Unsupported provider '{self.provider}'; choose none or gemini")
        if not self.api_key:
            raise RuntimeError("GEMINI_API_KEY is missing; create one at https://aistudio.google.com/apikey")
        body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode()
        model = os.getenv('GEMINI_MODEL', '').strip()
        if not re.fullmatch(r'gemini-[a-zA-Z0-9.-]+', model):
            raise RuntimeError('Set GEMINI_MODEL to an available Gemini model ID from Google AI Studio')
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", "x-goog-api-key": self.api_key}, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read())
            return data["candidates"][0]["content"]["parts"][0]["text"]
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
