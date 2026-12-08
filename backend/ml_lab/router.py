"""ML lab REST API, mounted at /lab/api/*: fault prediction, RAG answers, agent runs."""
import pathlib
import joblib, pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from . import agent, rag_pipeline as rag

router = APIRouter()
_MODEL = pathlib.Path(__file__).resolve().parents[1] / "models" / "fault_rf.joblib"
_F = ["temp_c", "vibration_g", "battery_pct", "load_pct", "latency_ms"]
_rf = None

def _model():
    global _rf
    if _rf is None:
        if not _MODEL.exists():
            raise HTTPException(503, "Model missing. From backend/: python -m ml_lab.generate_dataset && python -m ml_lab.train_models")
        _rf = joblib.load(_MODEL)
    return _rf

class Telemetry(BaseModel):
    temp_c: float; vibration_g: float; battery_pct: float = 60; load_pct: float = 60; latency_ms: float = 28
class Q(BaseModel):
    q: str

@router.get("/api/health")
def health(): return {"ok": True, "model": _MODEL.exists()}

@router.post("/api/predict")
def predict(t: Telemetry):
    p = float(_model().predict_proba(pd.DataFrame([[getattr(t, f) for f in _F]], columns=_F))[0][1])
    return {"fault_probability": round(p, 3), "action": "schedule maintenance" if p > .5 else "ok"}

@router.post("/api/ask")
def ask(b: Q):
    a, h = rag.answer(b.q); return {"answer": a, "sources": [x[0] for x in h]}

@router.post("/api/agent")
def run_agent(b: Q): return agent.run(b.q)
