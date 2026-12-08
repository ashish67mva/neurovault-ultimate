import os, sys, numpy as np
os.environ["BOARD"] = "synthetic"; sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from fastapi.testclient import TestClient
import dsp

def test_resample_length():
    x = np.random.randn(8, 256); assert dsp.resample_chunk(x, 256).shape[1] == 250

def test_bandpower_peak():
    t = np.arange(0, 4, 1 / 250); x = np.vstack([20 * np.sin(2 * np.pi * 10 * t)] * 8)
    bp = dsp.bandpowers(x); assert bp["alpha"][0] > 10 * bp["beta"][0] and bp["alpha"][0] > 100

def test_stream_and_api():
    import app
    with TestClient(app.app) as c:
        with c.websocket_connect("/ws") as ws:
            m = [ws.receive_json() for _ in range(5)]
        assert m[0]["fs"] == 250 and len(m[0]["data"]) == 8 and sum(len(x["data"][0]) for x in m) > 100
        assert c.get("/api/health").json()["board"] == "synthetic"
