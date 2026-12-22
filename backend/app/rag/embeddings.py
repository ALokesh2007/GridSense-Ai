"""Local multilingual embedding model and bounded document vector cache."""
from functools import lru_cache
import os
from pathlib import Path

import numpy as np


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


@lru_cache(maxsize=8)
def _document_vectors(model, texts: tuple[str, ...]):
    encoder = getattr(model, 'encode_document', model.encode)
    return np.asarray(encoder(list(texts), normalize_embeddings=True))
