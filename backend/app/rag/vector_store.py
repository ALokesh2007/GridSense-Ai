"""Shared Qdrant dense index over candidates authorized by the retriever."""
from collections import OrderedDict
from threading import RLock
from uuid import NAMESPACE_URL, uuid5

from qdrant_client import QdrantClient, models

from .embeddings import _document_vectors


class VectorStore:
    def __init__(self, max_points=20000):
        self.client = QdrantClient(':memory:')
        self.max_points = max_points
        self.lock = RLock()
        self.indexed = OrderedDict()
        self.collection = None

    def scores(self, model, query, texts):
        if not texts:
            return [], None
        query_vector = model.encode_query([query], normalize_embeddings=True)[0].tolist()
        with self.lock:
            collection = f'evidence_{id(model)}_{len(query_vector)}'
            if collection != self.collection:
                if self.collection:
                    self.client.delete_collection(self.collection)
                self.client.create_collection(collection, vectors_config=models.VectorParams(
                    size=len(query_vector), distance=models.Distance.COSINE,
                ))
                self.collection = collection
                self.indexed.clear()
            ids = [str(uuid5(NAMESPACE_URL, text)) for text in texts]
            missing = {point_id: text for point_id, text in zip(ids, texts) if point_id not in self.indexed}
            if missing:
                vectors = _document_vectors(model, tuple(missing.values()))
                self.client.upsert(collection, [
                    models.PointStruct(id=point_id, vector=vector.tolist())
                    for point_id, vector in zip(missing, vectors)
                ])
            for point_id in ids:
                self.indexed[point_id] = None
                self.indexed.move_to_end(point_id)
            expired = [self.indexed.popitem(last=False)[0] for _ in range(
                max(0, len(self.indexed) - max(self.max_points, len(set(ids))))
            )]
            if expired:
                self.client.delete(collection, models.PointIdsList(points=expired))
            points = self.client.query_points(
                collection, query=query_vector,
                query_filter=models.Filter(must=[models.HasIdCondition(has_id=list(set(ids)))]),
                limit=len(set(ids)), with_payload=False,
            ).points
        scores = {str(point.id): max(0.0, min(1.0, point.score)) for point in points}
        return [scores.get(point_id, 0.0) for point_id in ids], len(query_vector)
