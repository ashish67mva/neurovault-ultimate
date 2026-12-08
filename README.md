# NeuroVault Ω Ultimate: BCI platform + Pro lab (MVA Robotics Innovation Org)

One package, two pages, one backend.

| Page | URL | What it is |
|---|---|---|
| **Theatre + BCI Lab** | `/index.html` | Cinematic boot with sound, speaking 3D MVA Prime, vision / deep-learning / memory labs, browser-side EEG pipeline, left-right motor-imagery decoder, face expression, NLP, fusion |
| **Pro Lab** | `/pro.html` (nav: "Pro Lab ↗") | Server-side pipeline: mental-state classifier with per-user calibration, SSVEP word selection (CCA), scalp map, valence/arousal fusion, CSV recording, optional Claude phrase composition |

Backend: `backend/app.py` keeps the original `/ws` and `/api/*` and mounts the Pro router at `/pro/api/*` and `/pro/ws` (code in `backend/pro/`). Both UIs can read the **same** headset: choose "Shared device" in Pro Lab and it taps the BrainFlow stream instead of opening the board a second time.

## Quick start (no hardware)
```bash
cd backend && pip install -r requirements.txt
BOARD=synthetic uvicorn app:app --port 8000          # open http://localhost:8000
pytest ../tests                                      # 9 tests
node ../tests/core.test.js && node ../tests/labs.test.js   # EEG core + lab algorithms
```
Or `docker compose up --build`. Open the app through the backend (not by double-clicking `index.html`) so the 3D model and sound load from `frontend/assets/`.


## Sound and navigation
* Double-click `start.bat` (Windows) or run `./start.sh` to open the site with models and sounds loaded from `frontend/assets/`. For live EEG hardware use the backend instead.
* `frontend/nvsound.js` adds module sounds, the menu's left/right arrows and the page up/down arrows (also Alt+Up / Alt+Down) to every page. The speaker button mutes everything and is remembered.

## Pages
| Page | What it does |
|---|---|
| `index.html` | Front page: boot intro (plays once per visit), speaking 3D theatre, vision / deep-learning / memory / swarm / RL labs, BCI Lab, **Labs section** linking every lab |
| `labs.html` | Searchable, filterable hub of all labs, with a live backend status pill |
| `pathfinding.html` | **Path Planning Lab**: A*, Weighted A*, Dijkstra, greedy, Theta*; walls + mud terrain; mazes; heuristics; compare-all table; route smoothing; robot drive; save/load/export/import maps; search sonification; spoken explanation |
| `kalman.html` | **Kalman Tracker Lab**: constant-velocity or constant-acceleration filter; 8 target sources incl. **webcam motion** and **live EEG cursor** from the backend; sensor noise, dropouts, outliers + chi-square gating; moving-average baseline; RMSE and NIS metrics; error chart; CSV export |
| `pro.html` | Pro Lab (server-side EEG workspace) |

Shared algorithms live in `frontend/labs-core.js` (binary-heap A* family, line of sight, smoothing, maze generator, Kalman filter) and are unit-tested: `node tests/labs.test.js` (13 tests: A* = Dijkstra cost on 60 random grids, weighted bound, Theta* never longer and always line-of-sight, mazes solvable, Kalman beats raw/baseline, CA beats CV on acceleration, dropout coasting, outlier gating).

## ML, data, quantum and automation labs (merged)
Served by the same backend; every page is in the nav, the labs hub, `index.html` ("More labs") and the Ctrl+K palette.

| Page | What it does |
|---|---|
| `brain.html` | 3D Human Brain: your `assets/human-brain.glb` (430k vertices) with axial/coronal/sagittal slicing, tint and opacity, camera presets, screenshot, 9 clickable region markers (approximate, linked to the relevant labs), and the 19 standard 10-20 EEG sites ray-projected onto the cortex that glow with live alpha share from `/ws` (or a simulated rhythm). Use "Flip front/back" if the markers look reversed for another model |
| `ik.html` | Robot Arm Lab: FABRIK inverse kinematics, 2-8 joints, live joint angles |
| `attention.html` | Attention Lab: scaled dot-product self-attention, 4 heads, temperature, causal mask, entropy (fixed random projections, shows the mechanism) |
| `quantum.html` | Quantum Lab: 3-qubit state-vector simulator (H X Z S T CX), presets, 1024-shot measurement, entanglement check |
| `rag.html` | RAG and Agentic AI: TF-IDF retrieval + tool-using agent trace; **Python backend** button runs the same query on `/lab/api/agent` |
| `genetics.html` | DNA analysis, CRISPR-Cas9 guide finder (NGG PAM, forward strand), in-silico edit simulator |
| `dashboard.html` | Power BI-style report with slicers on `frontend/data/` (3,000-row telemetry), model leaderboard, CSV and DAX downloads |
| `automation.html` | Virtual Raspberry Pi: sensors, GPIO outputs, rule engine, fault risk from the trained model |

**Backend** (`backend/ml_lab/`, mounted at `/lab/api/*`): `GET /health`, `POST /predict` (Random Forest fault probability), `POST /ask` (RAG), `POST /agent` (thought/action/observation trace). Source files are readable at `/src/ml_lab/`.
```bash
cd backend
python -m ml_lab.generate_dataset && python -m ml_lab.train_models   # rebuilds frontend/data/* and models/fault_rf.joblib (already included)
python -m ml_lab.agent                                               # agent in the terminal
```
Set `ANTHROPIC_API_KEY` (and optionally `NV_MODEL`) to let `rag_pipeline.py` write answers with an LLM grounded on the retrieved chunks; without it, answers are extractive.
The dataset is synthetic. `frontend/downloads/powerbi/measures.dax` has the Power BI measures (load `frontend/data/robot_telemetry.csv`). `frontend/downloads/raspberry_pi/` has the Pi automation script, wiring notes and a systemd unit.

## Wired assets
| File | Used by |
|---|---|
| `frontend/assets/mva_prime.glb` | speaking 3D model in `index.html` (the lip-sync and gesture engine attaches to its skeleton) |
| `frontend/assets/Start_mp3.mp3` | boot-sequence sound in `index.html` |
| `frontend/signal-sound.js` | signal sonification in **both** pages |

If you open `index.html` straight from disk the browser blocks the model fetch: use the **Load GLB** button or run the backend.

## Signal sound (hear your EEG)
Press **🎧 Signal sound** (BCI Lab toolbar, Pro Lab header). It sonifies the live band powers.
* **Drone:** five voices, one per band: delta A1, theta E2, alpha A3, beta E4, gamma E5. A louder voice means more relative power in that band. Alpha drifts slightly sharper as it rises, so a relaxed brain sounds calmer and a focused one brighter.
* **Events:** blink click · left/right motor-imagery blips panned to the left/right ear · rising chime for each decoded SSVEP word · low buzz on muscle noise (the drone also ducks).

API: `SignalSound.toggle() · update(relBands, {blink, muscle}) · event(name, arg) · setVolume(0..1)`.

## Hardware
* Any BrainFlow board: set `BOARD=cyton|cyton_daisy|ganglion|muse_2|muse_s|unicorn`, plus `SERIAL_PORT` or `MAC`.
* Own board: `firmware/esp32_ads1299/` (ESP32 + ADS1299, OpenBCI packet format), then pick "ESP32 / Cyton serial" in Pro Lab. Build guide: `docs/HARDWARE.md`.
* LSL: pick "LSL stream" in Pro Lab. For 60 Hz mains set `NV_LINE_HZ=60` (Pro) and `makeChain(60)` (BCI Lab).

## Honest scope
Scalp EEG cannot read thoughts, inner speech or images. This package decodes relaxation, engagement, blinks, left-vs-right motor imagery and deliberate SSVEP selections, and fuses them with face and text signals. The shipped state classifier is trained on simulated data: calibrate it on real users before trusting it. See `docs/SAFETY_ETHICS.md` (battery-only front end, consent, DPDP/GDPR, not a medical device).

`scripts/train_eegnet.py` trains EEGNet on PhysioNet motor-imagery data (needs `torch mne`). It is not wired into the live UI.

---
## Original BCI platform notes

A working brain-computer-interface stack: **EEG sensors → acquisition → DSP → decoding → vision + NLP → fusion → UI**.
Everything in the analysis path is real code. With no hardware, a physiological EEG simulator feeds the same pipeline.

## What it does, and what it does not
| Capability | Status |
|---|---|
| 8-ch EEG acquisition at 250 Hz (OpenBCI Cyton/Ganglion, Muse, Unicorn via BrainFlow) | Real (needs hardware) |
| Band-pass 1-45 Hz, 50/60 Hz notch, FFT/Hann PSD, delta-gamma band power, scalp map, signal-contact check | Real, tested |
| Relaxation / engagement index, blink detection | Real, threshold-based |
| Left vs right hand **motor-imagery** decoder (mu-rhythm ERD, LDA calibrated per user) | Real |
| Face expression (MediaPipe FaceLandmarker, 52 blendshapes) | Real, on-device |
| NLP: sentiment (negation/intensifiers), intent routing, speech input | Real, lightweight rule-based |
| Fusion of EEG + face + text into an affect estimate | Real, heuristic, low confidence |
| **Reading thoughts, inner speech or images from the brain** | **Not possible with scalp EEG.** Published decoding of language/images needs fMRI or implanted electrodes plus hours of per-subject training. This project does not claim it. |
| Cryo / quantum telemetry panels | Simulated (kept from the original demo) |

## Quick start (no hardware)
```bash
cd backend && pip install -r requirements.txt
BOARD=synthetic uvicorn app:app --port 8000        # open http://localhost:8000
```
Or `docker compose up --build`. Or open `frontend/index.html` directly (simulator only).
In the **BCI Lab**: pick a scenario (relaxed / focused / eyes closed), press **Calibrate L/R imagery**, then try *imagine L hand*.
Switch source to *hardware via backend* and press **Connect** to use the live stream.
Face analysis needs a camera, HTTPS or localhost, and internet for the MediaPipe model download.
The 3D humanoid expects `frontend/assets/mva-prime.glb` when opened as a local file (copy your GLB there); otherwise use **Load GLB**.

## Real hardware
| Board | `BOARD=` | Extra env | Notes |
|---|---|---|---|
| OpenBCI Cyton (8 ch, 250 Hz) | `cyton` | `SERIAL_PORT=/dev/ttyUSB0` (Windows `COM3`) | Best fit: 8 channels map 1:1 |
| OpenBCI Cyton+Daisy (16 ch) | `cyton_daisy` | `SERIAL_PORT`, `CH_MAP` | Choose 8 of 16 |
| OpenBCI Ganglion (4 ch) | `ganglion` | `MAC` or `SERIAL_PORT` | Only 4 slots fill |
| Muse 2 / Muse S (4 ch) | `muse_2` / `muse_s` | `MAC` | Frontal/temporal only: no motor imagery |
Electrodes (10-20): Fp1, Fp2 (frontal), C3, C4 (motor cortex), P3, P4 (parietal), O1, O2 (occipital); reference/ground on earlobes or mastoids. Use conductive gel, keep impedance below about 20 kΩ, and watch the contact dots in the UI. Set `CH_MAP` if your montage differs. India mains is 50 Hz (the notch default); change `makeChain(60)` for 60 Hz regions.

## Architecture
```
Electrodes → ADC board → BrainFlow (USB/BLE) → backend/app.py (resample to 250 Hz)
   → WebSocket /ws (JSON, 10 frames/s)  →  frontend/bci-core.js (filters, FFT, features, decoders)
   → bci-ui.js (scope, scalp map, spectrum, face vision, NLP, fusion)        REST: /api/health /api/bandpower /api/record/*
```
Files: `frontend/index.html` (full app, assembled) · `bci-core.js` (pure DSP, Node-testable) · `bci-ui.js` · `bci-panel.html` · `backend/app.py`, `dsp.py` · `tests/`.

## Tests
```bash
node tests/core.test.js          # FFT accuracy, state separation, MI accuracy, blink rate
pytest tests/test_backend.py     # resampling, band power, live BrainFlow synthetic stream over WebSocket
```
On simulated data the motor-imagery decoder separates classes cleanly. On real people expect roughly 65-85 % two-class accuracy after calibration, and some users (about 15-30 %) are "BCI-illiterate" for motor imagery.

## Before calling it industry-ready
1. **Validation on real subjects** with a consented protocol and an ethics board (IRB). The simulator proves the code path, not the physiology.
2. **Better decoders**: CSP + regularized LDA or EEGNet trained on your own recordings (MNE-Python, PyTorch); ICA/ASR artifact removal; online adaptation.
3. **Interoperability**: add Lab Streaming Layer (LSL) and EDF/BDF export; time-sync with video.
4. **Security and privacy**: EEG is sensitive biometric data. Add authentication on `/ws`, TLS, encryption at rest, consent logging, and deletion on request.
5. **Regulation**: wellness use is fine. Any medical claim (diagnosis, therapy, assistive device) needs CDSCO/FDA/CE pathways. Never use for lie detection or covert monitoring.
