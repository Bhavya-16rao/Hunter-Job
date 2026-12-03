import hashlib
import math
import re
import numpy as np
from collections import Counter
from typing import List
from config import settings

try:
    from sentence_transformers import SentenceTransformer
    HAS_SENTENCE_TRANSFORMERS = True
except ImportError:
    SentenceTransformer = None  # type: ignore
    HAS_SENTENCE_TRANSFORMERS = False

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "will",
    "you", "your", "our", "have", "has", "had", "not", "but", "all", "can",
    "about", "into", "more", "than", "also", "who", "what", "when", "where",
}


class Embedder:
    _model = None

    @classmethod
    def using_lightweight_mode(cls) -> bool:
        return settings.USE_LIGHTWEIGHT_EMBEDDINGS or not HAS_SENTENCE_TRANSFORMERS

    @classmethod
    def get_model(cls):
        if cls.using_lightweight_mode():
            return None
        if cls._model is None:
            # Lazy initialization of the local SentenceTransformer model
            cls._model = SentenceTransformer(settings.EMBEDDING_MODEL_NAME)
        return cls._model

    def _lightweight_embed(self, text: str, dim: int = 384) -> List[float]:
        """Low-memory hashed TF vector fallback when sentence-transformers/torch is absent."""
        tokens = [
            t for t in re.findall(r"[a-z0-9+#.]{2,}", text.lower())
            if t not in _STOPWORDS
        ]
        if not tokens:
            return [0.0] * dim

        vec = np.zeros(dim, dtype=np.float32)
        counts = Counter(tokens)
        for token, count in counts.items():
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign * (1.0 + math.log(count))

        norm = float(np.linalg.norm(vec))
        if norm > 0.0:
            vec /= norm
        return vec.tolist()

    def embed_text(self, text: str) -> List[float]:
        """Generate a vector embedding for a given string."""
        if not text.strip():
            return [0.0] * 384  # Default MiniLM embedding dimension
        model = self.get_model()
        if model is None:
            return self._lightweight_embed(text)
        embedding = model.encode(text, convert_to_numpy=True)
        return embedding.tolist()

    def cosine_similarity(self, v1: List[float], v2: List[float]) -> float:
        """Compute the cosine similarity between two vector embeddings."""
        a = np.array(v1)
        b = np.array(v2)
        dot_product = np.dot(a, b)
        norm_a = np.linalg.norm(a)
        norm_b = np.linalg.norm(b)
        if norm_a == 0.0 or norm_b == 0.0:
            return 0.0
        return float(dot_product / (norm_a * norm_b))
