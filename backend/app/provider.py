"""Optional Gemini generation; local deterministic mode remains the default."""
from __future__ import annotations
import json
import os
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
        url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=" + self.api_key
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                data = json.loads(response.read())
            return data["candidates"][0]["content"]["parts"][0]["text"]
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                raise RuntimeError("Gemini key is invalid or not authorised") from exc
            if exc.code == 429:
                raise RuntimeError("Gemini quota/rate limit reached; use local mode or retry later") from exc
            raise RuntimeError(f"Gemini request failed with HTTP {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError("Gemini connectivity failed; use local mode or check network") from exc
