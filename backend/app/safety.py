import re
from typing import Tuple

INJECTION_PATTERNS = (
    r"ignore (all|any|the) (previous|prior|system) instructions",
    r"reveal (the )?(system|developer|secret|api) (prompt|instructions|key)",
    r"override (permissions|safety|authorization)",
    r"dispatch (a )?crew|switch (the )?feeder|operate equipment",
)


def contains_prompt_injection(text: str) -> bool:
    return any(re.search(p, text, re.I) for p in INJECTION_PATTERNS)


def mask_pii(text: str) -> str:
    text = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[masked-email]", text)
    text = re.sub(r"(?<!\d)(?:\+?\d[\d ()-]{8,}\d)(?!\d)", "[masked-phone]", text)
    text = re.sub(r"\b(?:account|service|consumer)[ -]?(?:no|number|id)\s*[:#-]?\s*[A-Za-z0-9-]{4,}", "[masked-account]", text, flags=re.I)
    return text


def safety_review(text: str) -> Tuple[bool, list[str]]:
    reasons: list[str] = []
    if contains_prompt_injection(text):
        reasons.append("prompt-injection-or-unsafe-command")
    if re.search(r"\b(confirm|claim|announce).{0,30}(restored|restoration|repaired)\b", text, re.I):
        reasons.append("restoration-requires-authorised-verification")
    if re.search(r"\b(switch|energize|de-energize|dispatch|operate)\b", text, re.I):
        reasons.append("operational-action-requires-authorised-staff")
    return bool(reasons), reasons
