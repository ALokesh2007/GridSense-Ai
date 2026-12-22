import re
import unicodedata
import os
from pathlib import Path
from difflib import SequenceMatcher
from functools import lru_cache
import numpy as np
from typing import Iterable
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


@lru_cache(maxsize=1)
def _embedding_model():
    """Optional local model. Never needed for the no-key, offline fallback."""
    model_name = os.getenv("GRID_SENSE_EMBEDDING_MODEL", "").strip()
    if not model_name:
        return None
    try:
        cache = Path(os.getenv('GRID_SENSE_EMBEDDING_CACHE') or Path(__file__).resolve().parents[2] / 'runtime' / 'models')
        cache.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault('HF_HOME', str(cache / 'hf'))
        import torch
        torch.set_num_threads(max(1, min(16, int(os.getenv('GRID_SENSE_EMBEDDING_THREADS', '2')))))
        from sentence_transformers import SentenceTransformer
        return SentenceTransformer(model_name, cache_folder=str(cache),
                                   local_files_only=os.getenv('GRID_SENSE_EMBEDDING_LOCAL_ONLY') == '1')
    except Exception as exc:
        if os.getenv('GRID_SENSE_EMBEDDING_REQUIRED') == '1':
            raise RuntimeError('Configured local embedding model could not be loaded') from exc
        return None


@lru_cache(maxsize=8)
def _document_vectors(model_identity: int, texts: tuple[str, ...]):
    model = _embedding_model()
    encoder = getattr(model, 'encode_document', model.encode)
    return np.asarray(encoder(list(texts), normalize_embeddings=True))


def semantic_scores(query: str, texts: list[str]) -> tuple[list[float], str]:
    if not texts:
        return [], "none"
    model = _embedding_model()
    if model is not None:
        try:
            encoder = getattr(model, 'encode_query', model.encode)
            query_vector = np.asarray(encoder([query], normalize_embeddings=True))[0]
            documents = _document_vectors(id(model), tuple(texts))
            scores = [max(0.0, min(1.0, float(query_vector @ row))) for row in documents]
            return scores, "local multilingual sentence embeddings"
        except Exception as exc:
            if os.getenv('GRID_SENSE_EMBEDDING_REQUIRED') == '1':
                raise RuntimeError('Required local embeddings failed during encoding') from exc
    normalized = [" ".join(sorted(canonical_tokens(text))) for text in [query, *texts]]
    try:
        vectors = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)).fit_transform(normalized)
        return cosine_similarity(vectors[0:1], vectors[1:]).ravel().tolist(), "alias-normalized character n-gram TF-IDF"
    except ValueError:
        return [0.0] * len(texts), "no usable text"

TELUGU_ALIASES = {
    "కరెంట్": "power", "విద్యుత్": "power", "పవర్": "power", "లేదు": "no",
    "వోల్టేజ్": "voltage", "తక్కువ": "low", "మార్కెట్": "market", "దగ్గర": "near", "ఉంది": "present", "ట్రాన్స్‌ఫార్మర్": "transformer",
    "ట్రాన్స్ఫార్మర్": "transformer", "ఫిర్యాదు": "complaint", "పని": "work",
}
ROMAN_ALIASES = {
    "karent": "power", "current": "power", "vidyut": "power", "power": "power",
    "ledu": "no", "ledhu": "no", "voltage": "voltage", "takkuva": "low",
    "thakkuva": "low", "transformer": "transformer", "complaint": "complaint",
    "ooru": "village", "gramam": "village", "daggara": "near", "undi": "present",
}


def language_of(text: str) -> str:
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    if any(w in {"karent", "vidyut", "ledu", "ledhu", "takkuva", "thakkuva", "ooru", "gramam"} for w in re.findall(r"[a-z]+", text.lower())):
        return "te-Latn"
    return "en"


def canonical_tokens(text: str) -> set[str]:
    text = unicodedata.normalize("NFKC", text).lower()
    for k, v in TELUGU_ALIASES.items():
        text = text.replace(k, f" {v} ")
    words = re.findall(r"[a-z0-9]+", text)
    return {ROMAN_ALIASES.get(w, w) for w in words}


def complaint_matches(query: str, records: Iterable[dict], limit: int = 5, query_location: str | None = None, query_asset_id: str | None = None) -> list[dict]:
    records = list(records)
    q = canonical_tokens(query)
    similarities, method = semantic_scores(query, [r.get("text", "") for r in records])
    out = []
    for record, semantic in zip(records, similarities):
        r = canonical_tokens(record.get("text", ""))
        overlap = len(q & r) / max(1, len(q | r))
        sequence = SequenceMatcher(None, " ".join(sorted(q)), " ".join(sorted(r))).ratio()
        score = round(0.4 * overlap + 0.2 * sequence + 0.4 * float(semantic), 3)
        if score < 0.18:
            continue
        item = dict(record)
        item["language"] = language_of(record.get("text", ""))
        item["similarity_score"] = score
        item["similarity_method"] = method
        item["same_asset"] = bool(query_asset_id) and record.get("asset_id") == query_asset_id
        item["same_location"] = bool(query_location) and record.get("location") == query_location
        item["merge_allowed"] = False
        item["asset_guard"] = "location and asset must match; similarity is not proof"
        item["review_signal"] = "text similarity only"
        out.append(item)
    return sorted(out, key=lambda x: x["similarity_score"], reverse=True)[:limit]
