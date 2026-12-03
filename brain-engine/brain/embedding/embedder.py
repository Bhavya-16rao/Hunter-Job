import hashlib
import math
import re
from collections import Counter
from typing import List

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "will",
    "you", "your", "our", "have", "has", "had", "not", "but", "all", "can",
    "about", "into", "more", "than", "also", "who", "what", "when", "where",
}


class Embedder:
    """Zero-dependency hashed-TF embedder for lightweight Render Free hosting."""

    @classmethod
    def using_lightweight_mode(cls) -> bool:
        return True

    def embed_text(self, text: str, dim: int = 384) -> List[float]:
        """Generate a normalized hashed-TF vector for a given string."""
        if not text.strip():
            return [0.0] * dim

        tokens = [
            t for t in re.findall(r"[a-z0-9+#.]{2,}", text.lower())
            if t not in _STOPWORDS
        ]
        if not tokens:
            return [0.0] * dim

        vec = [0.0] * dim
        counts = Counter(tokens)
        for token, count in counts.items():
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign * (1.0 + math.log(count))

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0.0:
            vec = [v / norm for v in vec]
        return vec

    def cosine_similarity(self, v1: List[float], v2: List[float]) -> float:
        """Compute cosine similarity between two vector embeddings."""
        dot_product = sum(a * b for a, b in zip(v1, v2))
        norm_a = math.sqrt(sum(a * a for a in v1))
        norm_b = math.sqrt(sum(b * b for b in v2))
        if norm_a == 0.0 or norm_b == 0.0:
            return 0.0
        return float(dot_product / (norm_a * norm_b))
