"""Minimal RAG pipeline: chunk -> TF-IDF embed -> cosine retrieve -> grounded answer (LLM optional)."""
import json, os, pathlib, re
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
KB = json.load(open(pathlib.Path(__file__).resolve().parents[2] / "frontend" / "data" / "knowledge_base.json"))
def chunk(text, size=40):
    w = text.split(); return [" ".join(w[i:i + size]) for i in range(0, len(w), size)]
CH = [(d["title"], c) for d in KB for c in chunk(d["text"])]
VEC = TfidfVectorizer(stop_words="english", ngram_range=(1, 2)).fit([f"{t}. {c}" for t, c in CH])
MAT = VEC.transform([f"{t}. {c}" for t, c in CH])
def retrieve(q, k=3):
    s = cosine_similarity(VEC.transform([q]), MAT)[0]
    return [(CH[i][0], CH[i][1], float(s[i])) for i in s.argsort()[::-1][:k] if s[i] > 0]
def answer(q, k=3):
    hits = retrieve(q, k)
    if not hits: return "I could not find that in the knowledge base.", hits
    ctx = "\n".join(f"[{t}] {c}" for t, c, _ in hits)
    if os.getenv("ANTHROPIC_API_KEY"):  # optional LLM generation, grounded in retrieved context
        import anthropic
        r = anthropic.Anthropic().messages.create(model=os.getenv("NV_MODEL", "claude-sonnet-5-5"), max_tokens=400,
            messages=[{"role": "user", "content": f"Answer using only this context.\n{ctx}\n\nQuestion: {q}"}])
        return r.content[0].text, hits
    return hits[0][1], hits  # extractive fallback: best chunk
if __name__ == "__main__":
    a, h = answer(input("Ask: ")); print(a); [print(f"  {t} ({s:.2f})") for t, _, s in h]
