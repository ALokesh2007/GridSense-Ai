import re
import unicodedata
from difflib import SequenceMatcher
from typing import Iterable

TELUGU_ALIASES = {
    "కరెంట్": "power", "విద్యుత్": "power", "పవర్": "power", "లేదు": "no",
    "వోల్టేజ్": "voltage", "తక్కువ": "low", "ట్రాన్స్‌ఫార్మర్": "transformer",
    "ట్రాన్స్ఫార్మర్": "transformer", "ఫిర్యాదు": "complaint", "పని": "work",
}
ROMAN_ALIASES = {
    "karent": "power", "current": "power", "vidyut": "power", "power": "power",
    "ledu": "no", "ledhu": "no", "voltage": "voltage", "takkuva": "low",
    "thakkuva": "low", "transformer": "transformer", "complaint": "complaint",
    "ooru": "village", "gramam": "village",
}


def language_of(text: str) -> str:
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    if any(w in ROMAN_ALIASES for w in re.findall(r"[a-z]+", text.lower())):
        return "te-Latn"
    return "en"


def canonical_tokens(text: str) -> set[str]:
    text = unicodedata.normalize("NFKC", text).lower()
    for k, v in TELUGU_ALIASES.items():
        text = text.replace(k, f" {v} ")
    words = re.findall(r"[a-z0-9]+", text)
    return {ROMAN_ALIASES.get(w, w) for w in words}


def complaint_matches(query: str, records: Iterable[dict], limit: int = 5, query_location: str | None = None, query_asset_id: str | None = None) -> list[dict]:
    q = canonical_tokens(query)
    out = []
    for record in records:
        r = canonical_tokens(record.get("text", ""))
        overlap = len(q & r) / max(1, len(q | r))
        sequence = SequenceMatcher(None, " ".join(sorted(q)), " ".join(sorted(r))).ratio()
        score = round(0.65 * overlap + 0.35 * sequence, 3)
        if score < 0.18:
            continue
        item = dict(record)
        item["language"] = language_of(record.get("text", ""))
        item["similarity_score"] = score
        item["same_asset"] = bool(query_asset_id) and record.get("asset_id") == query_asset_id
        item["same_location"] = bool(query_location) and record.get("location") == query_location
        item["merge_allowed"] = bool(item["same_asset"] and item["same_location"] and record.get("verified"))
        item["asset_guard"] = "location and asset must match; similarity is not proof"
        item["review_signal"] = "text similarity only"
        out.append(item)
    return sorted(out, key=lambda x: x["similarity_score"], reverse=True)[:limit]
