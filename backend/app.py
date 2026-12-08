"""NeuroVault BCI backend (merged with the Pro router at /pro): BrainFlow acquisition -> 250 Hz resampling -> WebSocket stream + REST + CSV recording.
Run:  BOARD=synthetic uvicorn app:app --port 8000      (see README for real hardware)"""
import asyncio, csv, json, os, time, threading
from contextlib import asynccontextmanager
from pathlib import Path
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from brainflow.board_shim import BoardShim, BrainFlowInputParams, BoardIds
from dsp import resample_chunk, bandpowers, TARGET_FS
import pro.router as pro
import ml_lab.router as lab

BOARDS = {"synthetic": BoardIds.SYNTHETIC_BOARD, "cyton": BoardIds.CYTON_BOARD, "cyton_daisy": BoardIds.CYTON_DAISY_BOARD,
          "ganglion": BoardIds.GANGLION_BOARD, "muse_2": BoardIds.MUSE_2_BOARD, "muse_s": BoardIds.MUSE_S_BOARD, "unicorn": BoardIds.UNICORN_BOARD}
NAME = os.getenv("BOARD", "synthetic").lower()
CH_MAP = [int(i) for i in os.getenv("CH_MAP", "0,1,2,3,4,5,6,7").split(",")]   # board EEG channel -> UI slot (Fp1 Fp2 C3 C4 P3 P4 O1 O2)
REC_DIR = Path(os.getenv("REC_DIR", "recordings"))

class Hub:
    def __init__(self):
        self.board = None; self.clients: set[WebSocket] = set(); self.rec = None; self.latest = np.zeros((8, 0)); self.fs = TARGET_FS; self.tap = []; self.tap_on = False
    def open(self):
        p = BrainFlowInputParams(); p.serial_port = os.getenv("SERIAL_PORT", ""); p.mac_address = os.getenv("MAC", ""); p.ip_address = os.getenv("IP", "")
        bid = BOARDS[NAME]; self.board = BoardShim(bid, p); self.board.prepare_session(); self.board.start_stream(45000)
        self.fs = BoardShim.get_sampling_rate(bid); self.eeg = BoardShim.get_eeg_channels(bid)
    def close(self):
        if self.board:
            try: self.board.stop_stream(); self.board.release_session()
            finally: self.board = None
    def read(self):
        d = self.board.get_board_data()
        if d.shape[1] == 0: return None
        eeg = np.zeros((8, d.shape[1]))
        for slot, idx in enumerate(CH_MAP[:8]):
            if idx < len(self.eeg): eeg[slot] = d[self.eeg[idx]]          # uV
        eeg = resample_chunk(eeg, self.fs)
        self.latest = np.hstack([self.latest, eeg])[:, -TARGET_FS * 4:]
        if self.tap_on: self.tap = (self.tap + [eeg])[-100:]            # feed the Pro engine without consuming the board twice
        if self.rec: self.rec[1].writerows(np.vstack([np.full(eeg.shape[1], time.time() * 1000), eeg]).T.tolist())
        return eeg

hub = Hub()

async def pump():
    while True:
        await asyncio.sleep(0.1)
        eeg = hub.read() if hub.board else None
        if eeg is None or not hub.clients: continue
        msg = json.dumps({"fs": TARGET_FS, "board": NAME, "data": np.round(eeg, 3).tolist()})
        for ws in list(hub.clients):
            try: await ws.send_text(msg)
            except Exception: hub.clients.discard(ws)

@asynccontextmanager
async def life(app):
    hub.open(); pro.start(hub); t = asyncio.create_task(pump())
    yield
    t.cancel(); pro.stop(); hub.close()

app = FastAPI(title="NeuroVault BCI", lifespan=life)

# Public static frontend hosted separately on Vercel.
# Credentials are disabled; API access remains controlled by backend routes.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(pro.router, prefix="/pro")
app.include_router(lab.router, prefix="/lab")
app.mount("/src/ml_lab", StaticFiles(directory=Path(__file__).parent / "ml_lab"), name="mlsrc")  # readable source for the web pages

@app.websocket("/ws")
async def ws(ws: WebSocket):
    await ws.accept(); hub.clients.add(ws)
    try:
        while True: await ws.receive_text()
    except WebSocketDisconnect: hub.clients.discard(ws)

@app.get("/api/health")
def health(): return {"board": NAME, "native_fs": hub.fs, "stream_fs": TARGET_FS, "clients": len(hub.clients), "recording": hub.rec is not None}

@app.get("/api/bandpower")
def bp():
    if hub.latest.shape[1] < TARGET_FS: raise HTTPException(425, "buffer filling")
    return {"fs": TARGET_FS, "channels": ["Fp1","Fp2","C3","C4","P3","P4","O1","O2"], "bandpower_uV2": bandpowers(hub.latest)}

@app.post("/api/record/start")
def rec_start():
    REC_DIR.mkdir(exist_ok=True); f = open(REC_DIR / f"eeg_{int(time.time())}.csv", "w", newline=""); w = csv.writer(f)
    w.writerow(["time_ms", "Fp1","Fp2","C3","C4","P3","P4","O1","O2"]); hub.rec = (f, w); return {"file": f.name}

@app.post("/api/record/stop")
def rec_stop():
    if hub.rec: hub.rec[0].close(); hub.rec = None
    return {"ok": True}

app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "frontend", html=True), name="ui")
