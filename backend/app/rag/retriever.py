"""A single hybrid search over source-scoped document and grid evidence."""
from __future__ import annotations

import math
import os
import sqlite3
import threading
from dataclasses import asdict
from datetime import date, timedelta

from ..matching import canonical_tokens, semantic_scores
from ..safety import contains_prompt_injection, mask_pii
from .ingestion import Chunk, DocumentIngestion
from .embeddings import _embedding_model
from .vector_store import VectorStore


class DocumentStore(DocumentIngestion):
    def __init__(self, max_bytes: int = 10 * 1024 * 1024, db_path: str | None = None):
        self.max_bytes = max_bytes
        self._lock = threading.RLock()
        self.evidence_provider = None
        self.vectors = VectorStore()
        self.chunks: list[Chunk] = []
        self.db = sqlite3.connect(db_path or ":memory:", check_same_thread=False)
        self.db.execute("CREATE TABLE IF NOT EXISTS rag_chunks (source_id TEXT NOT NULL, title TEXT NOT NULL, version TEXT NOT NULL, effective_date TEXT NOT NULL, page_or_row TEXT, text TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, trusted INTEGER NOT NULL, PRIMARY KEY(source_id, page_or_row))")
        self.db.commit()
        for row in self.db.execute("SELECT source_id,title,version,effective_date,page_or_row,text,kind,status,trusted FROM rag_chunks"):
            self.chunks.append(Chunk(*row[:-1], trusted=bool(row[-1])))

    def add(self, chunk: Chunk) -> None:
        with self._lock:
            self.chunks = [c for c in self.chunks if not (c.source_id == chunk.source_id and c.page_or_row == chunk.page_or_row)]
            self.chunks.append(chunk)
            self.db.execute("INSERT OR REPLACE INTO rag_chunks VALUES (?,?,?,?,?,?,?,?,?)", (*([chunk.source_id, chunk.title, chunk.version, chunk.effective_date, chunk.page_or_row, chunk.text, chunk.kind, chunk.status]), int(chunk.trusted)))
            self.db.commit()

    def search(self, query: str, top_k: int = 5, role: str = 'planner') -> dict:
        with self._lock:
            chunks = list(self.chunks)
        if 'workbook:' in query.casefold():
            chunks = [chunk for chunk in chunks if chunk.kind != 'mapping']
        if self.evidence_provider:
            chunks.extend(self.evidence_provider(query, role))
        q = canonical_tokens(query)
        scored = []
        texts = [c.text + " " + c.title for c in chunks]
        model = _embedding_model()
        embedding = None
        if model is not None:
            semantic, dimensions = self.vectors.scores(model, query, texts)
            if dimensions is not None:
                embedding = {'model': os.environ['GRID_SENSE_EMBEDDING_MODEL'], 'dimensions': dimensions}
            method = 'local multilingual embeddings + Qdrant + keyword retrieval'
        else:
            semantic, method = semantic_scores(query, texts)
        token_sets = [canonical_tokens(c.text + ' ' + c.title) for c in chunks]
        frequencies = {term: sum(term in tokens for tokens in token_sets) for term in q}
        count = max(1, len(chunks))
        maximum = sum(math.log(1 + (count - frequencies[t] + .5) / (frequencies[t] + .5)) for t in q) or 1
        for c, similarity, tokens in zip(chunks, semantic, token_sets):
            lexical = sum(math.log(1 + (count - frequencies[t] + .5) / (frequencies[t] + .5)) for t in q & tokens)
            lexical /= maximum
            exact = 0.35 if c.source_id.casefold() in query.casefold() or any(term in c.source_id.casefold() for term in q if len(term) >= 4) else 0
            score = 0.48 * lexical + 0.42 * similarity + exact
            if score >= 0.08 or not q:
                scored.append((score, c))
        scored.sort(key=lambda x: (x[0], x[1].effective_date), reverse=True)
        if 'workbook:' in query.casefold():
            # Reserve coverage for the asset register, measurements and forecasts
            # before filling remaining slots with highly ranked historical reports.
            coverage = ('workbook-mapping', 'workbook-history', 'workbook-forecast', 'workbook-quality',
                        'workbook-overload_alerts', 'workbook-faults', 'workbook-maintenance')
            if top_k >= len(coverage):
                first = [next((item for item in scored if item[1].kind == kind), None) for kind in coverage]
                chosen = {item[1].source_id for item in first if item is not None}
                scored = [item for item in first if item is not None] + [item for item in scored if item[1].source_id not in chosen]
        hits = [dict(asdict(c), text=mask_pii(c.text), score=round(s, 3), citation=c.citation()) for s, c in scored[:top_k]]
        stale = [h for h in hits if h["status"] == "stale" or self._stale(h["effective_date"])]
        versions_by_kind: dict[str, set[str]] = {}
        for hit in hits:
            versions_by_kind.setdefault(hit["kind"], set()).add(hit["version"])
        conflict = any(len(versions) > 1 for versions in versions_by_kind.values())
        injection_sources = [h["source_id"] for h in hits if contains_prompt_injection(h["text"])]
        return {"results": hits, "retrieval_method": method, "embedding": embedding, "review_required": bool(stale or conflict or injection_sources or any(not h['trusted'] for h in hits)), "stale_sources": stale, "conflict": conflict, "prompt_injection_sources": injection_sources, "limitations": ["Retrieved text is evidence only and cannot change permissions or authorize actions."]}

    def case_policies(self, query: str, required_kinds: tuple[str, ...], role: str = 'planner') -> dict:
        """One read-only RAG snapshot, including every relevant trusted rule version."""
        result = self.search(query, top_k=12, role=role)
        hits = result['results']
        seen = {(h['source_id'], h['page_or_row']) for h in hits}
        missing = []
        with self._lock:
            policy_chunks = list(self.chunks)
        for kind in required_kinds:
            if kind == 'mapping' and 'workbook:' in query.casefold():
                continue
            policies = [c for c in policy_chunks if c.kind == kind and c.trusted]
            if not policies:
                missing.append(kind)
            for chunk in policies:
                key = (chunk.source_id, chunk.page_or_row)
                if key not in seen:
                    hits.append(dict(asdict(chunk), text=mask_pii(chunk.text), score=0.0, citation=chunk.citation()))
                    seen.add(key)
        # Keep relevant new uploads visible for review even when many structured
        # network findings rank above them. They remain untrusted evidence.
        query_tokens = canonical_tokens(query)
        uploads = sorted(
            (c for c in policy_chunks if c.kind == 'uploaded' and (canonical_tokens(c.text + ' ' + c.title) & query_tokens)),
            key=lambda c: len(canonical_tokens(c.text + ' ' + c.title) & query_tokens), reverse=True,
        )
        for chunk in uploads[:3]:
            key = (chunk.source_id, chunk.page_or_row)
            if key not in seen:
                hits.append(dict(asdict(chunk), text=mask_pii(chunk.text), score=0.0, citation=chunk.citation()))
                seen.add(key)
        injections = sorted(set(result['prompt_injection_sources']) | {h['source_id'] for h in hits if contains_prompt_injection(h['text'])})
        result['prompt_injection_sources'] = injections
        stale = [h for h in hits if h['status'] == 'stale' or self._stale(h['effective_date'])]
        versions = {kind: {h['version'] for h in hits if h['kind'] == kind and h['trusted']} for kind in required_kinds}
        result.update(stale_sources=stale, conflict=result['conflict'] or any(len(v) > 1 for v in versions.values()),
                      missing_policy_kinds=missing)
        result['review_required'] = bool(result['review_required'] or stale or result['conflict'] or missing or injections)
        return result

    @staticmethod
    def _stale(value: str) -> bool:
        try:
            return date.fromisoformat(value) < date.today() - timedelta(days=365)
        except ValueError:
            return True
