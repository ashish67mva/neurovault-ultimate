"""NLP: sentiment (VADER) + optional transformer emotion model + phrase composition from BCI-selected words."""
import os, json, urllib.request
_vader = None; _emo = None

def sentiment(text):
    global _vader
    if _vader is None:
        from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
        _vader = SentimentIntensityAnalyzer()
    return _vader.polarity_scores(text)

def emotion(text):
    global _emo
    if os.getenv("NV_USE_TRANSFORMERS") != "1": return None
    if _emo is None:
        from transformers import pipeline
        _emo = pipeline("text-classification", model="j-hartmann/emotion-english-distilroberta-base", top_k=None)
    return {d["label"]: round(d["score"], 3) for d in _emo(text)[0]}

def analyze(text):
    s = sentiment(text)
    return {"sentiment": s, "compound": s["compound"], "emotion": emotion(text),
            "keywords": [w.strip(".,!?").lower() for w in text.split() if len(w) > 4][:8]}

def compose(tokens):
    """Turn BCI-selected words into a natural sentence. Uses Claude if ANTHROPIC_API_KEY is set, else a template."""
    key = os.getenv("ANTHROPIC_API_KEY")
    if key and tokens:
        try:
            body = json.dumps({"model": "claude-sonnet-4-6", "max_tokens": 80, "messages": [{"role": "user", "content":
                "Turn these words, chosen one at a time by a person using a brain-computer interface, into one short, polite first-person sentence. Output only the sentence: " + ", ".join(tokens)}]}).encode()
            r = urllib.request.Request("https://api.anthropic.com/v1/messages", body, {"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
            return json.load(urllib.request.urlopen(r, timeout=10))["content"][0]["text"].strip()
        except Exception: pass
    t = list(tokens)
    return ("I would like " + " and ".join(t) + ".") if t and t[0] not in ("yes", "no", "help") else (" ".join(t).capitalize() + ("!" if "help" in t else ".")) if t else ""
