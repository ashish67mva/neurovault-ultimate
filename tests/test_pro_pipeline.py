import numpy as np
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from pro import dsp
from pro.sources import Simulated
from pro.ml import StateModel, LABELS

def feats(sim, fs=250): return dsp.features(dsp.band_powers(dsp.preprocess(sim.generate(fs * 4, smooth=False), fs)[:, -2 * fs:], fs))

def test_alpha_dominates_when_relaxed():
    s = Simulated(seed=1); s.cur = dict(Simulated.STATES["relaxed"]); f = feats(s)
    assert f[2] > f[3]            # alpha > beta
def test_beta_dominates_when_focused():
    s = Simulated(seed=2); s.cur = dict(Simulated.STATES["focused"]); f = feats(s)
    assert f[3] > f[2]
def test_state_classifier_recovers_states():
    m = StateModel(); ok = 0
    for lab in LABELS:
        s = Simulated(seed=99 + len(lab)); s.cur = dict(Simulated.STATES[lab])
        ok += max(m.predict(feats(s)).items(), key=lambda kv: kv[1])[0] == lab
    assert ok >= 3
def test_ssvep_picks_stimulus():
    fs = 250; F = [12.0, 15.0, 17.14]
    for target in F:
        s = Simulated(seed=5); s.set_stim(target)
        x = dsp.preprocess(s.generate(fs * 5, smooth=False), fs)[[4, 5, 6, 7], -fs * 4:]
        sc = dsp.ssvep_scores(x, fs, F); assert F[int(np.argmax(sc))] == target
def test_blink_flag():
    s = Simulated(seed=3); x = s.generate(250); x[0, 100:140] += 150
    assert dsp.artifacts(x, 250)["blink"]


def test_pro_api_through_main_app():
    os.environ["BOARD"] = "synthetic"; os.environ["PRO_SOURCE"] = "sim"
    import time
    from fastapi.testclient import TestClient
    import app
    with TestClient(app.app) as c:
        assert c.get("/pro/api/status").json()["fs"] == 250
        assert c.post("/pro/api/compose", json={"tokens": ["water"]}).json()["sentence"]
        assert c.post("/pro/api/nlp", json={"text": "I feel great"}).json()["compound"] > 0
        time.sleep(5.5)
        with c.websocket_connect("/pro/ws") as ws:
            f = ws.receive_json()
        assert f["source"] == "sim" and len(f["chunk"]) == 8 and f["state"]["label"]
        assert c.get("/api/health").json()["board"] == "synthetic"      # original API untouched
        assert c.post("/pro/api/source", json={"kind": "hub"}).json()["source"] == "hub"
        time.sleep(5.5)
        with c.websocket_connect("/pro/ws") as ws:
            assert ws.receive_json()["source"] == "hub"                 # Pro engine reading the shared BrainFlow device
