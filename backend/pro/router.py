"""NeuroVault Pro router, mounted at /pro: acquisition -> DSP -> ML -> fusion -> WebSocket/REST."""
import os, time, csv, asyncio, threading, collections
import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException
from pydantic import BaseModel
from . import dsp, nlp, sources
from .ml import StateModel, eeg_affect, fuse, LABELS

LINE = float(os.getenv("NV_LINE_HZ", "50"))
SSVEP = {12.0: "yes", 15.0: "no", 17.14: "help"}   # kept clear of the 8-11 Hz alpha peak, where spontaneous rhythm masks the response   # target frequency -> vocabulary
DATA = os.getenv("REC_DIR", "recordings"); os.makedirs(DATA, exist_ok=True)

class HubSource(sources.Source):
    """Reads whatever the main backend Hub is streaming (BrainFlow board of any kind), so both UIs share one device."""
    def __init__(self, hub): self.hub = hub; self.fs = 250     # the Hub already resamples every board to 250 Hz
    def read(self):
        chunks, self.hub.tap = self.hub.tap, []
        return np.hstack(chunks) if chunks else np.zeros((8, 0))

HUB = None
def make_source(kind, **kw):
    if kind == "hub": return HubSource(HUB)
    if kind == "brainflow": return sources.BrainFlowSource(kw.get("board_id", os.getenv("NV_BOARD_ID", -1)), kw.get("serial_port", os.getenv("NV_SERIAL_PORT", "")))
    if kind == "serial": return sources.SerialSource(kw.get("serial_port") or os.getenv("NV_SERIAL_PORT"))
    if kind == "lsl": return sources.LSLSource()
    return sources.Simulated(line_hz=LINE)

class Engine:
    def __init__(self):
        self.kind = os.getenv("PRO_SOURCE", "sim"); self.src = make_source(self.kind); self.sync_tap()
        self.model = StateModel(self.src.fs, LINE); self.lock = threading.Lock()
        self.buf = np.zeros((8, int(self.src.fs * 10))); self.filled = 0
        self.frame = {}; self.face = None; self.face_t = 0; self.text_v = None; self.text_t = 0
        self.rec = None; self.rec_w = None; self.calib = None; self.running = True; self.n_total = 0
        self.hist = collections.deque(maxlen=40)
    def sync_tap(self):
        if HUB is not None: HUB.tap_on = self.kind == "hub"; HUB.tap = []
    def set_source(self, kind, **kw):
        with self.lock:
            self.src.close(); self.src = make_source(kind, **kw); self.kind = kind; self.sync_tap()
            self.buf = np.zeros((8, int(self.src.fs * 10))); self.filled = 0
    def step(self):
        with self.lock:
            new = self.src.read(); fs = self.src.fs; n = new.shape[1]
            if n:
                n = min(n, self.buf.shape[1]); new = new[:, -n:]
                self.buf = np.roll(self.buf, -n, axis=1); self.buf[:, -n:] = new
                self.filled = min(self.buf.shape[1], self.filled + n); self.n_total += n
                if self.rec_w:
                    t0 = time.time() - n / fs
                    for i in range(n): self.rec_w.writerow([round(t0 + i / fs, 4)] + [round(float(v), 3) for v in new[:, i]])
            if self.filled < fs * 4: return
            raw = self.buf[:, -fs * 4:].copy()
            f = dsp.preprocess(raw, fs, LINE); bp = dsp.band_powers(f[:, -2 * fs:], fs)
            feat = dsp.features(bp); probs = self.model.predict(feat)
            art = dsp.artifacts(raw, fs)
            if self.calib and time.time() < self.calib["until"]:
                if not art["blink"] and not art["muscle"]: self.model.add_user(feat, self.calib["label"]); self.calib["n"] += 1
            elif self.calib: self.calib = None
            freqs = list(SSVEP); cc = dsp.ssvep_scores(f[[4, 5, 6, 7]], fs, freqs)
            best = int(np.argmax(cc)); srt = sorted(cc)[::-1]
            ss = {"corr": [round(c, 3) for c in cc], "freqs": freqs, "target": SSVEP[freqs[best]] if srt[0] > .15 and srt[0] - srt[1] > .08 else None, "conf": round(srt[0], 3)}
            face = self.face if time.time() - self.face_t < 3 else None; tv = self.text_v if time.time() - self.text_t < 30 else None
            aff = fuse(eeg_affect(bp), face, tv)
            top = max(probs, key=probs.get)
            self.frame = {"t": time.time(), "fs": fs, "ch": self.src.ch, "chunk": [[round(float(v), 1) for v in r[-int(fs * .25):]] for r in self.buf],
                          "bands": dict(zip(dsp.BN, [round(float(v), 4) for v in bp.mean(axis=0)])), "bands_ch": np.round(bp, 4).tolist(),
                          "state": {"label": top, "probs": probs}, "artifacts": art, "ssvep": ss, "affect": aff,
                          "source": self.kind, "recording": bool(self.rec), "calib": self.calib and {"label": self.calib["label"], "n": self.calib["n"]}, "model_acc": round(self.model.acc, 3)}
    def loop(self):
        while self.running:
            try: self.step()
            except Exception as e: print("engine error:", repr(e))
            time.sleep(.25)

E = None
router = APIRouter()
def start(hub=None):
    """Called from the main app lifespan. hub = main backend Hub (shared device)."""
    global E, HUB
    HUB = hub
    E = Engine(); threading.Thread(target=E.loop, daemon=True).start()
def stop():
    if E: E.running = False; E.src.close()

class Src(BaseModel): kind: str = "sim"; board_id: int = -1; serial_port: str = ""
class St(BaseModel): state: str
class Stim(BaseModel): freq: float | None = None
class Rec(BaseModel): on: bool
class Cal(BaseModel): label: str; seconds: float = 20
class Txt(BaseModel): text: str
class Tok(BaseModel): tokens: list[str]

@router.get("/api/status")
def status(): return {"source": E.kind, "fs": E.src.fs, "channels": E.src.ch, "model_acc": E.model.acc, "labels": LABELS, "vocab": {str(k): v for k, v in SSVEP.items()}, "samples": E.n_total}
@router.post("/api/source")
def set_source(s: Src):
    try: E.set_source(s.kind, board_id=s.board_id, serial_port=s.serial_port)
    except Exception as e: raise HTTPException(400, f"cannot open source: {e}")
    return {"ok": True, "source": E.kind}
@router.post("/api/sim/state")
def sim_state(s: St):
    if s.state not in LABELS: raise HTTPException(400, "unknown state")
    E.src.set_state(s.state); return {"ok": True}
@router.post("/api/stim")
def stim(s: Stim): E.src.set_stim(s.freq); return {"ok": True}
@router.post("/api/record")
def record(r: Rec):
    with E.lock:
        if r.on and not E.rec:
            E.rec = open(os.path.join(DATA, time.strftime("eeg_%Y%m%d_%H%M%S.csv")), "w", newline=""); E.rec_w = csv.writer(E.rec); E.rec_w.writerow(["t"] + E.src.ch)
        elif not r.on and E.rec: E.rec.close(); name = E.rec.name; E.rec = E.rec_w = None; return {"saved": name}
    return {"recording": bool(E.rec)}
@router.post("/api/calibrate")
def calibrate(c: Cal):
    if c.label not in LABELS: raise HTTPException(400, "unknown label")
    E.calib = {"label": c.label, "until": time.time() + c.seconds, "n": 0}; return {"ok": True}
@router.post("/api/fit")
def fit(): E.model.fit(); return {"acc": E.model.acc, "user_windows": len(E.model.user_y)}
@router.post("/api/nlp")
def nlp_api(t: Txt):
    r = nlp.analyze(t.text); E.text_v = r["compound"]; E.text_t = time.time(); return r
@router.post("/api/compose")
def compose(t: Tok): return {"sentence": nlp.compose(t.tokens)}

@router.websocket("/ws")
async def ws(w: WebSocket):
    await w.accept()
    async def rx():
        while True:
            m = await w.receive_json()
            if m.get("type") == "face": E.face = m.get("label"); E.face_t = time.time()
    task = asyncio.create_task(rx())
    try:
        while True:
            if E.frame: await w.send_json(E.frame)
            await asyncio.sleep(.25)
    except (WebSocketDisconnect, RuntimeError): pass
    finally: task.cancel()

