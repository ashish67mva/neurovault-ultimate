import os, sys, pathlib
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from fastapi import FastAPI
from fastapi.testclient import TestClient
import ml_lab.router as lab
app = FastAPI(); app.include_router(lab.router, prefix="/lab"); c = TestClient(app)

def test_predict_hot_beats_cool():
    hot = c.post("/lab/api/predict", json={"temp_c": 75, "vibration_g": 1.6}).json()["fault_probability"]
    cool = c.post("/lab/api/predict", json={"temp_c": 40, "vibration_g": .6}).json()["fault_probability"]
    assert 0 <= cool < hot <= 1

def test_agent_uses_tools():
    r = c.post("/lab/api/agent", json={"q": "temp 72 vib 1.5 and 12*7 gc of ATGGCGCGATTAGC"}).json()
    acts = " ".join(t[1] for t in r["trace"])
    assert "calculator" in acts and "fault_risk" in acts and "gc_content" in acts and "84" in r["answer"]

def test_ask_grounded():
    r = c.post("/lab/api/ask", json={"q": "how does crispr cut dna"}).json()
    assert "CRISPR" in r["sources"]

def test_dataset_schema():
    p = pathlib.Path(__file__).parent.parent / "frontend" / "data" / "robot_telemetry.csv"
    head = p.read_text().splitlines()[0].split(",")
    assert {"timestamp", "robot", "fault", "success_rate"} <= set(head) and len(p.read_text().splitlines()) == 3001
