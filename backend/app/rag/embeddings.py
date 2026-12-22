"""Local multilingual embedding model and bounded document vector cache."""
from collections import OrderedDict
from functools import lru_cache
import os
from pathlib import Path
from threading import RLock

import numpy as np

_MAX_CACHED_DOCUMENTS = 4096
_vectors = OrderedDict()
_vectors_lock = RLock()


@lru_cache(maxsize=1)
def _embedding_model():
    """Optional local model. Never needed for the no-key, offline fallback."""
    model_name = os.getenv("GRID_SENSE_EMBEDDING_MODEL", "").strip()
    if not model_name:
        return None
    try:
        cache = Path(os.getenv('GRID_SENSE_EMBEDDING_CACHE') or Path(__file__).resolve().parents[3] / 'runtime' / 'models')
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


def _document_vectors(model, texts: tuple[str, ...]):
    """Reuse each passage independently so one new complaint does not re-encode the corpus."""
    unique_texts = dict.fromkeys(texts)
    with _vectors_lock:
        found = {}
        missing = []
        for text in unique_texts:
            key = (model, text)
            if key in _vectors:
                found[text] = _vectors[key]
                _vectors.move_to_end(key)
            else:
                missing.append(text)
        if missing:
            encoder = getattr(model, 'encode_document', model.encode)
            batch = np.asarray(encoder(missing, normalize_embeddings=True))
            for text, vector in zip(missing, batch, strict=True):
                found[text] = _vectors[model, text] = vector.copy()
            while len(_vectors) > _MAX_CACHED_DOCUMENTS:
                _vectors.popitem(last=False)
    return np.asarray([found[text] for text in texts])
